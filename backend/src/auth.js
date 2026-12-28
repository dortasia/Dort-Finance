import crypto from 'node:crypto';
import express from 'express';
import { refreshTokenKey, saveStore, store } from './store.js';

const TOKEN_SECRET = process.env.DORT_FINANACE_AUTH_SECRET || process.env.PAYNOTE_AUTH_SECRET || store.tokenSecret;
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const pendingOtps = new Map();

const COMPANIES = [
    { id: 'comp-dort-asia', name: 'Dort asia pte ltd' },
];

function findUserByEmail(email) {
    const clean = String(email ?? '').trim().toLowerCase();
    return Object.values(store.users).find((u) => u.email === clean) ?? null;
}

function findUserById(id) {
    return store.users[id] ?? null;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
    const [salt, hash] = String(stored).split(':');
    if (!salt || !hash) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function signToken(payload, ttlMs) {
    const data = {
        ...payload,
        exp: Date.now() + ttlMs,
    };
    const body = Buffer.from(JSON.stringify(data)).toString('base64url');
    const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
    return `${body}.${sig}`;
}

function verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (!parsed.exp || Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

function toUserBean(user) {
    return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        firstName: user.firstName,
        lastName: user.lastName,
        designation: user.designation ?? null,
        avatarUrl: user.avatarUrl ?? null,
        onboarded: Boolean(user.onboarded),
        mfaEnrolled: false,
        updatedAt: user.updatedAt,
        mobile: null,
        backupMobile: null,
        mobileVerified: false,
    };
}

async function issueSession(user) {
    const sessionId = crypto.randomUUID();
    const accessToken = signToken({ sub: user.id, sid: sessionId, type: 'access' }, ACCESS_TTL_MS);
    const refreshToken = signToken({ sub: user.id, sid: sessionId, type: 'refresh' }, REFRESH_TTL_MS);
    store.sessions[sessionId] = { userId: user.id, createdAt: Date.now() };
    store.refreshTokens[refreshTokenKey(refreshToken)] = { userId: user.id, sessionId };
    await saveStore();
    return {
        success: true,
        accessToken,
        refreshToken,
        expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
        sessionId,
        mfaRequired: false,
        user: toUserBean(user),
    };
}

function recordLog(userId, event_type, description) {
    store.securityLogs.unshift({
        id: crypto.randomUUID(),
        userId,
        created_at: new Date().toISOString(),
        event_type,
        description,
    });
    if (store.securityLogs.length > 200) store.securityLogs.length = 200;
}

async function seedDemoUser() {
    const email = 'admin@dort-finanace.local';
    if (findUserByEmail(email)) return;
    const user = {
        id: 'user-dort-finanace-admin',
        email,
        fullName: 'Dort Finanace Admin',
        firstName: 'Dort Finanace',
        lastName: 'Admin',
        designation: 'Administrator',
        companyId: 'comp-dort-asia',
        passwordHash: hashPassword('DortFinanace123!'),
        verified: true,
        onboarded: true,
        primaryMethod: 'totp',
        updatedAt: new Date().toISOString(),
    };
    store.users[user.id] = user;
    await saveStore();
}

await seedDemoUser();

export function requireAuth(req, res, next) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const claims = verifyToken(token);
    if (!claims || claims.type !== 'access') {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    if (!store.sessions[claims.sid]) {
        return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Session revoked' });
    }
    const user = findUserById(claims.sub);
    if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
    }
    req.authUser = user;
    req.authSessionId = claims.sid;
    return next();
}

