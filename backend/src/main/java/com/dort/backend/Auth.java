package com.dort.backend;

import static com.dort.backend.Records.Table.*;
import static java.nio.charset.StandardCharsets.UTF_8;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.bouncycastle.crypto.generators.SCrypt;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/auth")
class Auth {
    private static final String COMPANY = "comp-dort-asia";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long ACCESS_MILLIS = 900_000;
    private static final long REFRESH_MILLIS = 604_800_000;
    private static final long OTP_MILLIS = 600_000;
    private static final HexFormat HEX = HexFormat.of();
    private final Records db;
    private final ObjectMapper json;
    private final Environment environment;
    private final Map<String, Otp> challenges = new ConcurrentHashMap<>();
    private volatile String secret;

    private record Otp(String code, long expires) {}
    record Identity(String sessionId, String userId, ObjectNode user) {}

    Auth(Records db, ObjectMapper json, Environment environment) {
        this.db = db;
        this.json = json;
        this.environment = environment;
    }

    @Bean
    ApplicationRunner initializeAuthentication() {
        return args -> {
            String persisted = db.tokenSecret(randomHex(32));
            secret = environment.getProperty("DORT_FINANACE_AUTH_SECRET",
                    environment.getProperty("PAYNOTE_AUTH_SECRET", persisted));
            String email = "admin@dort-finanace.local";
            if (db.userByEmail(email).isEmpty()) {
                ObjectNode user = newUser("user-dort-finanace-admin", "Dort Finanace Admin", email, "DortFinanace123!");
                user.put("firstName", "Dort Finanace").put("lastName", "Admin").put("designation", "Administrator");
                user.put("verified", true).put("onboarded", true);
                db.insert(USERS, user.path("id").asText(), user);
            }
        };
    }

    @PostMapping("/authentication/signup")
    Map<String, Object> signup(@RequestBody ObjectNode body) {
        String name = text(body, "fullName");
        String email = email(body);
        String password = body.path("password").asText();
        if (name.isBlank() || email.isBlank() || password.length() < 6) throw bad("Name, email and a 6+ character password are required.");
        ObjectNode user = newUser(UUID.randomUUID().toString(), name, email, password);
        if (!db.insert(USERS, user.path("id").asText(), user)) throw error(HttpStatus.CONFLICT, "An account with this email already exists.");
        sendCode(email, "signup");
        return Map.of("success", true, "email", email, "message", "Verification code sent.");
    }

    @PostMapping("/authentication/login")
    @Transactional
    public ObjectNode login(@RequestBody ObjectNode body) {
        return loginUser(body, false);
    }

    @PostMapping("/authentication/employee-login")
    @Transactional
    public ObjectNode employeeLogin(@RequestBody ObjectNode body) {
        return loginUser(body, true);
    }

    private ObjectNode loginUser(ObjectNode body, boolean employee) {
        String email = email(body);
        ObjectNode user = db.userByEmail(email).orElse(null);
        if (user == null || (employee && !text(body, "companyId").equals(user.path("companyId").asText()))
                || !checkPassword(body.path("password").asText(), user.path("passwordHash").asText())) {
            throw unauthorized(employee ? "Invalid company, email, or password." : "Invalid email or password.");
        }
        audit(user.path("id").asText(), employee ? "EMPLOYEE_LOGIN_SUCCESS" : "LOGIN_SUCCESS", "Signed in as " + email);
        return issueSession(user);
    }

    @GetMapping("/authentication/login/companies")
    Map<String, Object> companies() {
        return Map.of("success", true, "companies", java.util.List.of(Map.of("id", COMPANY, "name", "Dort asia pte ltd")));
    }

    @PostMapping("/authentication/otp/send")
    Map<String, Object> send(@RequestBody ObjectNode body) {
        String email = email(body);
        sendCode(email, purpose(body));
        return Map.of("success", true, "email", email, "cooldownSeconds", 30, "message", "OTP sent.");
    }

