import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';
import { serverLocations } from './serverLocations';

/** profiles.backup_email* of the signed-in user (old: the Settings context `profile`). */
export interface BackupEmailState extends ApiResult {
    workEmail?: string | null;
    /** the verified backup e-mail */
    backupEmail?: string | null;
    verifiedAt?: string | null;
    /** an address that waits for its code */
    pendingEmail?: string | null;
    codeActive?: boolean;
    cooldownSeconds?: number;
}

export interface BackupEmailResult extends ApiResult {
    email?: string;
    verifiedEmail?: string;
    cooldownSeconds?: number;
    attemptsRemaining?: number | null;
}

export interface PhoneState extends ApiResult {
    mobile?: string | null;
    backupMobile?: string | null;
    /** the primary number was confirmed with an SMS code */
    mobileVerified?: boolean;
}

export interface PhoneResult extends ApiResult {
    phone?: string;
    cooldownSeconds?: number;
    attemptsRemaining?: number | null;
}

/** confirm-password step result */
export interface ReauthResult extends ApiResult {
    mfaRequired?: boolean;
    confirmed?: boolean;
    attemptsRemaining?: number | null;
}

/**
 * Sign-in & Security calls of the signed-in user (old_hrms settings/account/security/email|phone actions and the
 * confirm-password page) against jwtauth-service `/resource/security/**`.
 */
@Injectable({ providedIn: 'root' })
export class SecuritySettingsService {
    private readonly _http = inject(HttpClient);
    private readonly _base = `${inject(serverLocations).apiServerAddress}api/v1/auth/resource/security`;

    // --- backup e-mail ----------------------------------------------------------------------------------
    emailState(): Observable<BackupEmailState> {
        return this._http.get<BackupEmailState>(`${this._base}/email`);
    }

    /** sendBackupEmailVerification: without a password it needs a finished confirm-password check */
    sendBackupEmail(backupEmail: string, password?: string): Observable<BackupEmailResult> {
        return this._http.post<BackupEmailResult>(`${this._base}/email/send`, { backupEmail, password });
    }

    resendBackupEmail(): Observable<BackupEmailResult> {
        return this._http.post<BackupEmailResult>(`${this._base}/email/resend`, {});
    }

    verifyBackupEmail(otp: string): Observable<BackupEmailResult> {
        return this._http.post<BackupEmailResult>(`${this._base}/email/verify`, { otp });
    }

    removeBackupEmail(): Observable<BackupEmailResult> {
        return this._http.delete<BackupEmailResult>(`${this._base}/email`);
    }

    // --- phone numbers ----------------------------------------------------------------------------------
    phoneState(): Observable<PhoneState> {
        return this._http.get<PhoneState>(`${this._base}/phone`);
    }

    sendPhoneCode(type: 'primary' | 'backup', countryCode: string, number: string, method: 'sms' | 'whatsapp' | 'xentra' = 'sms'): Observable<PhoneResult> {
        return this._http.post<PhoneResult>(`${this._base}/phone/send`, { type, countryCode, number, method });
    }

    verifyPhoneCode(type: 'primary' | 'backup', code: string): Observable<PhoneResult> {
        return this._http.post<PhoneResult>(`${this._base}/phone/verify`, { type, code });
    }

    removeBackupPhone(): Observable<PhoneResult> {
        return this._http.delete<PhoneResult>(`${this._base}/phone/backup`);
    }

    // --- confirm-password -------------------------------------------------------------------------------
    reauthPassword(password: string): Observable<ReauthResult> {
        return this._http.post<ReauthResult>(`${this._base}/reauth/password`, { password });
    }

    reauthMfa(input: { code?: string; recoveryKey?: string }): Observable<ReauthResult> {
        return this._http.post<ReauthResult>(`${this._base}/reauth/mfa`, input);
    }

    reauthPasskey(challengeId: string, response: unknown): Observable<ReauthResult> {
        return this._http.post<ReauthResult>(`${this._base}/reauth/passkey`, { challengeId, response });
    }
}
