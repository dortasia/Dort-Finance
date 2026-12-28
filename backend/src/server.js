import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import { config } from './config.js';
import { createAuthRouter, requireAuth } from './auth.js';
import { draftRuns } from './drafts.js';
import { createFilesRouter } from './files.js';
import { createOnboardingRouter } from './onboarding.js';
import { checkStoreReady, closeStore, isStoreReady, serializeStoreRequests } from './store.js';
import { createLocalDashboard } from './local-dashboard.js';

const app = express();
let stopping = false;
const recentRequests = [];
const isReady = () => !stopping && isStoreReady();

function log(event, fields = {}) {
    console.log(JSON.stringify({ timestamp: new Date().toISOString(), event, ...fields }));
}

app.disable('x-powered-by');
app.use((request, response, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.on('finish', () => {
        const entry = {
            requestId,
            method: request.method,
            route: typeof request.route?.path === 'string' ? request.baseUrl + request.route.path : undefined,
            status: response.statusCode,
            durationMs: Math.round(performance.now() - start),
        };
        if (request.originalUrl.startsWith('/api/')) {
            recentRequests.unshift({ timestamp: new Date().toISOString(), ...entry });
            if (recentRequests.length > 100) recentRequests.pop();
        }
        log('http.request', entry);
    });
    next();
});

app.get('/api/health', (_request, response) => response.json({ status: 'up', service: 'dort-finanace' }));
app.get('/api/ready', async (_request, response) => {
    const ready = !stopping && await checkStoreReady();
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
});
app.get('/_local/snapshot', serializeStoreRequests);
app.use('/_local', createLocalDashboard({ recentRequests, isReady }));

app.use(express.json({ limit: '256kb' }));
app.use('/api', serializeStoreRequests);
app.use('/api', (_request, response, next) => {
    if (stopping || !isStoreReady()) {
        return response.status(503).json({ success: false, message: 'Service unavailable.' });
    }
    next();
});
app.use('/api/v1/auth', createAuthRouter());
app.use('/api/v1/hrms/onboarding', createOnboardingRouter());
app.use('/api/v1/hrms/files', createFilesRouter());
app.get('/api/payroll-runs', requireAuth, (_request, response) => response.json({ runs: draftRuns }));

app.use((_request, response) => {
    response.status(404).json({ success: false, message: 'Route not found.' });
});

app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    const requestId = response.getHeader('X-Request-Id');
    const requestedStatus = Number(error.status);
    const status = !isStoreReady() ? 503 :
        Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus < 500 ? requestedStatus : 500;
    if (status >= 500) {
        log('http.error', { requestId, status, errorType: error.name, systemCode: error.cause?.code ?? error.code });
    }
    const messages = {
        400: 'Invalid request body.',
        413: 'Request body is too large.',
        415: 'Unsupported request format.',
        500: 'Internal server error.',
        503: 'Service unavailable.',
    };
    response.status(status).json({ success: false, message: messages[status] ?? 'Request failed.', requestId });
});

const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, app);
server.on('error', (error) => {
    log('server.error', { code: error.code, host: config.host, port: config.port });
    process.exitCode = 1;
    void closeStore().catch(() => {});
});
server.listen(config.port, config.host, () => log('server.started', { host: config.host, port: config.port }));

function stop(signal) {
    if (stopping) return;
    stopping = true;
    log('server.stopping', { signal });
    const deadline = setTimeout(() => {
        log('server.shutdown_timeout');
        server.closeAllConnections();
        process.exitCode = 1;
    }, 10_000);
    deadline.unref();
    server.close(async (error) => {
        try {
            await closeStore();
        } catch (databaseError) {
            error ??= databaseError;
        } finally {
            clearTimeout(deadline);
            if (error) process.exitCode = 1;
            log('server.stopped', { errorCode: error?.code });
        }
    });
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
