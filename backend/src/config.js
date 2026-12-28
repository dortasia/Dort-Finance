import { fileURLToPath } from 'node:url';
import path from 'node:path';

if (process.env.NODE_ENV === 'production') {
    throw new Error('The local API uses demo authentication and storage. See backend/OPERATIONS.md before deploying.');
}

const port = Number(process.env.PORT ?? 8012);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
}
if (!process.env.DATABASE_URL) {
    throw new Error('Set DATABASE_URL in backend/.env to connect to PostgreSQL.');
}

export const config = {
    host: '127.0.0.1',
    port,
    databaseUrl: process.env.DATABASE_URL,
    dataDir: path.resolve(process.env.DATA_DIR || fileURLToPath(new URL('../data/', import.meta.url))),
};