    @PostMapping("/authentication/otp/verify")
    @Transactional
    public ObjectNode verify(@RequestBody ObjectNode body) {
        String email = email(body);
        String purpose = purpose(body);
        requireCode(email, purpose, text(body, "otp"), true);
        ObjectNode user = findUser(email);
        String id = user.path("id").asText();
        user = db.lock(USERS, id).orElseThrow(() -> unauthorized("Account not found."));
        user.put("verified", true).put("updatedAt", Instant.now().toString());
        db.put(USERS, id, user);
        audit(id, "OTP_VERIFIED", "Verified " + purpose + " code for " + email);
        return issueSession(user);
    }

    @PostMapping("/authentication/refresh-token")
    @Transactional
    public ObjectNode refresh(@RequestBody ObjectNode body) {
        String token = text(body, "refreshToken");
        ObjectNode claims = claims(token, "refresh");
        String key = tokenKey(token);
        String sessionId = claims.path("sid").asText();
        db.lock(SESSIONS, sessionId).orElseThrow(() -> unauthorized("Invalid refresh token."));
        ObjectNode stored = db.lock(REFRESH_TOKENS, key).orElseThrow(() -> unauthorized("Invalid refresh token."));
        if (!sessionId.equals(stored.path("sessionId").asText())) throw unauthorized("Invalid refresh token.");
        ObjectNode user = db.get(USERS, stored.path("userId").asText()).orElseThrow(() -> unauthorized("User not found."));
        db.deleteSessionTokens(sessionId);
        db.delete(SESSIONS, sessionId);
        return issueSession(user);
    }

    @GetMapping("/authentication/mfa-methods")
    ObjectNode methods(@RequestParam(defaultValue = "") String email) {
        String normalized = email.strip().toLowerCase(Locale.ROOT);
        ObjectNode result = ok().put("hasPasskeys", false).put("hasTotp", false)
                .put("hasRecoveryCodes", false).put("hasMobile", false).put("primaryEmail", normalized);
        db.userByEmail(normalized).ifPresent(user -> {
            result.set("primaryEmail", user.path("email"));
            result.set("displayName", user.path("fullName"));
        });
        return result;
    }

    @GetMapping("/authentication/oauth/google/config")
    Map<String, Boolean> oauth() { return Map.of("enabled", false); }

    @PostMapping("/authentication/recovery/send")
    ObjectNode recoverySend(@RequestBody ObjectNode body) {
        sendCode(email(body), "recovery");
        return ok().put("message", "Recovery code sent.");
    }

    @PostMapping("/authentication/recovery/verify")
    ObjectNode recoveryVerify(@RequestBody ObjectNode body) {
        requireCode(email(body), "recovery", text(body, "otp"), false);
        return ok().put("message", "Recovery code verified.");
    }

    @PostMapping("/authentication/recovery/reset-password")
    @Transactional
    public ObjectNode recoveryReset(@RequestBody ObjectNode body) {
        String email = email(body);
        String password = body.path("newPassword").asText(body.path("password").asText());
        if (password.length() < 6) throw bad("A 6+ character password is required.");
        requireCode(email, "recovery", text(body, "otp"), true);
        String id = findUser(email).path("id").asText();
        ObjectNode user = db.lock(USERS, id).orElseThrow(() -> unauthorized("Account not found."));
        user.put("passwordHash", passwordHash(password)).put("updatedAt", Instant.now().toString());
        db.put(USERS, id, user);
        audit(id, "PASSWORD_RESET", "Password reset for " + email);
        return ok().put("message", "Password updated.");
    }

    @GetMapping("/resource/getLoggedInUserDetail")
    ObjectNode detail(@RequestHeader(name = "Authorization", required = false) String authorization) {
        ObjectNode result = ok().put("mfaRequired", false);
        result.set("user", userDetails(identity(authorization).user()));
        return result;
    }

    @PostMapping("/resource/logout")
    @Transactional
    public ObjectNode logout(@RequestHeader(name = "Authorization", required = false) String authorization) {
        Identity identity = identity(authorization);
        db.lock(SESSIONS, identity.sessionId()).orElseThrow(() -> unauthorized("Session revoked."));
        db.deleteSessionTokens(identity.sessionId());
        db.delete(SESSIONS, identity.sessionId());
        audit(identity.userId(), "LOGOUT", "Signed out " + identity.user().path("email").asText());
        return ok().put("message", "Signed out.");
    }

