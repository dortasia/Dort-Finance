package com.dort.backend;

import static com.dort.backend.Records.Table.*;
import static com.dort.backend.Auth.text;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/hrms/onboarding")
class Onboarding {
    private final Records db;
    private final Auth auth;
    private final CompanyProfiles companies;

    Onboarding(Records db, Auth auth, CompanyProfiles companies) {
        this.db = db;
        this.auth = auth;
        this.companies = companies;
    }

    @GetMapping("/state")
    @Transactional
    public ObjectNode state(@RequestHeader(name = "Authorization", required = false) String authorization) {
        Auth.Identity identity = auth.identity(authorization);
        ObjectNode user = lockUser(identity.userId());
        ObjectNode state = db.get(ONBOARDING, identity.userId()).orElseGet(() -> {
            ObjectNode initial = initialState(user);
            db.put(ONBOARDING, identity.userId(), initial);
            return initial;
        });
        CompanyProfiles.Profile company = companies.get(identity.userId()).orElseGet(() -> {
            CompanyProfiles.Profile initial = initialCompany(user);
            companies.put(identity.userId(), initial);
            return initial;
        });
        ObjectNode result = auth.ok().setAll(state);
        result.set("company", companyResponse(company));
        ArrayNode links = result.putArray("socialLinks");
        for (CompanyProfiles.SocialLink link : companies.links(identity.userId())) {
            ObjectNode item = links.addObject().put("platform", link.platform()).put("profile_url", link.profileUrl());
            if (link.id() != null) item.put("id", link.id());
            if (link.companyId() != null) item.put("company_id", link.companyId());
        }
        return result;
    }

    @PostMapping("/{step}")
    @Transactional
    public ObjectNode save(@RequestHeader(name = "Authorization", required = false) String authorization,
                           @PathVariable String step, @RequestBody(required = false) ObjectNode request) {
        Auth.Identity identity = auth.identity(authorization);
        String id = identity.userId();
        if ("advance-to-terms".equals(step)) return auth.ok();
        ObjectNode user = lockUser(id);
        if ("complete".equals(step)) {
            user.put("onboarded", true).put("updatedAt", Instant.now().toString());
            db.put(USERS, id, user);
            return auth.ok();
        }
        ObjectNode body = request != null ? request : db.object();
        ObjectNode state = db.lock(ONBOARDING, id).orElseGet(() -> initialState(user));
        CompanyProfiles.Profile company = companies.get(id).orElseGet(() -> initialCompany(user));
        ObjectNode profile = state.withObject("/profile");
        switch (step) {
            case "company" -> {
                for (String field : List.of("name", "legalName", "sector", "mobile")) {
                    if (text(body, field).isEmpty()) throw Auth.bad("Company Name, Legal Name, Sector, and Mobile are required.");
                }
                company = company.withDetails(text(body, "name"), text(body, "legalName"), text(body, "sector"),
                        text(body, "mobile"), foundedDate(text(body, "foundedDate")));
            }
            case "personal-details" -> {
                String first = text(body, "firstName");
                String last = text(body, "lastName");
                if (first.isEmpty()) throw Auth.bad("First name is required.");
                String full = last.isEmpty() ? first : first + " " + last;
                profile.put("first_name", first).put("full_name", full);
                nullable(profile, "last_name", last);
                for (String field : List.of("designation", "nationality", "mobile")) nullable(profile, field, text(body, field));
                nullable(profile, "date_of_birth", text(body, "dateOfBirth"));
                user.put("firstName", first).put("fullName", full);
                user.set("lastName", profile.get("last_name"));
                user.set("designation", profile.get("designation"));
                db.put(USERS, id, user);
            }
            case "employees" -> {
                BigDecimal count;
                try {
                    count = new BigDecimal(body.path("employeeCount").asText("0"));
                } catch (NumberFormatException error) {
                    throw Auth.bad("Employee count must be a non-negative number.");
                }
                if (count.signum() < 0 || count.precision() > 32 || Math.abs((long) count.scale()) > 16) {
                    throw Auth.bad("Employee count must be a non-negative number.");
                }
                company = company.withEmployeeCount(count);
            }
            case "social-links" -> { /* Written after the parent rows exist. */ }
            case "profile-pictures" -> {
                if (body.has("companyLogoUrl")) company = company.withLogoUrl(body.path("companyLogoUrl").asText(null));
                if (body.has("userAvatarUrl")) {
                    profile.set("avatar_url", body.get("userAvatarUrl"));
                    user.set("avatarUrl", body.get("userAvatarUrl"));
                    db.put(USERS, id, user);
                }
            }
            default -> throw Auth.error(HttpStatus.NOT_FOUND, "Route not found.");
        }
        db.put(ONBOARDING, id, state);
        companies.put(id, company);
        if ("social-links".equals(step)) companies.replaceLinks(id, socialLinks(body.path("links")));
        return auth.ok();
    }

    private static List<CompanyProfiles.SocialLink> socialLinks(JsonNode input) {
        List<CompanyProfiles.SocialLink> links = new ArrayList<>();
        if (input.isArray()) input.forEach(link -> links.add(new CompanyProfiles.SocialLink(null, null,
                link.path("platform").asText(""), link.path("profile_url").asText(link.path("url").asText("")))));
        return links;
    }

    private static LocalDate foundedDate(String value) {
        if (value.isEmpty()) return null;
        try {
            return LocalDate.parse(value);
        } catch (DateTimeParseException error) {
            throw Auth.bad("Founded date must use YYYY-MM-DD.");
        }
    }

    private static CompanyProfiles.Profile initialCompany(ObjectNode user) {
        return CompanyProfiles.Profile.initial(user.path("companyId").asText("comp-dort-asia"));
    }

    private ObjectNode companyResponse(CompanyProfiles.Profile company) {
        ObjectNode response = db.object().put("id", company.companyId()).put("name", company.name())
                .put("legal_name", company.legalName()).put("sector", company.sector()).put("mobile", company.mobile())
                .put("employee_count", company.employeeCount()).put("logo_url", company.logoUrl());
        return response.put("founded_date", company.foundedDate() == null ? null : company.foundedDate().toString());
    }

    private ObjectNode lockUser(String id) {
        return db.lock(USERS, id).orElseThrow(() -> Auth.unauthorized("User not found."));
    }

    private ObjectNode initialState(ObjectNode user) {
        String id = user.path("id").asText();
        ObjectNode state = db.object();
        state.putObject("session").put("user_id", id).put("userId", id);
        ObjectNode profile = state.putObject("profile").put("id", id)
                .put("first_name", user.path("firstName").asText("")).put("last_name", user.path("lastName").asText(""))
                .put("full_name", user.path("fullName").asText(""))
                .putNull("nationality").putNull("mobile").putNull("date_of_birth");
        profile.set("designation", user.get("designation"));
        profile.set("avatar_url", user.get("avatarUrl"));
        state.putObject("userMetadata");
        return state;
    }

    private static void nullable(ObjectNode node, String field, String value) {
        if (value.isEmpty()) node.putNull(field);
        else node.put(field, value);
    }
}
