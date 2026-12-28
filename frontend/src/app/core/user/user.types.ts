/** Signed-in user as returned by jwtauth-service (UserBean). */
export interface User {
    id: string;
    email: string;
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    designation?: string | null;
    avatarUrl?: string | null;
    /** profiles.is_onboarded - drives the /setup-account <-> /dashboard redirects. */
    onboarded: boolean;
    /** True when an authenticator (TOTP) factor is enrolled. */
    mfaEnrolled: boolean;
    /** account row last changed (moves with a password change) */
    updatedAt?: string | null;
    /** profiles.mobile */
    mobile?: string | null;
    /** the backup number (auth.users user metadata) */
    backupMobile?: string | null;
    /** the primary number was confirmed with an SMS code */
    mobileVerified?: boolean;
}

/** Standard envelope every backend call answers with (BasicResultBean). */
export interface ApiResult {
    success: boolean;
    message?: string | null;
    error?: string | null;
    code?: string | null;
    errors?: string[];
}

/** AuthResultBean */
export interface AuthResult extends ApiResult {
    accessToken?: string;
    refreshToken?: string;
    expiresIn?: number;
    sessionId?: string;
    mfaRequired?: boolean;
    user?: User;
    email?: string;
    cooldownSeconds?: number;
    attemptsRemaining?: number | null;
}

/** MfaMethodsBean (old_hrms EnabledMfaMethods). */
export interface MfaMethods extends ApiResult {
    hasPasskeys: boolean;
    hasTotp: boolean;
    hasRecoveryCodes: boolean;
    hasMobile: boolean;
    primaryEmail?: string;
    backupEmail?: string;
    hasBackupEmail?: boolean;
    resolvedFromBackup?: boolean;
    displayName?: string;
    avatarUrl?: string;
    companyName?: string;
}
