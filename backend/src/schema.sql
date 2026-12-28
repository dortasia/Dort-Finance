DO $schema$
BEGIN
    PERFORM pg_advisory_xact_lock(8042, 2);
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'dort') THEN
        IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'companies') THEN
            RAISE EXCEPTION 'Both dort and companies schemas exist. Resolve the schema conflict before starting.';
        END IF;
        ALTER SCHEMA dort RENAME TO companies;
    ELSE
        CREATE SCHEMA IF NOT EXISTS companies;
    END IF;

    CREATE TABLE IF NOT EXISTS companies.settings (key text PRIMARY KEY, value text NOT NULL);
    CREATE TABLE IF NOT EXISTS companies.users (
        id text PRIMARY KEY,
        data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON companies.users (lower(data->>'email'));
    CREATE TABLE IF NOT EXISTS companies.sessions (
        id text PRIMARY KEY,
        data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object')
    );
    CREATE TABLE IF NOT EXISTS companies.refresh_tokens (LIKE companies.sessions INCLUDING ALL);
    CREATE TABLE IF NOT EXISTS companies.onboarding (LIKE companies.sessions INCLUDING ALL);
    CREATE TABLE IF NOT EXISTS companies.security_logs (LIKE companies.sessions INCLUDING ALL);
    CREATE TABLE IF NOT EXISTS companies.files (LIKE companies.sessions INCLUDING ALL);

    CREATE TABLE IF NOT EXISTS companies.company_profiles (
        onboarding_id text PRIMARY KEY REFERENCES companies.onboarding(id) ON DELETE CASCADE,
        company_id text NOT NULL,
        name text NOT NULL DEFAULT '',
        legal_name text NOT NULL DEFAULT '',
        sector text NOT NULL DEFAULT '',
        mobile text NOT NULL DEFAULT '',
        founded_date date,
        employee_count numeric CHECK (employee_count >= 0),
        logo_url text
    );
    CREATE INDEX IF NOT EXISTS companies_company_id_idx ON companies.company_profiles (company_id);

    CREATE TABLE IF NOT EXISTS companies.company_social_links (
        onboarding_id text NOT NULL REFERENCES companies.company_profiles(onboarding_id) ON DELETE CASCADE,
        position integer NOT NULL CHECK (position >= 0),
        link_id text,
        company_id text,
        platform text NOT NULL,
        profile_url text NOT NULL,
        PRIMARY KEY (onboarding_id, position)
    );

    IF EXISTS (
        SELECT 1 FROM companies.onboarding
        WHERE data ? 'company' AND (
            jsonb_typeof(data->'company') <> 'object'
            OR (data->'company') - ARRAY['id', 'name', 'legal_name', 'sector', 'mobile',
                'founded_date', 'employee_count', 'logo_url'] <> '{}'::jsonb
        )
    ) THEN
        RAISE EXCEPTION 'Legacy company data contains unknown fields. Review the migration before starting.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM companies.onboarding AS o
        CROSS JOIN LATERAL jsonb_array_elements(coalesce(nullif(o.data->'socialLinks', 'null'::jsonb), '[]'::jsonb)) AS links(link)
        WHERE jsonb_typeof(link) <> 'object'
            OR link - ARRAY['id', 'company_id', 'platform', 'profile_url', 'url'] <> '{}'::jsonb
    ) THEN
        RAISE EXCEPTION 'Legacy company links contain unknown fields. Review the migration before starting.';
    END IF;

    INSERT INTO companies.company_profiles
        (onboarding_id, company_id, name, legal_name, sector, mobile, founded_date, employee_count, logo_url)
    SELECT o.id, coalesce(o.data#>>'{company,id}', u.data->>'companyId', 'comp-dort-asia'),
           coalesce(o.data#>>'{company,name}', ''), coalesce(o.data#>>'{company,legal_name}', ''),
           coalesce(o.data#>>'{company,sector}', ''), coalesce(o.data#>>'{company,mobile}', ''),
           nullif(o.data#>>'{company,founded_date}', '')::date,
           nullif(o.data#>>'{company,employee_count}', '')::numeric, o.data#>>'{company,logo_url}'
    FROM companies.onboarding AS o
    LEFT JOIN companies.users AS u ON u.id = o.id
    WHERE o.data ? 'company' OR o.data ? 'socialLinks'
    ON CONFLICT (onboarding_id) DO NOTHING;

    INSERT INTO companies.company_social_links (onboarding_id, position, link_id, company_id, platform, profile_url)
    SELECT o.id, (links.ordinality - 1)::integer, link->>'id', link->>'company_id',
           coalesce(link->>'platform', ''), coalesce(link->>'profile_url', link->>'url', '')
    FROM companies.onboarding AS o
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(nullif(o.data->'socialLinks', 'null'::jsonb), '[]'::jsonb))
        WITH ORDINALITY AS links(link, ordinality)
    ON CONFLICT (onboarding_id, position) DO NOTHING;

    UPDATE companies.onboarding
    SET data = data - 'company' - 'socialLinks'
    WHERE data ? 'company' OR data ? 'socialLinks';

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'companies.onboarding'::regclass AND conname = 'onboarding_company_columns_only'
    ) THEN
        ALTER TABLE companies.onboarding ADD CONSTRAINT onboarding_company_columns_only
            CHECK (NOT (data ? 'company' OR data ? 'socialLinks'));
    END IF;
END;
$schema$;