    @GetMapping("/resource/mfa/primary-method")
    ObjectNode primary(@RequestHeader(name = "Authorization", required = false) String authorization) {
        return ok().put("primaryMethod", identity(authorization).user().path("primaryMethod").asText("totp"));
    }

    @PutMapping("/resource/mfa/primary-method")
    @Transactional
    public ObjectNode primaryUpdate(@RequestHeader(name = "Authorization", required = false) String authorization,
                                    @RequestBody ObjectNode body) {
        Identity identity = identity(authorization);
        ObjectNode user = db.lock(USERS, identity.userId()).orElseThrow(() -> unauthorized("User not found."));
        user.put("primaryMethod", "mobile".equals(text(body, "method")) ? "mobile" : "totp");
        db.put(USERS, identity.userId(), user);
        return ok();
    }

    @GetMapping("/resource/security-logs")
    Map<String, Object> logs(@RequestHeader(name = "Authorization", required = false) String authorization,
                             @RequestParam(defaultValue = "50") int limit) {
        return Map.of("success", true, "logs", db.securityLogs(identity(authorization).userId(), Math.clamp(limit, 0, 100)));
    }

    Identity identity(String authorization) {
        ObjectNode claims = claims(authorization != null && authorization.startsWith("Bearer ") ? authorization.substring(7) : "", "access");
        String sessionId = claims.path("sid").asText();
        String userId = claims.path("sub").asText();
        ObjectNode session = db.get(SESSIONS, sessionId).orElseThrow(() -> unauthorized("Session revoked."));
        if (!userId.equals(session.path("userId").asText())) throw unauthorized("Unauthorized");
        return new Identity(sessionId, userId, db.get(USERS, userId).orElseThrow(() -> unauthorized("User not found.")));
    }

    ObjectNode ok() { return db.object().put("success", true); }

    private ObjectNode findUser(String email) {
        return db.userByEmail(email).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Account not found."));
    }

    private ObjectNode issueSession(ObjectNode user) {
        String id = UUID.randomUUID().toString();
        String userId = user.path("id").asText();
        String access = sign(userId, id, "access", ACCESS_MILLIS);
        String refresh = sign(userId, id, "refresh", REFRESH_MILLIS);
        db.put(SESSIONS, id, db.object().put("userId", userId).put("createdAt", System.currentTimeMillis()));
        db.put(REFRESH_TOKENS, tokenKey(refresh), db.object().put("userId", userId).put("sessionId", id));
        ObjectNode result = ok().put("accessToken", access).put("refreshToken", refresh)
                .put("expiresIn", ACCESS_MILLIS / 1_000).put("sessionId", id).put("mfaRequired", false);
        result.set("user", userDetails(user));
        return result;
    }

    private ObjectNode userDetails(ObjectNode user) {
        ObjectNode result = db.object().put("onboarded", user.path("onboarded").asBoolean()).put("mfaEnrolled", false)
                .put("mobileVerified", false).putNull("mobile").putNull("backupMobile");
        for (String field : java.util.List.of("id", "email", "fullName", "firstName", "lastName", "designation", "avatarUrl", "updatedAt")) {
            result.set(field, user.get(field));
        }
        return result;
    }

    private ObjectNode newUser(String id, String name, String email, String password) {
        String[] names = name.split("\\s+", 2);
        ObjectNode user = db.object().put("id", id).put("email", email).put("fullName", name).put("firstName", names[0])
                .put("companyId", COMPANY).put("passwordHash", passwordHash(password)).put("verified", false)
                .put("onboarded", false).put("primaryMethod", "totp").put("updatedAt", Instant.now().toString());
        return names.length == 2 ? user.put("lastName", names[1]) : user.putNull("lastName");
    }

