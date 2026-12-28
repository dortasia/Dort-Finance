import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiResult, AuthResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { serverLocations } from './serverLocations';

export interface BackupEmailOtpResult extends ApiResult {
    challengeId?: string;
    email?: string;
    maskedPrimaryEmail?: string;
}

export interface RecoveryResult extends ApiResult {
    recoveryToken?: string;
    mfaRequired?: boolean;
    attemptsRemaining?: number | null;
}

/**
 * Account recovery calls (forgot password, backup e-mail, authenticator recovery keys).
 *
 * TODO(recovery): backend lives in jwtauth-service `RecoveryController` (/api/v1/auth/recovery/**),
 * ported from old_hrms src/app/(auth)/recovery-actions.ts. Only the call used by the login/OTP pages
 * is declared here; the recovery pages add the rest.
 */
@Injectable({ providedIn: 'root' })
export class RecoveryService {
    private readonly _http = inject(HttpClient);
    private readonly _auth = inject(AuthService);
    private readonly _base = `${inject(serverLocations).apiServerAddress}api/v1/auth/recovery`;

    /** Send a 6 digit recovery code to the verified backup e-mail of the account. */
    sendBackupEmailOtp(backupEmail: string): Observable<BackupEmailOtpResult> {
        return this._http.post<BackupEmailOtpResult>(`${this._base}/backup-email/send-otp`, {
            backupEmail,
        });
    }

    /** verifyBackupEmailOtpForAuthAction: opens a session of the main account (its second factor still applies); stores the tokens */
    verifyBackupEmailOtp(backupEmail: string, otp: string, challengeId?: string): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(`${this._base}/backup-email/verify-otp`, { backupEmail, otp, challengeId })
            .pipe(tap((res) => this._auth.acceptSignIn(res)));
    }

    /** checkUserAndSendRecoveryOtpAction: checks the account and e-mails the 6 digit code */
    start(email: string, origin?: string): Observable<AuthResult> {
        return this._http.post<AuthResult>(`${this._base}/start`, { email, origin });
    }

    /** Checks the e-mailed code; on success the answer carries the recovery token and whether a second factor is needed */
    verifyOtp(email: string, otp: string): Observable<RecoveryResult> {
        return this._http.post<RecoveryResult>(`${this._base}/verify-otp`, { email, otp });
    }

    /** The authenticator code (6 digits) or an authenticator recovery key (XXXX-XXXX) */
    verifyMfa(recoveryToken: string, input: { code?: string; recoveryKey?: string }): Observable<RecoveryResult> {
        return this._http.post<RecoveryResult>(`${this._base}/verify-mfa`, { recoveryToken, ...input });
    }

    /** Sets the new password; only works with the token of a finished identity check */
    resetPassword(recoveryToken: string, newPassword: string, logoutOthers: boolean, keepSessionId?: string): Observable<RecoveryResult> {
        return this._http.post<RecoveryResult>(`${this._base}/reset-password`, { recoveryToken, newPassword, logoutOthers, keepSessionId });
    }
}
