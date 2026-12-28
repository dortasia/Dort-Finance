import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { serverLocations } from 'app/core/auth/serverLocations';
import { ApiResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';

/** One registered authenticator app (old: AuthenticatorFactor). */
export interface TotpFactor {
    id: string;
    name: string;
    /** when it was added: ISO-8601 (UTC), shown in the user's own time zone; null = just now */
    addedAt: string | null;
    factorType: string;
    status: 'verified' | 'unverified';
}

export interface TotpFactorsResult extends ApiResult {
    factors: TotpFactor[];
    maxAllowed: number;
    /** only present once: after the first authenticator was confirmed or after "Regenerate Backup Codes" */
    recoveryCodes?: string[] | null;
}

export interface TotpEnrollResult extends ApiResult {
    factorId?: string;
    /** the setup key to type in by hand (base32) */
    secret?: string;
    /** the QR code as a data URI (PNG) */
    qrCode?: string;
}

/**
 * Authenticator app (TOTP) pages of Settings -> Two-factor authentication against jwtauth-service
 * (old_hrms: settings/security/2fa/totp/page.tsx, add/page.tsx and actions.ts; supabase.auth.mfa.* is replaced by these endpoints).
 */
@Injectable({ providedIn: 'root' })
export class TotpService {
    private readonly _http = inject(HttpClient);
    private readonly _server = inject(serverLocations);

    private readonly _base = `${this._server.apiServerAddress}api/v1/auth/resource/totp`;

    /** loadAuthenticators */
    list(): Observable<TotpFactorsResult> {
        return this._http.get<TotpFactorsResult>(`${this._base}/factors`);
    }

    /** Add Authenticator step 1 (supabase.auth.mfa.enroll): a new secret and its QR code. */
    enroll(deviceType: 'Mac' | 'Mobile'): Observable<TotpEnrollResult> {
        return this._http.post<TotpEnrollResult>(`${this._base}/enroll`, { deviceType });
    }

    /** Add Authenticator step 2 (mfa.challenge + mfa.verify): confirms the factor with the 6-digit code from the app. */
    confirm(factorId: string, code: string): Observable<TotpFactorsResult> {
        return this._http.post<TotpFactorsResult>(`${this._base}/enroll/verify`, { factorId, code });
    }

    /** Edit Authenticator Name */
    rename(id: string, name: string): Observable<TotpFactorsResult> {
        return this._http.put<TotpFactorsResult>(`${this._base}/factors/${encodeURIComponent(id)}`, { name });
    }

    /** Remove Authenticator */
    remove(id: string): Observable<TotpFactorsResult> {
        return this._http.delete<TotpFactorsResult>(`${this._base}/factors/${encodeURIComponent(id)}`);
    }

    /** Regenerate Backup Codes: returns the 8 new codes once (the old ones stop working). */
    regenerateRecoveryCodes(): Observable<TotpFactorsResult> {
        return this._http.post<TotpFactorsResult>(`${this._base}/recovery-codes/regenerate`, {});
    }
}