    private void audit(String userId, String type, String description) {
        String id = UUID.randomUUID().toString();
        db.put(SECURITY_LOGS, id, db.object().put("id", id).put("userId", userId).put("event_type", type)
                .put("description", description).put("created_at", Instant.now().toString()));
    }

    private void sendCode(String email, String purpose) {
        if (email.isBlank()) throw bad("Email is required.");
        long now = System.currentTimeMillis();
        challenges.entrySet().removeIf(entry -> entry.getValue().expires() <= now);
        if (challenges.size() >= 1_000) throw error(HttpStatus.TOO_MANY_REQUESTS, "Too many pending codes.");
        String code = Integer.toString(100_000 + RANDOM.nextInt(900_000));
        challenges.put(email + ":" + purpose, new Otp(code, now + OTP_MILLIS));
        LoggerFactory.getLogger(Auth.class).info("Local {} OTP for {}: {}", purpose, email.replaceAll("[\\r\\n]", ""), code);
    }

    private void requireCode(String email, String purpose, String code, boolean consume) {
        String key = email + ":" + purpose;
        Otp entry = challenges.get(key);
        if (entry == null || entry.expires() <= System.currentTimeMillis() || !entry.code().equals(code)
                || (consume && !challenges.remove(key, entry))) throw bad("Invalid or expired verification code.");
    }

    private String sign(String userId, String session, String type, long ttl) {
        ObjectNode claims = db.object().put("sub", userId).put("sid", session).put("type", type)
                .put("exp", System.currentTimeMillis() + ttl);
        String body = Base64.getUrlEncoder().withoutPadding().encodeToString(claims.toString().getBytes(UTF_8));
        return body + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac(body));
    }

    private ObjectNode claims(String token, String type) {
        try {
            String[] parts = token.split("\\.", -1);
            if (secret != null && parts.length == 2 && MessageDigest.isEqual(mac(parts[0]), Base64.getUrlDecoder().decode(parts[1]))) {
                ObjectNode payload = (ObjectNode) json.readTree(Base64.getUrlDecoder().decode(parts[0]));
                if (type.equals(payload.path("type").asText()) && payload.path("exp").asLong() > System.currentTimeMillis()) return payload;
            }
        } catch (java.io.IOException | IllegalArgumentException | ClassCastException ignored) {
            // Invalid claims are handled uniformly below.
        }
        throw unauthorized("Unauthorized");
    }

    private byte[] mac(String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(UTF_8), "HmacSHA256"));
            return mac.doFinal(body.getBytes(UTF_8));
        } catch (java.security.GeneralSecurityException error) {
            throw new IllegalStateException(error);
        }
    }

    private static String tokenKey(String token) {
        try {
            return HEX.formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(UTF_8)));
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static String randomHex(int size) {
        byte[] bytes = new byte[size];
        RANDOM.nextBytes(bytes);
        return HEX.formatHex(bytes);
    }

    private static String passwordHash(String password) {
        String salt = randomHex(16);
        return salt + ":" + HEX.formatHex(derive(password, salt));
    }

    private static boolean checkPassword(String password, String stored) {
        String[] parts = stored.split(":", 2);
        return parts.length == 2 && parts[1].matches("[0-9a-f]{128}")
                && MessageDigest.isEqual(derive(password, parts[0]), HEX.parseHex(parts[1]));
    }

    private static byte[] derive(String password, String salt) {
        return SCrypt.generate(password.getBytes(UTF_8), salt.getBytes(UTF_8), 16_384, 8, 1, 64);
    }

    static String text(ObjectNode body, String field) { return body.path(field).asText("").strip(); }
    private static String email(ObjectNode body) { return text(body, "email").toLowerCase(Locale.ROOT); }
    private static String purpose(ObjectNode body) { return "signup".equals(text(body, "purpose")) ? "signup" : "login"; }
    static ResponseStatusException bad(String message) { return error(HttpStatus.BAD_REQUEST, message); }
    static ResponseStatusException unauthorized(String message) { return error(HttpStatus.UNAUTHORIZED, message); }
    static ResponseStatusException error(HttpStatus status, String message) { return new ResponseStatusException(status, message); }
}
