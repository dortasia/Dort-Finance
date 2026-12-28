import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from 'app/core/auth/auth.service';
import { serverLocations } from 'app/core/auth/serverLocations';
import { AuthResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const NOT_CONFIGURED = 'Google sign-in is not configured yet. Please use your email and password.';

interface GoogleTokenResponse {
    access_token?: string;
    error?: string;
}

interface GoogleTokenClient {
    requestAccessToken(): void;
}

interface GoogleOAuth2 {
    initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (response: GoogleTokenResponse) => void;
        error_callback?: (error: { type?: string }) => void;
    }): GoogleTokenClient;
}

declare global {
    interface Window {
        google?: { accounts?: { oauth2?: GoogleOAuth2 } };
    }
}

/**
 * "Continue with Google".
 *
 * old_hrms used Supabase's hosted Google OAuth (signInWithOAuth). Here Google Identity Services opens the
 * Google account popup, the access token it returns is sent to POST /api/v1/auth/authentication/oauth/google
 * and jwtauth-service checks it with Google, finds or creates the account and opens a normal session.
 * The Google client id is a server setting (hrms.auth.google-client-id) fetched from the API, so it lives in one place.
 *
 * The popup must be opened straight from the click, so the script and the client id are loaded beforehand
 * ({@link prepare}, called when the sign-in / sign-up page opens).
 */
@Injectable({ providedIn: 'root' })
export class SocialAuthService {
    private readonly _http = inject(HttpClient);
    private readonly _auth = inject(AuthService);
    private readonly _server = inject(serverLocations);

    private readonly _base = `${this._server.apiServerAddress}api/v1/auth/authentication/oauth/google`;

    private _tokenClient: GoogleTokenClient | null = null;
    private _pending: { next: (r: AuthResult) => void; error: (e: Error) => void } | null = null;
    private _preparing: Promise<void> | null = null;
    private _unavailable: string | null = null;

    /** Loads Google's script and the client id so a later click can open the popup immediately. */
    prepare(): Promise<void> {
        if (this._tokenClient || this._unavailable) {
            return Promise.resolve();
        }
        this._preparing ??= this._load().finally(() => (this._preparing = null));
        return this._preparing;
    }

    /** Opens the Google popup; emits the signed-in result (tokens are already stored) and completes. */
    signInWithGoogle(): Observable<AuthResult> {
        return new Observable<AuthResult>((subscriber) => {
            if (this._unavailable) {
                subscriber.error(new Error(this._unavailable));
                return;
            }
            if (!this._tokenClient) {
                // Not ready yet: finish loading, the user presses the button again (a popup opened after an
                // asynchronous wait would be blocked by the browser).
                void this.prepare().then(() =>
                    subscriber.error(
                        new Error(
                            this._unavailable ??
                                (this._tokenClient
                                    ? 'Google sign-in is ready. Please press the button again.'
                                    : 'Could not reach Google sign-in. Check your connection and try again.')
                        )
                    )
                );
                return;
            }
            this._pending = {
                next: (r) => {
                    subscriber.next(r);
                    subscriber.complete();
                },
                error: (e) => subscriber.error(e),
            };
            try {
                this._tokenClient.requestAccessToken();
            } catch {
                this._pending = null;
                subscriber.error(new Error('Could not open the Google sign-in window. Please allow pop-ups and try again.'));
            }
            return () => (this._pending = null);
        });
    }

    // ---------------------------------------------------------------------------------------------
    private async _load(): Promise<void> {
        try {
            const config = await fetch(`${this._base}/config`).then((r) => r.json() as Promise<{ enabled?: boolean; clientId?: string }>);
            if (!config.enabled || !config.clientId) {
                this._unavailable = NOT_CONFIGURED;
                return;
            }
            await this._loadScript();
            const oauth2 = window.google?.accounts?.oauth2;
            if (!oauth2) {
                throw new Error('Google script did not load');
            }
            this._tokenClient = oauth2.initTokenClient({
                client_id: config.clientId,
                scope: 'openid email profile',
                callback: (response) => this._onToken(response),
                error_callback: (error) => {
                    const closed = error?.type === 'popup_closed' || error?.type === 'popup_failed_to_open';
                    this._fail(
                        closed
                            ? 'The Google sign-in window was closed before finishing. Please try again.'
                            : 'Could not initiate Google sign in. Please try again.'
                    );
                },
            });
        } catch {
            // Offline / blocked script / API down: allow another attempt on the next click.
            this._unavailable = null;
            this._tokenClient = null;
        }
    }

    private _loadScript(): Promise<void> {
        if (window.google?.accounts?.oauth2) {
            return Promise.resolve();
        }
        return new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = GIS_SRC;
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Google script blocked'));
            document.head.appendChild(script);
        });
    }

    private _onToken(response: GoogleTokenResponse): void {
        if (!response.access_token) {
            this._fail('Could not initiate Google sign in. Please try again.');
            return;
        }
        this._http.post<AuthResult>(this._base, { accessToken: response.access_token }).subscribe({
            next: (res) => {
                if (!res.success) {
                    this._fail(res.message ?? 'Google sign-in failed. Please try again.');
                    return;
                }
                this._auth.acceptSignIn(res);
                const pending = this._pending;
                this._pending = null;
                pending?.next(res);
            },
            error: (err) => this._fail(err?.error?.message ?? 'Google sign-in failed. Please try again.'),
        });
    }

    private _fail(message: string): void {
        const pending = this._pending;
        this._pending = null;
        pending?.error(new Error(message));
    }
}
