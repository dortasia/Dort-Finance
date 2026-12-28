import express from 'express';
import { requireAuth } from './auth.js';
import { saveStore, store } from './store.js';

function getOrCreateState(user) {
    let state = store.onboarding[user.id];
    if (!state) {
        state = {
            session: { user_id: user.id, userId: user.id },
            profile: {
                id: user.id,
                first_name: user.firstName ?? '',
                last_name: user.lastName ?? '',
                full_name: user.fullName ?? '',
                designation: user.designation ?? null,
                nationality: null,
                mobile: null,
                date_of_birth: null,
                avatar_url: user.avatarUrl ?? null,
            },
            company: {
                id: user.companyId ?? 'comp-dort-asia',
                name: '',
                legal_name: '',
                sector: '',
                mobile: '',
                founded_date: null,
                employee_count: null,
                logo_url: null,
            },
            socialLinks: [],
            userMetadata: {},
        };
    }
    return state;
}

export function createOnboardingRouter() {
    const router = express.Router();
    router.use(requireAuth);

    router.get('/state', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        if (!store.onboarding[req.authUser.id]) {
            store.onboarding[req.authUser.id] = state;
            await saveStore();
        }
        return res.json({ success: true, ...state });
    });

    router.post('/company', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        const { name, legalName, sector, mobile, foundedDate } = req.body ?? {};
        if (!name || !legalName || !sector || !mobile) {
            return res.status(400).json({ success: false, message: 'Company Name, Legal Name, Sector, and Mobile are required.' });
        }
        state.company = {
            ...state.company,
            name: String(name),
            legal_name: String(legalName),
            sector: String(sector),
            mobile: String(mobile),
            founded_date: foundedDate ?? null,
        };
        store.onboarding[req.authUser.id] = state;
        await saveStore();
        return res.json({ success: true });
    });

    router.post('/personal-details', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        const { firstName, lastName, designation, nationality, mobile, dateOfBirth } = req.body ?? {};
        if (!firstName) {
            return res.status(400).json({ success: false, message: 'First name is required.' });
        }
        state.profile = {
            ...state.profile,
            first_name: String(firstName),
            last_name: lastName ? String(lastName) : null,
            full_name: [firstName, lastName].filter(Boolean).join(' '),
            designation: designation ? String(designation) : null,
            nationality: nationality ? String(nationality) : null,
            mobile: mobile ? String(mobile) : null,
            date_of_birth: dateOfBirth ?? null,
        };
        req.authUser.firstName = state.profile.first_name;
        req.authUser.lastName = state.profile.last_name;
        req.authUser.fullName = state.profile.full_name;
        req.authUser.designation = state.profile.designation;
        store.onboarding[req.authUser.id] = state;
        await saveStore();
        return res.json({ success: true });
    });

    router.post('/employees', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        const count = Number(req.body?.employeeCount ?? 0);
        if (Number.isNaN(count) || count < 0) {
            return res.status(400).json({ success: false, message: 'Employee count must be a positive number.' });
        }
        state.company.employee_count = count;
        store.onboarding[req.authUser.id] = state;
        await saveStore();
        return res.json({ success: true });
    });

    router.post('/social-links', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        const links = Array.isArray(req.body?.links) ? req.body.links : [];
        state.socialLinks = links.map((l) => ({
            platform: String(l.platform ?? ''),
            profile_url: String(l.profile_url ?? l.url ?? ''),
        }));
        store.onboarding[req.authUser.id] = state;
        await saveStore();
        return res.json({ success: true });
    });

    router.post('/profile-pictures', async (req, res) => {
        const state = getOrCreateState(req.authUser);
        const { companyLogoUrl, userAvatarUrl } = req.body ?? {};
        if (companyLogoUrl !== undefined) state.company.logo_url = companyLogoUrl;
        if (userAvatarUrl !== undefined) {
            state.profile.avatar_url = userAvatarUrl;
            req.authUser.avatarUrl = userAvatarUrl;
        }
        store.onboarding[req.authUser.id] = state;
        await saveStore();
        return res.json({ success: true });
    });

    router.post('/advance-to-terms', (_req, res) => {
        return res.json({ success: true });
    });

    router.post('/complete', async (req, res) => {
        req.authUser.onboarded = true;
        req.authUser.updatedAt = new Date().toISOString();
        await saveStore();
        return res.json({ success: true });
    });

    return router;
}
