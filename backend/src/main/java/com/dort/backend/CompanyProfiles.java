package com.dort.backend;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class CompanyProfiles {
    record Profile(String companyId, String name, String legalName, String sector, String mobile,
                   LocalDate foundedDate, BigDecimal employeeCount, String logoUrl) {
        static Profile initial(String companyId) {
            return new Profile(companyId, "", "", "", "", null, null, null);
        }

        Profile withDetails(String name, String legalName, String sector, String mobile, LocalDate date) {
            return new Profile(companyId, name, legalName, sector, mobile, date, employeeCount, logoUrl);
        }

        Profile withEmployeeCount(BigDecimal count) {
            return new Profile(companyId, name, legalName, sector, mobile, foundedDate, count, logoUrl);
        }

        Profile withLogoUrl(String url) {
            return new Profile(companyId, name, legalName, sector, mobile, foundedDate, employeeCount, url);
        }
    }

    record SocialLink(String id, String companyId, String platform, String profileUrl) {}

    private final JdbcTemplate jdbc;

    CompanyProfiles(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Profile> get(String onboardingId) {
        return jdbc.query("""
                SELECT company_id, name, legal_name, sector, mobile, founded_date, employee_count, logo_url
                FROM companies.company_profiles WHERE onboarding_id = ?
                """, (row, index) -> new Profile(row.getString("company_id"), row.getString("name"),
                row.getString("legal_name"), row.getString("sector"), row.getString("mobile"),
                row.getObject("founded_date", LocalDate.class), row.getBigDecimal("employee_count"),
                row.getString("logo_url")), onboardingId).stream().findFirst();
    }

    void put(String onboardingId, Profile profile) {
        jdbc.update("""
                INSERT INTO companies.company_profiles
                    (onboarding_id, company_id, name, legal_name, sector, mobile, founded_date, employee_count, logo_url)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (onboarding_id) DO UPDATE SET
                    name = excluded.name, legal_name = excluded.legal_name, sector = excluded.sector,
                    mobile = excluded.mobile, founded_date = excluded.founded_date,
                    employee_count = excluded.employee_count, logo_url = excluded.logo_url
                """, onboardingId, profile.companyId(), profile.name(), profile.legalName(), profile.sector(),
                profile.mobile(), profile.foundedDate(), profile.employeeCount(), profile.logoUrl());
    }

    List<SocialLink> links(String onboardingId) {
        return jdbc.query("""
                SELECT link_id, company_id, platform, profile_url
                FROM companies.company_social_links WHERE onboarding_id = ? ORDER BY position
                """, (row, index) -> new SocialLink(row.getString("link_id"), row.getString("company_id"),
                row.getString("platform"), row.getString("profile_url")), onboardingId);
    }

    void replaceLinks(String onboardingId, List<SocialLink> links) {
        jdbc.update("DELETE FROM companies.company_social_links WHERE onboarding_id = ?", onboardingId);
        for (int position = 0; position < links.size(); position++) {
            SocialLink link = links.get(position);
            jdbc.update("""
                    INSERT INTO companies.company_social_links
                        (onboarding_id, position, link_id, company_id, platform, profile_url)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, onboardingId, position, link.id(), link.companyId(), link.platform(), link.profileUrl());
        }
    }

    List<List<Object>> dashboardRows() {
        return jdbc.query("""
                SELECT o.id, c.company_id, c.employee_count,
                    (SELECT count(*) FROM companies.company_social_links WHERE onboarding_id = o.id)
                FROM companies.onboarding AS o LEFT JOIN companies.company_profiles AS c ON c.onboarding_id = o.id
                ORDER BY o.id DESC LIMIT 100
                """, (row, index) -> Arrays.asList(row.getString(1), row.getString(2), row.getBigDecimal(3), row.getLong(4)));
    }
}
