import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import { draftRuns } from './drafts.js';
import { store } from './store.js';

const directory = fileURLToPath(new URL('./local-dashboard/', import.meta.url));
const localHosts = new Set(['127.0.0.1', 'localhost'].map(
    (host) => new URL(`http://${host}:${config.port}`).host,
));

export function createLocalDashboard({ recentRequests, isReady }) {
    const router = express.Router();
    router.use((request, response, next) => {
        const site = request.get('Sec-Fetch-Site');
        if (request.socket.remoteAddress !== config.host ||
            !localHosts.has(request.get('Host')) ||
            (site && site !== 'none' && site !== 'same-origin')) {
            return response.sendStatus(403);
        }
        response.set({
            'Cache-Control': 'no-store',
            'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
            'Cross-Origin-Resource-Policy': 'same-origin',
        });
        next();
    });

    router.get('/snapshot', (_request, response) => {
        const users = Object.values(store.users);
        const onboarding = Object.entries(store.onboarding);
        const files = Object.values(store.files);
        response.json({
            ready: isReady(),
            counts: {
                Users: users.length,
                Onboarding: onboarding.length,
                Uploads: files.length,
                'Session records': Object.keys(store.sessions).length,
            },
            tables: {
                Users: users.slice(-100).reverse().map(({ id, companyId, verified, onboarded, updatedAt }) =>
                    [id, companyId, verified, onboarded, updatedAt]),
                Onboarding: onboarding.slice(-100).reverse().map(([userId, state]) =>
                    [userId, state.company?.id, state.company?.employee_count, state.socialLinks?.length ?? 0]),
                Uploads: files.slice(-100).reverse().map(({ id, mime, createdAt }) => [id, mime, createdAt]),
                Payroll: draftRuns.map(({ id, period, status }) => [id, period, status]),
                Requests: recentRequests.map(({ timestamp, method, route, status, durationMs, requestId }) =>
                    [timestamp, method, route, status, durationMs, requestId]),
            },
        });
    });
    router.use(express.static(directory, { redirect: false }));
    return router;
}
