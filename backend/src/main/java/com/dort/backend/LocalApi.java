package com.dort.backend;

import static com.dort.backend.Records.Table.*;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Controller
class LocalApi {
    private static final List<Map<String, Object>> RUNS = List.of(
            Map.of("id", "PAY-001", "period", "January 2027", "team", "Operations", "employees", 12, "status", "Draft"),
            Map.of("id", "PAY-002", "period", "January 2027", "team", "Studio", "employees", 8, "status", "In review"));
    private final Records db;
    private final Auth auth;
    private final RequestJournal journal;
    private final CompanyProfiles companies;

    LocalApi(Records db, Auth auth, RequestJournal journal, CompanyProfiles companies) {
        this.db = db;
        this.auth = auth;
        this.journal = journal;
        this.companies = companies;
    }

    @GetMapping("/api/health")
    @ResponseBody
    Map<String, String> health() { return Map.of("status", "up", "service", "dort-finanace"); }

    @GetMapping("/api/ready")
    ResponseEntity<Map<String, String>> ready() {
        boolean available = db.ready();
        return ResponseEntity.status(available ? 200 : 503).body(Map.of("status", available ? "ready" : "unavailable"));
    }

    @GetMapping("/api/payroll-runs")
    @ResponseBody
    Map<String, Object> payroll(@RequestHeader(name = "Authorization", required = false) String authorization) {
        auth.identity(authorization);
        return Map.of("runs", RUNS);
    }

    @GetMapping({"/_local", "/_local/"})
    String dashboard() { return "forward:/_local/index.html"; }

    @GetMapping("/_local/snapshot")
    @ResponseBody
    Map<String, Object> snapshot() {
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("Users", db.count(USERS));
        counts.put("Onboarding", db.count(ONBOARDING));
        counts.put("Uploads", db.count(FILES));
        counts.put("Session records", db.count(SESSIONS));
        Map<String, Object> tables = new LinkedHashMap<>();
        tables.put("Users", db.rows(USERS).stream().map(user -> Arrays.asList(
                user.get("id"), user.get("companyId"), user.get("verified"), user.get("onboarded"), user.get("updatedAt"))).toList());
        tables.put("Onboarding", companies.dashboardRows());
        tables.put("Uploads", db.rows(FILES).stream().map(row -> Arrays.asList(
                row.get("id"), row.get("mime"), row.get("createdAt"))).toList());
        tables.put("Payroll", RUNS.stream().map(run -> List.of(run.get("id"), run.get("period"), run.get("status"))).toList());
        tables.put("Requests", journal.rows());
        return Map.of("ready", true, "counts", counts, "tables", tables);
    }
}
