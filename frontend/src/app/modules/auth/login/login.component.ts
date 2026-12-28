import { ChangeDetectorRef, Component, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, errorMessage } from 'app/core/auth/auth.service';
import { PasskeyService } from 'app/core/auth/passkey.service';
import { RecoveryService } from 'app/core/auth/recovery.service';
import { SocialAuthService } from 'app/core/auth/social-auth.service';
import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { InputComponent } from 'app/shared/ui/input/input.component';
import { isValidEmail, maskEmail, safeNext } from 'app/shared/utils/validators';

/** Port of old_hrms src/app/(auth)/login/page.tsx */
@Component({
    selector: 'app-login',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, InputComponent, IconComponent, LegalDialogsComponent],
    templateUrl: './login.component.html',
    styleUrls: ['../auth.styles.scss'],
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class LoginComponent implements OnInit { 
    private readonly _auth = inject(AuthService);
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);
    private readonly _passkey = inject(PasskeyService);
    private readonly _social = inject(SocialAuthService);
    private readonly _recovery = inject(RecoveryService);
    private readonly _cdr = inject(ChangeDetectorRef);

    // Initialise synchronously from the URL - prevents a flash of the wrong view on refresh
    private readonly _params = this._route.snapshot.queryParamMap;
    readonly authMethod: string | null = this._params.get('method');
    readonly initialEmail = this._params.get('email') ?? '';
    readonly isReauth = this._params.get('reauth') === 'true';
    private readonly _next = safeNext(this._params.get('next'));

    email = this.initialEmail;
    password = '';
    showPassword = false;
    rememberMe = false;
    error: string | null = null;
    emailError: string | null = null;
    loading = false;
    googleLoading = false;

    // Backup email state
    backupEmail = '';
    hasBackupEmail = false;
    useBackupEmail = false;
    isBackupEmailOnlyLogin = false;
    confirmEmail = '';

    // Google button magnetic state
    googlePos = { x: 0, y: 0 };
    googlePressed = false;

    @ViewChild('emailInput') emailInput?: InputComponent;
    @ViewChild('passwordInput') passwordInput?: InputComponent;
    @ViewChild('googleBtn') googleBtn?: { nativeElement: HTMLButtonElement };

    readonly maskEmail = maskEmail;

    // read-only popups of the footer links
    termsOpen = false;
    supportOpen = false;

    openTerms(event: Event): void {
        event.preventDefault();
        this.termsOpen = true;
    }

    openSupport(event: Event): void {
        event.preventDefault();
        this.supportOpen = true;
    }

    ngOnInit(): void {
        void this._social.prepare();
        if (this._params.get('error') === 'session_revoked') {
            this.error = 'Your session was signed out from another device. Please log in again.';
        }

        // Trigger passkey auth immediately when method=passkey
        if (this.authMethod === 'passkey') {
            this.handlePasskeyLogin();
        }

        // Resolve the real primary + backup email asynchronously
        if (this.initialEmail) {
            this._auth.mfaMethods(this.initialEmail).subscribe((methods) => {
                if (methods?.resolvedFromBackup) {
                    this.isBackupEmailOnlyLogin = true;
                    this.error =
                        'This email is configured as an account recovery email. To regain access, please use Account Recovery.';
                }
                this.email = methods?.primaryEmail ? methods.primaryEmail : this.initialEmail;
                if (methods?.backupEmail) {
                    this.backupEmail = methods.backupEmail;
                    this.hasBackupEmail = true;
                } else {
                    this.hasBackupEmail = false;
                }
            });
        } else if (this._auth.accessToken) {
            // No email in URL - try the active session (MFA redirect path)
            this._auth.me().subscribe((res) => {
                const sessionEmail = res.user?.email;
                if (!sessionEmail) return;
                this.email = sessionEmail;
                this._auth.mfaMethods(sessionEmail).subscribe((methods) => {
                    if (methods?.primaryEmail) this.email = methods.primaryEmail;
                    if (methods?.backupEmail) {
                        this.backupEmail = methods.backupEmail;
                        this.hasBackupEmail = true;
                    } else {
                        this.hasBackupEmail = false;
                    }
                });
            });
        }
    }

    // ----------------------------------------------------------------------------------------
    // Headings
    // ----------------------------------------------------------------------------------------
    get title(): string {
        switch (this.authMethod) {
            case 'passkey':
                return 'Login with Passkeys';
            case 'totp':
                return 'Login to Verify TOTP';
            case 'email-otp':
                return 'Login with Email OTP';
            default:
                return this.isReauth ? "Confirm it's you" : 'Login to Your Account';
        }
    }

    get subtitle(): string {
        switch (this.authMethod) {
            case 'passkey':
                return 'Authenticate using your device passkey.';
            case 'totp':
                return 'Enter your password to proceed to the authenticator step.';
            case 'email-otp':
                return 'Enter your primary work email address to receive a 6-digit verification code.';
            default:
                return this.isReauth
                    ? 'Please confirm your identity to continue.'
                    : 'Welcome back! Enter your details to login to your account';
        }
    }

    get tryDifferentMethodLink(): { path: string; params: Record<string, string> } {
        return {
            path: '/try-different-method',
            params: this.email ? { email: this.email } : {},
        };
    }

    // ----------------------------------------------------------------------------------------
    // Validation
    // ----------------------------------------------------------------------------------------
    validateEmail(val: string): boolean {
        const trimmed = val.trim();
        if (!trimmed) {
            this.emailError = 'Please enter your email address';
            return false;
        }
        if (!isValidEmail(trimmed)) {
            this.emailError = 'Please enter a valid email address';
            return false;
        }
        this.emailError = null;
        return true;
    }

    onEmailChange(value: string): void {
        this.email = value;
        if (this.emailError) this.validateEmail(value);
    }

    onEmailBlurLookup(): void {
        if (!this.email) return;
        this.validateEmail(this.email);
        this._auth.mfaMethods(this.email).subscribe((methods) => {
            if (methods?.resolvedFromBackup) {
                this.isBackupEmailOnlyLogin = true;
                this.error =
                    'This email is configured as an account recovery email and cannot be used for direct OTP login. Please use Account Recovery.';
            } else {
                this.isBackupEmailOnlyLogin = false;
                if (methods?.primaryEmail) this.email = methods.primaryEmail;
                if (methods?.backupEmail) {
                    this.backupEmail = methods.backupEmail;
                    this.hasBackupEmail = true;
                }
            }
        });
    }

    onEmailEnter(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            if (this.validateEmail(this.email)) {
                this.passwordInput?.focus();
            }
        }
    }

    setBackupMode(useBackup: boolean): void {
        this.useBackupEmail = useBackup;
        this.confirmEmail = '';
        this.error = null;
    }

    // ----------------------------------------------------------------------------------------
    // Passkey
    // ----------------------------------------------------------------------------------------
    /**
     * Not in old_hrms (its e-mail code sign-in was only reachable by typing ?method=email-otp): opens that sign-in, where a
     * verified backup e-mail can be chosen. A full page load, because this page reads ?method= once when it is created.
     */
    handleEmailOtpLogin(): void {
        const params = new URLSearchParams({ method: 'email-otp' });
        const email = this.email.trim();
        if (email.includes('@')) params.set('email', email);
        const next = this._params.get('next');
        if (next) params.set('next', next);
        window.location.assign(`/login?${params.toString()}`);
    }

    /**
     * "Use Password instead" / "Back to Login": opens the plain login view (password form). A full page load, because this
     * page reads ?method= once when it is created, so a router navigation to /login would keep the current view.
     */
    goToLogin(event: Event): void {
        event.preventDefault();
        const next = this._params.get('next');
        window.location.assign(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
    }

    handlePasskeyLogin(): void {
        this.loading = true;
        this.error = null;
        this._passkey.authenticate(this.email || undefined).subscribe({
            next: () => this._router.navigateByUrl(this._next),
            error: (err) => {
                const name = (err as { name?: string })?.name;
                const msg = errorMessage(err, 'Passkey authentication failed.');
                if (
                    name === 'NotAllowedError' ||
                    msg.toLowerCase().includes('cancel') ||
                    msg.toLowerCase().includes('abort')
                ) {
                    this.error =
                        'Passkey authentication was cancelled. Click "Login with Passkeys" to try again.';
                } else {
                    this.error = msg;
                }
                this.loading = false;
            },
        });
    }

    // ----------------------------------------------------------------------------------------
    // Google button (magnetic press effect)
    // ----------------------------------------------------------------------------------------
    private _offset(e: MouseEvent): { x: number; y: number } | null {
        const el = this.googleBtn?.nativeElement;
        if (!el) return null;
        const { height, width, left, top } = el.getBoundingClientRect();
        return {
            x: (e.clientX - (left + width / 2)) * 0.14,
            y: (e.clientY - (top + height / 2)) * 0.14,
        };
    }

    handleGoogleMouseMove(e: MouseEvent): void {
        if (this.googleLoading || this.loading || !this.googlePressed) return;
        const o = this._offset(e);
        if (o) this.googlePos = o;
    }

    handleGoogleMouseLeave(): void {
        this.googlePos = { x: 0, y: 0 };
        this.googlePressed = false;
    }

    handleGoogleMouseDown(e: MouseEvent): void {
        if (!this.googleLoading && !this.loading) {
            this.googlePressed = true;
            const o = this._offset(e);
            if (o) this.googlePos = o;
        }
    }

    handleGoogleMouseUp(): void {
        this.googlePressed = false;
        this.googlePos = { x: 0, y: 0 };
    }

    get googleTransform(): string {
        return `translate3d(${this.googlePos.x}px, ${this.googlePos.y}px, 0) scale(${this.googlePressed ? 0.96 : 1})`;
    }

    get googleTransition(): string {
        return this.googlePos.x === 0 && !this.googlePressed
            ? 'transform 0.35s cubic-bezier(0.25, 1, 0.5, 1), background-color 0.2s, border-color 0.2s'
            : 'transform 0.08s ease-out, background-color 0.2s, border-color 0.2s';
    }

    handleGoogleSignIn(): void {
        this.error = null;
        this.googleLoading = true;
        this._social.signInWithGoogle().subscribe({
            next: (res) => {
                this.googleLoading = false;
                if (res.mfaRequired) {
                    this._router.navigate(['/mfa-challenge'], {
                        // no ?method= -> the challenge opens with the user's primary 2FA method (Settings > Two-factor authentication)
                        queryParams: { email: res.user?.email ?? '', next: this._next },
                    });
                    return;
                }
                this._router.navigateByUrl(this._next);
            },
            error: (err) => {
                this.error = errorMessage(err, 'Could not initiate Google sign in. Please try again.');
                this.googleLoading = false;
            },
        });
    }

    handleXentraSignIn(): void {
        this.error = 'Xentra People sign-in is not configured yet. Please sign in with your email and password.';
    }

    // ----------------------------------------------------------------------------------------
    // Password sign-in
    // ----------------------------------------------------------------------------------------
    handleSubmit(): void {
        this.error = null;

        if (!this.validateEmail(this.email)) {
            this.emailInput?.focus();
            return;
        }
        if (!this.password) {
            this.error = 'Please enter your password';
            this.passwordInput?.focus();
            return;
        }

        this.loading = true;
        const cleanEmail = this.email.trim().toLowerCase();

        this._auth.mfaMethods(cleanEmail).subscribe((methods) => {
            if (methods?.resolvedFromBackup) {
                this.error =
                    'This email address is a recovery-only email and cannot be used for direct password login. Please use Account Recovery.';
                this.isBackupEmailOnlyLogin = true;
                this.loading = false;
                return;
            }

            this._auth.login(cleanEmail, this.password).subscribe({
                next: (res) => {
                    if (!res.success) {
                        this.error = res.message ?? 'Invalid login credentials';
                        this.loading = false;
                        return;
                    }
                    // Second factor enrolled -> challenge before any app access
                    if (res.mfaRequired) {
                        this._router.navigate(['/mfa-challenge'], {
                            // no ?method= -> the challenge opens with the user's primary 2FA method (Settings > Two-factor authentication)
                            queryParams: { email: cleanEmail, next: this._next },
                        });
                        return;
                    }
                    this._router.navigateByUrl(this._next);
                },
                error: (err) => {
                    this.error = errorMessage(err);
                    this.loading = false;
                },
            });
        });
    }

    // ----------------------------------------------------------------------------------------
    // E-mail OTP sign-in
    // ----------------------------------------------------------------------------------------
    handleSendEmailOtp(): void {
        this.error = null;

        const targetEmail = this.useBackupEmail ? this.backupEmail : this.email || this.confirmEmail;

        if (!targetEmail) {
            this.error = this.useBackupEmail
                ? 'No backup email found on account.'
                : 'Please enter your primary work email address.';
            return;
        }

        if (this.useBackupEmail) {
            if (this.confirmEmail.trim().toLowerCase() !== this.backupEmail.trim().toLowerCase()) {
                this.error = 'Backup email confirmation does not match.';
                return;
            }
        } else if (this.email && this.confirmEmail) {
            if (this.confirmEmail.trim().toLowerCase() !== this.email.trim().toLowerCase()) {
                this.error = 'Primary work email confirmation does not match.';
                return;
            }
        }

        if (!this.validateEmail(targetEmail)) {
            this.error = 'Invalid email address.';
            return;
        }

        this.loading = true;
        const clean = targetEmail.trim().toLowerCase();

        if (this.useBackupEmail) {
            this._recovery.sendBackupEmailOtp(clean).subscribe({
                next: (res) => {
                    if (!res.success) {
                        this.error = res.message ?? res.error ?? 'Could not send OTP code. Please try again.';
                        this.loading = false;
                        return;
                    }
                    this._router.navigate(['/verify-otp'], {
                        queryParams: { type: 'backup-email', email: clean, next: this._next },
                    });
                },
                error: (err) => {
                    this.error = errorMessage(err, 'Could not send OTP code. Please try again.');
                    this.loading = false;
                },
            });
            return;
        }

        this._auth.mfaMethods(clean).subscribe((methods) => {
            if (methods?.resolvedFromBackup) {
                this.error =
                    'Backup emails cannot be used for direct OTP login. Please use Account Recovery to access your account.';
                this.isBackupEmailOnlyLogin = true;
                this.loading = false;
                return;
            }
            this._auth.sendOtp(clean, 'login').subscribe({
                next: (res) => {
                    if (!res.success) {
                        this.error = res.message ?? 'Could not send OTP code. Please try again.';
                        this.loading = false;
                        return;
                    }
                    this._router.navigate(['/verify-otp'], {
                        queryParams: { type: 'email', email: clean, next: this._next },
                    });
                },
                error: (err) => {
                    this.error = errorMessage(err, 'Could not send OTP code. Please try again.');
                    this.loading = false;
                },
            });
        });
    }
}
