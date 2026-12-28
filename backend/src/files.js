import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { requireAuth } from './auth.js';
import { UPLOADS_DIR, saveStore, store } from './store.js';

function extractBoundary(contentType) {
    const match = String(contentType ?? '').match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    return match ? (match[1] ?? match[2]) : null;
}

function parseUploadedFile(body, boundary) {
    if (!Buffer.isBuffer(body) || !boundary) return null;
    const sep = Buffer.from(`--${boundary}`);
    let pos = body.indexOf(sep);
    while (pos !== -1) {
        const start = pos + sep.length;
        if (body.subarray(start, start + 2).equals(Buffer.from('--'))) break;
        const next = body.indexOf(sep, start);
        if (next === -1) break;

        const part = body.subarray(start + 2, next - 2);
        const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
        if (headerEnd !== -1) {
            const headers = part.subarray(0, headerEnd).toString('utf8');
            if (/name="file"/i.test(headers)) {
                return part.subarray(headerEnd + 4);
            }
        }
        pos = next;
    }
    return null;
}

const imageTypes = {
    png: 'image/png',
    jpg: 'image/jpeg',
    webp: 'image/webp',
};

function imageExtension(buffer) {
    if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
    if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return null;
}

export function createFilesRouter() {
    const router = express.Router();

    router.post(
        '/upload',
        requireAuth,
        express.raw({ type: 'multipart/form-data', limit: '10mb' }),
        async (req, res) => {
            const boundary = extractBoundary(req.headers['content-type']);
            const buffer = parseUploadedFile(req.body, boundary);
            if (!buffer?.length) {
                return res.status(400).json({ success: false, message: 'No file uploaded.' });
            }
            const extension = imageExtension(buffer);
            if (!extension) {
                return res.status(415).json({ success: false, message: 'Upload a PNG, JPEG, or WebP image.' });
            }
            const id = crypto.randomUUID();
            const filename = `${id}.${extension}`;
            fs.mkdirSync(UPLOADS_DIR, { recursive: true });
            const filePath = path.join(UPLOADS_DIR, filename);
            fs.writeFileSync(filePath, buffer, { flag: 'wx', mode: 0o600 });
            store.files[id] = { id, filename, mime: imageTypes[extension], createdAt: new Date().toISOString() };
            try {
                await saveStore();
            } catch (error) {
                delete store.files[id];
                try {
                    fs.rmSync(filePath, { force: true });
                } catch {
                    // Preserve the original failure.
                }
                throw error;
            }
            return res.json({ success: true, url: `/api/v1/hrms/files/public/${id}` });
        },
    );

    router.get('/public/:id', (req, res) => {
        const entry = store.files[req.params.id];
        const extension = typeof entry?.filename === 'string' &&
            /^[a-f0-9-]{36}\.(png|jpg|webp)$/.exec(entry.filename)?.[1];
        if (!extension) {
            return res.status(404).end();
        }
        const filePath = path.join(UPLOADS_DIR, entry.filename);
        if (!fs.existsSync(filePath)) {
            return res.status(404).end();
        }
        res.setHeader('Content-Type', imageTypes[extension]);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.sendFile(filePath);
    });

    return router;
}
