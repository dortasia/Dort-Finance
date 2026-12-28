/** Same pattern old_hrms used on every e-mail field. */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
    return EMAIL_REGEX.test(value.trim());
}

/** k********d@gmail.com (old_hrms src/lib/recoveryCodes.ts maskEmail). */
export function maskEmail(val?: string | null): string {
    if (!val || typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed.includes('@')) return trimmed;
    const [local, domain] = trimmed.split('@');
    if (local.length <= 2) {
        return `${local[0]}*@${domain}`;
    }
    const maskLen = Math.max(local.length - 2, 6);
    return `${local[0]}${'*'.repeat(maskLen)}${local[local.length - 1]}@${domain}`;
}

/** Only allow `next` values that stay inside the app (open-redirect guard). */
export function safeNext(next: string | null | undefined, fallback = '/dashboard'): string {
    if (!next || !next.startsWith('/') || next.startsWith('//')) {
        return fallback;
    }
    return next;
}
