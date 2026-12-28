import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { serverLocations } from 'app/core/auth/serverLocations';
import { ApiResult, AuthResult } from 'app/core/user/user.types';
import { Observable, from, throwError } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { ReauthResult, SecuritySettingsService } from './security-settings.service';

/** One registered passkey (old: PasskeyFactor). */
export interface PasskeyFactor {
    id: string;
    credentialId: string;
    name: string;
    /** when it was added: ISO-8601 (UTC), shown in the user's own time zone; null = just now */
    addedAt: string | null;
    deviceType: string;
    status: 'verified' | 'unverified';
    signCount: number;
    transports: string[];
    /** when it last signed in (ISO-8601, UTC); null while it was never used */
    lastUsedAt?: string | null;
}

/** A passkey security event (old: security_logs row) */
export interface PasskeyLog {
    id: string;
    created_at: string;
    event_type: string;
    description: string;
}

interface OptionsResult extends ApiResult {
    challengeId?: string;
    options?: any;
}

export interface PasskeysResult extends ApiResult {
    passkeys: PasskeyFactor[];
}

/**
 * Passkey (WebAuthn) sign-in and management against jwtauth-service (old_hrms: settings/security/2fa/passkey/actions.ts).
 * The browser part is @simplewebauthn/browser, exactly as in old_hrms; the server checks the signature.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyService {
    private readonly _http = inject(HttpClient);
    private readonly _auth = inject(AuthService);
    private readonly _security = inject(SecuritySettingsService);
    private readonly _server = inject(serverLocations);

    private readonly _base = `${this._server.apiServerAddress}api/v1/auth`;

    /**
     * "Login with Passkeys": options -> the browser asks for the passkey -> the server verifies and opens a session.
     * Errors carry the browser's own `name` (NotAllowedError = the user cancelled) so the page can word them.
     */
    authenticate(email?: string): Observable<AuthResult> {
        return this._http.post<OptionsResult>(`${this._base}/authentication/passkey/options`, { email }).pipe(
            switchMap((opts) => {
                if (!opts.success || !opts.options) {
                    return throwError(() => new Error(opts.message || 'Failed to generate authentication options.'));
                }
                return from(startAuthentication({ optionsJSON: opts.options })).pipe(
                    switchMap((response) =>
                        this._http.post<AuthResult>(`${this._base}/authentication/passkey/verify`, {
                            challengeId: opts.challengeId,
                            response,
                            email,
                        }),
                    ),
                );
            }),
            map((res) => {
                if (!res.success) {
                    throw new Error(res.message || 'Passkey authentication failed.');
                }
                this._auth.acceptSignIn(res);
                return res;
            }),
        );
    }

    /**
     * confirm-password page "Use Passkey Instead": the browser asks for the passkey and the server checks that it is the
     * signed-in user's own. No new session is opened (old_hrms signed in again; here the session already exists).
     */
    confirm(email?: string): Observable<ReauthResult> {
        return this._http.post<OptionsResult>(`${this._base}/authentication/passkey/options`, { email }).pipe(
            switchMap((opts) => {
                if (!opts.success || !opts.options) {
                    return throwError(() => new Error(opts.message || 'Failed to initialize passkey authentication.'));
                }
                return from(startAuthentication({ optionsJSON: opts.options })).pipe(
                    switchMap((response) => this._security.reauthPasskey(opts.challengeId ?? '', response)),
                );
            }),
            map((res) => {
                if (!res.success) {
                    throw new Error(res.message || 'Passkey verification failed.');
                }
                return res;
            }),
        );
    }

    /** Creates a passkey on this device and stores it (needs a signed-in user whose second factor is cleared). */
    register(name: string, deviceType?: string): Observable<PasskeyFactor[]> {
        return this._http.post<OptionsResult>(`${this._base}/resource/passkeys/registration/options`, { name }).pipe(
            switchMap((opts) => {
                if (!opts.success || !opts.options) {
                    return throwError(() => new Error(opts.message || 'Failed to generate registration options.'));
                }
                return from(startRegistration({ optionsJSON: opts.options })).pipe(
                    switchMap((response) =>
                        this._http.post<PasskeysResult>(`${this._base}/resource/passkeys/registration/verify`, {
                            challengeId: opts.challengeId,
                            response,
                            name,
                            deviceType,
                        }),
                    ),
                );
            }),
            map((res) => {
                if (!res.success) {
                    throw new Error(res.message || 'Failed to save passkey.');
                }
                return res.passkeys;
            }),
        );
    }

    /** fetchUserPasskeysAction */
    list(): Observable<PasskeysResult> {
        return this._http.get<PasskeysResult>(`${this._base}/resource/passkeys`);
    }

    /** The passkey security events of the signed-in user. */
    logs(): Observable<ApiResult & { logs: PasskeyLog[] }> {
        return this._http.get<ApiResult & { logs: PasskeyLog[] }>(`${this._base}/resource/passkeys/logs`);
    }

    /** renameUserPasskeyAction */
    rename(id: string, name: string): Observable<PasskeysResult> {
        return this._http.put<PasskeysResult>(`${this._base}/resource/passkeys/${encodeURIComponent(id)}`, { name });
    }

    /** deleteUserPasskeyAction */
    remove(id: string): Observable<PasskeysResult> {
        return this._http.delete<PasskeysResult>(`${this._base}/resource/passkeys/${encodeURIComponent(id)}`);
    }
}
