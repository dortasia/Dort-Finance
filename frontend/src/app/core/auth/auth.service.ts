import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { UserService } from 'app/core/user/user.service';
import {
    ApiResult,
    AuthResult,
    MfaMethods,
    User,
} from 'app/core/user/user.types';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { serverLocations } from './serverLocations';

export type OtpPurpose = 'signup' | 'login';

const ACCESS_COOKIE = 'dort_finanace_access_token';
const REFRESH_COOKIE = 'dort_finanace_refresh_token';

/**
 * Authentication against jwtauth-service (replaces the Supabase browser/server clients).
 * Tokens live in session cookies: they end when the browser is closed (see the accessors below).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly _http = inject(HttpClient);
    private readonly _userService = inject(UserService);
    private readonly _server = inject(serverLocations);

    private readonly _base = `${this._server.apiServerAddress}api/v1/auth`;

    readonly signupUrl = `${this._base}/authentication/signup`;
    readonly loginUrl = `${this._base}/authentication/login`;
    readonly employeeLoginUrl = `${this._base}/authentication/employee-login`;
    readonly loginCompaniesUrl = `${this._base}/authentication/login/companies`;
    readonly otpSendUrl = `${this._base}/authentication/otp/send`;
    readonly otpVerifyUrl = `${this._base}/authentication/otp/verify`;
    readonly refreshTokenUrl = `${this._base}/authentication/refresh-token`;
    readonly mfaMethodsUrl = `${this._base}/authentication/mfa-methods`;
    readonly meUrl = `${this._base}/resource/getLoggedInUserDetail`;
    readonly logoutUrl = `${this._base}/resource/logout`;
    readonly totpVerifyUrl = `${this._base}/resource/mfa/totp/verify`;

    private _lastCheck = 0;
    private _lastCheckResult: AuthResult | null = null;

    // ---------------------------------------------------------------------------------------------
    // Token accessors
    // ---------------------------------------------------------------------------------------------
    // The tokens are kept in *session cookies* (no Expires / Max-Age): they are shared by all tabs of the
    // browser but are deleted when the browser is closed, so the next start always shows the Sign-In page.
    // (localStorage kept them for the whole refresh-token lifetime and opened the dashboard directly.)
    set accessToken(token: string) {
        this._setCookie(ACCESS_COOKIE, token);
    }
    get accessToken(): string {
        return this._getCookie(ACCESS_COOKIE);
    }

    set refreshToken(token: string) {
        this._setCookie(REFRESH_COOKIE, token);
    }
    get refreshToken(): string {
        return this._getCookie(REFRESH_COOKIE);
    }

    constructor() {
        // Sessions written by the previous version lived in localStorage; drop them once.
        try {
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
        } catch {
            /* storage not available */
        }
    }

    private _setCookie(name: string, value: string): void {
        const secure = location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Strict${secure}`;
    }

    private _getCookie(name: string): string {
        const prefix = `${name}=`;
        for (const part of document.cookie.split('; ')) {
            if (part.startsWith(prefix)) {
                return decodeURIComponent(part.substring(prefix.length));
            }
        }
        return '';
    }

    private _deleteCookie(name: string): void {
        document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Strict`;
    }

    // ---------------------------------------------------------------------------------------------
    // Public API
    // ---------------------------------------------------------------------------------------------

    /** Create an (unconfirmed) account and e-mail the 6 digit confirmation code. */
    signup(fullName: string, email: string, password: string): Observable<AuthResult> {
        return this._http.post<AuthResult>(this.signupUrl, { fullName, email, password });
    }

    /** E-mail + password sign-in. Stores the tokens on success. */
    login(email: string, password: string): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(this.loginUrl, { email, password })
            .pipe(tap((res) => this._acceptTokens(res)));
    }

    /** The companies of the Employee Login dropdown (public). */
    loginCompanies(): Observable<{ id: string; name: string }[]> {
        return this._http.get<{ companies?: { id: string; name: string }[] }>(this.loginCompaniesUrl).pipe(
            map((res) => res.companies ?? []),
            catchError(() => of([])),
        );
    }

    /** Employee Login: the company chosen in the dropdown + the e-mail and password of the employee's account. */
    employeeLogin(companyId: string, email: string, password: string): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(this.employeeLoginUrl, { companyId, email, password })
            .pipe(tap((res) => this._acceptTokens(res)));
    }

    sendOtp(email: string, purpose: OtpPurpose): Observable<AuthResult> {
        return this._http.post<AuthResult>(this.otpSendUrl, { email, purpose });
    }

    /** Verify a signup / sign-in code. Stores the tokens on success. */
    verifyOtp(email: string, otp: string, purpose: OtpPurpose): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(this.otpVerifyUrl, { email, otp, purpose })
            .pipe(tap((res) => this._acceptTokens(res)));
    }

    /** Complete the second-factor challenge with an authenticator code. */
    verifyTotp(code: string): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(this.totpVerifyUrl, { code })
            .pipe(tap((res) => this._acceptTokens(res, false)));
    }

    /** Stores the tokens of a sign-in that was completed elsewhere (a passkey assertion). */
    acceptSignIn(res: AuthResult): void {
        this._acceptTokens(res);
    }

    /** Complete the second-factor challenge with an authenticator recovery key (XXXX-XXXX); the key is used up. */
    verifyRecoveryKey(recoveryKey: string): Observable<AuthResult> {
        return this._http
            .post<AuthResult>(`${this._base}/resource/mfa/recovery-key/verify`, { recoveryKey })
            .pipe(tap((res) => this._acceptTokens(res, false)));
    }

    /** The user's primary second factor (old: fetchPrimary2faMethodAction). Falls back to the authenticator app. */
    primaryMethod(): Observable<'totp' | 'mobile'> {
        return this._http.get<{ success: boolean; primaryMethod?: string }>(`${this._base}/resource/mfa/primary-method`).pipe(
            map((r) => (r.primaryMethod === 'mobile' ? 'mobile' : 'totp')),
            catchError(() => of('totp' as const)),
        );
    }

    /** savePrimary2faMethodAction */
    savePrimaryMethod(method: 'totp' | 'mobile'): Observable<{ success: boolean; message?: string }> {
        return this._http.put<{ success: boolean; message?: string }>(`${this._base}/resource/mfa/primary-method`, { method });
    }

    /** The signed-in user's own security log lines (old: security_logs rows), newest first. */
    securityLogs(eventType?: string, limit = 50): Observable<{ success: boolean; logs: { id: string; created_at: string; event_type: string; description: string }[] }> {
        const q = (eventType ? `eventType=${encodeURIComponent(eventType)}&` : '') + `limit=${limit}`;
        return this._http.get<{ success: boolean; logs: { id: string; created_at: string; event_type: string; description: string }[] }>(`${this._base}/resource/security-logs?${q}`).pipe(
            catchError(() => of({ success: false, logs: [] })),
        );
    }

    /** Which second factors / recovery e-mail an account has. Never throws. */
    mfaMethods(email?: string): Observable<MfaMethods> {
        const fallback: MfaMethods = {
            success: false,
            hasPasskeys: false,
            hasTotp: true,
            hasRecoveryCodes: true,
            hasMobile: false,
        };
        return this._http
            .get<MfaMethods>(this.mfaMethodsUrl, { params: email ? { email } : {} })
            .pipe(catchError(() => of(fallback)));
    }

    /** Exchange the refresh token for a new token pair (used by the interceptor). */
    refreshTokenFunc(): Observable<{ accessToken: string; refreshToken: string }> {
        return this._http
            .post<AuthResult>(this.refreshTokenUrl, { refreshToken: this.refreshToken })
            .pipe(
                map((res) => {
                    if (!res.success || !res.accessToken || !res.refreshToken) {
                        throw new Error(res.message ?? 'Token refresh failed');
                    }
                    this.accessToken = res.accessToken;
                    this.refreshToken = res.refreshToken;
                    return { accessToken: res.accessToken, refreshToken: res.refreshToken };
                })
            );
    }

    /**
     * Current user from the backend (equivalent of supabase.auth.getUser() + profile lookup).
     * Results are cached for a few seconds so a burst of guarded navigations costs one request.
     */
    me(force = false): Observable<AuthResult> {
        const now = Date.now();
        if (!force && this._lastCheckResult && now - this._lastCheck < 5000) {
            return of(this._lastCheckResult);
        }
        if (!this.accessToken) {
            return of({ success: false, message: 'Not signed in' });
        }
        return this._http.get<AuthResult>(this.meUrl).pipe(
            tap((res) => {
                this._lastCheck = Date.now();
                this._lastCheckResult = res;
                if (res.success && res.user) {
                    this._userService.user = res.user;
                }
            })
        );
    }

    /** True when there is a valid session. Never throws. */
    check(): Observable<boolean> {
        if (!this.accessToken) {
            return of(false);
        }
        return this.me().pipe(
            map((res) => !!res.success),
            catchError(() => of(false))
        );
    }

    /** Sign out locally and revoke the device session on the server. */
    signOut(): Observable<boolean> {
        const done = () => this.clearSession();
        if (!this.accessToken) {
            done();
            return of(true);
        }
        return this._http.post<ApiResult>(this.logoutUrl, {}).pipe(
            catchError(() => of({ success: false } as ApiResult)),
            map(() => {
                done();
                return true;
            })
        );
    }

    /** Drop every trace of the session (tokens, cached user). */
    clearSession(): void {
        this._deleteCookie(ACCESS_COOKIE);
        this._deleteCookie(REFRESH_COOKIE);
        sessionStorage.clear();
        this._lastCheck = 0;
        this._lastCheckResult = null;
        this._userService.user = null;
    }

    /** Re-fetch the user right after something that changes it (e.g. onboarding completed). */
    refreshUser(): Observable<User | null> {
        return this.me(true).pipe(map((res) => res.user ?? null));
    }

    // ---------------------------------------------------------------------------------------------
    private _acceptTokens(res: AuthResult, replaceRefresh = true): void {
        if (res.success && res.accessToken) {
            this.accessToken = res.accessToken;
            if (replaceRefresh && res.refreshToken) {
                this.refreshToken = res.refreshToken;
            }
            this._lastCheck = 0;
            this._lastCheckResult = null;
            if (res.user) {
                this._userService.user = res.user;
            }
        }
    }
}

/** Helper for pages: turn a failed/errored call into a message. */
export function errorMessage(err: unknown, fallback = 'An unexpected error occurred. Please try again.'): string {
    const anyErr = err as { error?: { message?: string }; message?: string };
    return anyErr?.error?.message || anyErr?.message || fallback;
}
