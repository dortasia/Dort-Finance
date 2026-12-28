import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from 'app/core/auth/auth.service';
import { serverLocations } from 'app/core/auth/serverLocations';
import { ApiResult, AuthResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/** One linked phone (DeviceBean). */
export interface MobileDevice {
    id: string;
    name: string;
    /** "Android", "iPhone" or "Other" */
    platform: string;
    /** ISO-8601 (UTC) */
    linkedAt: string | null;
    lastActiveAt: string | null;
}

export interface MobileDevicesResult extends ApiResult {
    devices: MobileDevice[];
    maxAllowed: number;
}

export interface MobilePairingResult extends ApiResult {
    /** XXXX-XXXX, valid for expiresInSeconds */
    code?: string;
    /** what the QR code opens on the phone */
    link?: string;
    /** the QR code as a data URI (PNG) */
    qrCode?: string;
    expiresInSeconds?: number;
}

export interface MobileChallengeResult extends ApiResult {
    requestId?: string;
    expiresInSeconds?: number;
    deviceCount?: number;
}

export type MobileRequestStatus = 'pending' | 'approved' | 'denied' | 'expired';

export interface MobileStatusResult extends ApiResult {
    status?: MobileRequestStatus;
}

/** Status of the sign-in request; once approved it carries the tokens of the cleared session. */
export interface MobileLoginStatusResult extends AuthResult {
    status?: MobileRequestStatus;
}

// --- the phone -------------------------------------------------------------------------------------
export interface PairedPhone extends ApiResult {
    deviceId?: string;
    deviceToken?: string;
    deviceName?: string;
    accountEmail?: string;
}

export interface PhoneApproval {
    id: string;
    /** "login", "test" or "code" (a verification code to read off the phone) */
    kind: string;
    createdAt: string;
    expiresInSeconds: number;
    /** only for kind "code" */
    code?: string | null;
    browser?: string | null;
    os?: string | null;
    ipAddress?: string | null;
}

export interface PhoneState extends ApiResult {
    deviceName?: string;
    accountEmail?: string;
    requests: PhoneApproval[];
    /** set by approve / deny */
    decision?: 'approved' | 'denied' | null;
}

/**
 * Xentra People Mobile (new: old_hrms only had a demo page). A phone is linked with a one-time code (or the QR code that opens
 * /mobile/pair?code=...) and then shows sign-in requests with Approve / Deny. It is a web page, so it works the same on Android
 * and iPhone; there is no native app and no push service, the phone page asks the server every couple of seconds.
 */
@Injectable({ providedIn: 'root' })
export class MobileService {
    private readonly _http = inject(HttpClient);
    private readonly _auth = inject(AuthService);
    private readonly _server = inject(serverLocations);

    private readonly _settings = `${this._server.apiServerAddress}api/v1/auth/resource/mobile`;
    private readonly _challenge = `${this._server.apiServerAddress}api/v1/auth/resource/mfa/mobile`;
    private readonly _phone = `${this._server.apiServerAddress}api/v1/auth/authentication/mobile`;

    // ---- Settings (signed in, second factor cleared) -------------------------------------------------
    devices(): Observable<MobileDevicesResult> {
        return this._http.get<MobileDevicesResult>(`${this._settings}/devices`);
    }

    /** baseUrl = the address the phone can open this app at */
    createPairing(baseUrl: string): Observable<MobilePairingResult> {
        return this._http.post<MobilePairingResult>(`${this._settings}/pairing`, { baseUrl });
    }

    unlink(deviceId: string): Observable<MobileDevicesResult> {
        return this._http.delete<MobileDevicesResult>(`${this._settings}/devices/${encodeURIComponent(deviceId)}`);
    }

    /** "Send Test Prompt" */
    startTestPrompt(): Observable<MobileChallengeResult> {
        return this._http.post<MobileChallengeResult>(`${this._settings}/test-prompt`, {});
    }

    testPromptStatus(requestId: string): Observable<MobileStatusResult> {
        return this._http.get<MobileStatusResult>(`${this._settings}/test-prompt/${encodeURIComponent(requestId)}`);
    }

    // ---- Sign-in challenge (the not-yet-cleared session) ---------------------------------------------
    startChallenge(): Observable<MobileChallengeResult> {
        return this._http.post<MobileChallengeResult>(`${this._challenge}/challenge`, {});
    }

    /** When approved the cleared access token is stored (the refresh token of the session stays). */
    challengeStatus(requestId: string): Observable<MobileLoginStatusResult> {
        return this._http.get<MobileLoginStatusResult>(`${this._challenge}/status/${encodeURIComponent(requestId)}`).pipe(
            tap((res) => {
                if (res.status === 'approved' && res.success) {
                    this._auth.acceptSignIn(res);
                }
            }),
        );
    }

    // ---- The phone (public; proves itself with its device token) -------------------------------------
    pair(code: string, deviceName: string, platform: string): Observable<PairedPhone> {
        return this._http.post<PairedPhone>(`${this._phone}/pair`, { code, deviceName, platform });
    }

    phoneState(deviceToken: string): Observable<PhoneState> {
        return this._http.get<PhoneState>(`${this._phone}/requests`, { headers: this._device(deviceToken) });
    }

    approve(deviceToken: string, requestId: string): Observable<PhoneState> {
        return this._http.post<PhoneState>(`${this._phone}/requests/${encodeURIComponent(requestId)}/approve`, {}, { headers: this._device(deviceToken) });
    }

    deny(deviceToken: string, requestId: string): Observable<PhoneState> {
        return this._http.post<PhoneState>(`${this._phone}/requests/${encodeURIComponent(requestId)}/deny`, {}, { headers: this._device(deviceToken) });
    }

    phoneUnlink(deviceToken: string): Observable<ApiResult> {
        return this._http.post<ApiResult>(`${this._phone}/unlink`, {}, { headers: this._device(deviceToken) });
    }

    private _device(deviceToken: string): HttpHeaders {
        return new HttpHeaders({ 'X-Device-Token': deviceToken });
    }
}
