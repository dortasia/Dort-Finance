import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from './config.js';

const { Client } = pg;
const tables = {
    users: 'users',
    sessions: 'sessions',
    refreshTokens: 'refresh_tokens',
    onboarding: 'onboarding',
    securityLogs: 'security_logs',
    files: 'files',
};
export const UPLOADS_DIR = path.join(config.dataDir, 'uploads');
const legacyPath = path.join(config.dataDir, 'db.json');
const client = new Client({
    connectionString: config.databaseUrl,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    application_name: 'dort-finanace-local',
});
let ready = false;
let persisted = {};
let requestQueue = Promise.resolve();
let pendingWrite = Promise.resolve();

client.on('error', (error) => {
    ready = false;
    console.error(JSON.stringify({ event: 'database.connection_lost', code: error.code }));
});

export function refreshTokenKey(token) {
    return createHash('sha256').update(token).digest('hex');
}

function legacyStore() {
    if (!fs.existsSync(legacyPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('The legacy database must be a JSON object.');
    }
    for (const field of Object.keys(tables)) {
        const value = parsed[field];
        if (value == null) continue;
        if (field === 'securityLogs' ? !Array.isArray(value) : typeof value !== 'object' || Array.isArray(value)) {
            throw new Error(`Invalid legacy field: ${field}`);
        }
    }
    const tokens = Object.entries(parsed.refreshTokens ?? {});
    parsed.refreshTokens = Object.fromEntries(tokens.map(([token, record]) => [refreshTokenKey(token), record]));
    parsed.securityLogs = (parsed.securityLogs ?? []).map((entry) => ({ ...entry, id: entry.id ?? randomUUID() }));
    return parsed;
}

function rowsFor(state, field) {
    return field === 'securityLogs'
        ? new Map(state.securityLogs.map((entry) => [entry.id, JSON.stringify(entry)]))
        : new Map(Object.entries(state[field]).map(([id, entry]) => [id, JSON.stringify(entry)]));
}

async function writeRows(state, previous) {
    const next = {};
    for (const [field, table] of Object.entries(tables)) {
        const rows = rowsFor(state, field);
        const before = previous[field] ?? new Map();
        const removed = [...before.keys()].filter((id) => !rows.has(id));
        if (removed.length) await client.query(`DELETE FROM dort.${table} WHERE id = ANY($1::text[])`, [removed]);
        const changed = [...rows].filter(([id, data]) => before.get(id) !== data);
        if (changed.length) {
            await client.query(`INSERT INTO dort.${table} (id, data)
                SELECT id, data::jsonb FROM unnest($1::text[], $2::text[]) AS input(id, data)
                ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
            [changed.map(([id]) => id), changed.map(([, data]) => data)]);
        }
        next[field] = rows;
    }
    return next;
}

async function initialize() {
    try {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        await client.connect();
        const { rows: [lock] } = await client.query('SELECT pg_try_advisory_lock(8042, 1) AS acquired');
        if (!lock.acquired) throw new Error('Another local API process is using this database.');
        await client.query('BEGIN');
        const { rows: [schema] } = await client.query("SELECT to_regnamespace('companies') IS NOT NULL AS migrated");
        if (schema.migrated) throw new Error('The legacy backend requires a restored pre-migration database.');
        await client.query(fs.readFileSync(new URL('./legacy-schema.sql', import.meta.url), 'utf8'));
        const { rows: [setting] } = await client.query("SELECT value FROM dort.settings WHERE key = 'token_secret'");
        const state = {};
        if (setting) {
            state.tokenSecret = setting.value;
            for (const [field, table] of Object.entries(tables)) {
                const { rows } = await client.query(`SELECT id, data FROM dort.${table} ORDER BY id`);
                state[field] = field === 'securityLogs'
                    ? rows.map(({ data }) => data).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
                    : Object.assign(Object.create(null), Object.fromEntries(rows.map(({ id, data }) => [id, data])));
                persisted[field] = rowsFor(state, field);
            }
        } else {
            const legacy = legacyStore();
            state.tokenSecret = legacy.tokenSecret || randomBytes(32).toString('hex');
            for (const field of Object.keys(tables)) {
                state[field] = field === 'securityLogs' ? (legacy[field] ?? [])
                    : Object.assign(Object.create(null), legacy[field]);
            }
            await client.query("INSERT INTO dort.settings (key, value) VALUES ('token_secret', $1)", [state.tokenSecret]);
            persisted = await writeRows(state, {});
        }
        await client.query('COMMIT');
        ready = true;
        return state;
    } catch (error) {
        await client.end().catch(() => {});
        throw new Error(`Could not initialize PostgreSQL: ${error.code ?? error.message}. See backend/OPERATIONS.md.`);
    }
}

export const store = await initialize();
export const isStoreReady = () => ready;

export async function checkStoreReady() {
    if (!ready) return false;
    try {
        await client.query('SELECT 1');
        return ready;
    } catch {
        return false;
    }
}

async function commitChanges() {
    try {
        await client.query('BEGIN');
        const next = await writeRows(store, persisted);
        await client.query('COMMIT');
        persisted = next;
    } catch (error) {
        ready = false;
        await client.query('ROLLBACK').catch(() => {});
        throw new Error('PostgreSQL write failed.', { cause: error });
    }
}

export function saveStore() {
    const write = commitChanges();
    pendingWrite = write.catch(() => {});
    return write;
}

export async function serializeStoreRequests(_request, response, next) {
    const previous = requestQueue;
    let release;
    requestQueue = new Promise((resolve) => { release = resolve; });
    await previous;
    if (response.destroyed) return release();
    response.once('close', () => { pendingWrite.then(release); });
    next();
}

export async function closeStore() {
    await pendingWrite;
    await client.end();
}