export function createAuthRouter() {
    const router = express.Router();

    router.post('/authentication/signup', async (req, res) => {
        const fullName = String(req.body?.fullName ?? '').trim();
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const password = String(req.body?.password ?? '');
        if (!fullName || !email || password.length < 6) {
            return res.status(400).json({ success: false, message: 'Full name, valid email, and 6+ character password are required.' });
        }
        if (findUserByEmail(email)) {
            return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        }
        const [firstName, ...rest] = fullName.split(/\s+/);
        const user = {
            id: crypto.randomUUID(),
            email,
            fullName,
            firstName,
            lastName: rest.join(' ') || null,
            companyId: 'comp-dort-asia',
            passwordHash: hashPassword(password),
            verified: false,
            onboarded: false,
            primaryMethod: 'totp',
            updatedAt: new Date().toISOString(),
        };
        store.users[user.id] = user;
        await saveStore();

        const otp = String(crypto.randomInt(100000, 999999));
        pendingOtps.set(`${email}:signup`, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });
        console.log(`[Dort Finanace Auth] Signup OTP for ${email}: ${otp}`);

        return res.json({ success: true, email, message: 'Verification code sent.' });
    });

    router.post('/authentication/login', async (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const password = String(req.body?.password ?? '');
        const user = findUserByEmail(email);
        if (!user || !verifyPassword(password, user.passwordHash)) {
            return res.status(401).json({ success: false, message: 'Invalid email or password.' });
        }
        recordLog(user.id, 'LOGIN_SUCCESS', `Signed in as ${email}`);
        return res.json(await issueSession(user));
    });

    router.get('/authentication/login/companies', (_req, res) => {
        return res.json({ success: true, companies: COMPANIES });
    });

    router.post('/authentication/employee-login', async (req, res) => {
        const companyId = String(req.body?.companyId ?? '').trim();
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const password = String(req.body?.password ?? '');
        const user = findUserByEmail(email);
        if (!companyId || !user || user.companyId !== companyId || !verifyPassword(password, user.passwordHash)) {
            return res.status(401).json({ success: false, message: 'Invalid company, email, or password.' });
        }
        recordLog(user.id, 'EMPLOYEE_LOGIN_SUCCESS', `Employee sign-in for ${email}`);
        return res.json(await issueSession(user));
    });

    router.post('/authentication/otp/send', (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const purpose = req.body?.purpose === 'signup' ? 'signup' : 'login';
        const otp = String(crypto.randomInt(100000, 999999));
        pendingOtps.set(`${email}:${purpose}`, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });
        console.log(`[Dort Finanace Auth] ${purpose.toUpperCase()} OTP for ${email}: ${otp}`);
        return res.json({ success: true, email, cooldownSeconds: 30, message: 'OTP sent.' });
    });

    router.post('/authentication/otp/verify', async (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const otp = String(req.body?.otp ?? '').trim();
        const purpose = req.body?.purpose === 'signup' ? 'signup' : 'login';
        const entry = pendingOtps.get(`${email}:${purpose}`);
        if (!entry || Date.now() > entry.expiresAt || entry.otp !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid or expired verification code.' });
        }
        pendingOtps.delete(`${email}:${purpose}`);
        const user = findUserByEmail(email);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Account not found.' });
        }
        user.verified = true;
        user.updatedAt = new Date().toISOString();
        recordLog(user.id, 'OTP_VERIFIED', `Verified ${purpose} code for ${email}`);
        return res.json(await issueSession(user));
    });

    router.post('/authentication/refresh-token', async (req, res) => {
        const token = String(req.body?.refreshToken ?? '');
        const claims = verifyToken(token);
        const key = refreshTokenKey(token);
        const stored = store.refreshTokens[key];
        if (!claims || claims.type !== 'refresh' || !stored || !store.sessions[stored.sessionId]) {
            return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
        }
        delete store.refreshTokens[key];
        delete store.sessions[stored.sessionId];
        const user = findUserById(stored.userId);
        if (!user) {
            await saveStore();
            return res.status(401).json({ success: false, message: 'User not found.' });
        }
        return res.json(await issueSession(user));
    });

    router.get('/authentication/mfa-methods', (req, res) => {
        const email = String(req.query?.email ?? '').trim().toLowerCase();
        const user = email ? findUserByEmail(email) : null;
        return res.json({
            success: true,
            hasPasskeys: false,
            hasTotp: false,
            hasRecoveryCodes: false,
            hasMobile: false,
            primaryEmail: user?.email ?? email ?? undefined,
            displayName: user?.fullName ?? undefined,
        });
    });

    router.get('/authentication/oauth/google/config', (_req, res) => {
        return res.json({ enabled: false });
    });

    router.post('/authentication/recovery/send', (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const otp = String(crypto.randomInt(100000, 999999));
        pendingOtps.set(`${email}:recovery`, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });
        console.log(`[Dort Finanace Auth] Recovery OTP for ${email}: ${otp}`);
        return res.json({ success: true, email, cooldownSeconds: 30, message: 'Recovery code sent.' });
    });

    router.post('/authentication/recovery/verify', (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const otp = String(req.body?.otp ?? '').trim();
        const entry = pendingOtps.get(`${email}:recovery`);
        if (!entry || Date.now() > entry.expiresAt || entry.otp !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid or expired recovery code.' });
        }
        return res.json({ success: true, message: 'Recovery code verified.' });
    });

    router.post('/authentication/recovery/reset-password', async (req, res) => {
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const otp = String(req.body?.otp ?? '').trim();
        const newPassword = String(req.body?.newPassword ?? req.body?.password ?? '');
        const entry = pendingOtps.get(`${email}:recovery`);
        if (!entry || Date.now() > entry.expiresAt || entry.otp !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid or expired recovery code.' });
        }
        const user = findUserByEmail(email);
        if (!user || newPassword.length < 6) {
            return res.status(400).json({ success: false, message: 'Valid user and 6+ character password required.' });
        }
        pendingOtps.delete(`${email}:recovery`);
        user.passwordHash = hashPassword(newPassword);
        user.updatedAt = new Date().toISOString();
        recordLog(user.id, 'PASSWORD_RESET', `Password reset for ${email}`);
        await saveStore();
        return res.json({ success: true, message: 'Password updated.' });
    });

    router.get('/resource/getLoggedInUserDetail', requireAuth, (req, res) => {
        return res.json({ success: true, user: toUserBean(req.authUser), mfaRequired: false });
    });

    router.post('/resource/logout', requireAuth, async (req, res) => {
        delete store.sessions[req.authSessionId];
        recordLog(req.authUser.id, 'LOGOUT', `Signed out ${req.authUser.email}`);
        await saveStore();
        return res.json({ success: true, message: 'Signed out.' });
    });

    router.get('/resource/mfa/primary-method', requireAuth, (req, res) => {
        return res.json({ success: true, primaryMethod: req.authUser.primaryMethod ?? 'totp' });
    });

    router.put('/resource/mfa/primary-method', requireAuth, async (req, res) => {
        req.authUser.primaryMethod = req.body?.method === 'mobile' ? 'mobile' : 'totp';
        await saveStore();
        return res.json({ success: true });
    });

    router.get('/resource/security-logs', requireAuth, (req, res) => {
        const limit = Math.min(Number(req.query?.limit ?? 50), 100);
        const logs = store.securityLogs.filter((l) => l.userId === req.authUser.id).slice(0, limit);
        return res.json({ success: true, logs });
    });

    return router;
}
