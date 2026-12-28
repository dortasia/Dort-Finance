import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { RecoveryService } from 'app/core/auth/recovery.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { InputComponent } from 'app/shared/ui/input/input.component';

type Step = 'email' | 'otp' | 'mfa' | 'password';

const OTP_EXPIRATION_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const RECOVERY_KEY = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

interface OtpSession {
    email: string;
    sentAt: number;
    otpExpiresAt: number;
    cooldownExpiresAt: number;
}

const otpKey = (email: string) => `xentra_email_otp_${email.trim().toLowerCase()}`;

function getValidOtpSession(email: string): OtpSession | null {
    if (!email) return null;
    try {
        const raw = sessionStorage.getItem(otpKey(email));
        if (!raw) return null;
        const session: OtpSession = JSON.parse(raw);
        if (session.otpExpiresAt && Date.now() < session.otpExpiresAt) return session;
        sessionStorage.removeItem(otpKey(email));
        return null;
    } catch {
        return null;
    }
}

function saveOtpSession(email: string): OtpSession {
    const now = Date.now();
    const session: OtpSession = {
        email: email.trim().toLowerCase(),
        sentAt: now,
        cooldownExpiresAt: now + RESEND_COOLDOWN_MS,
        otpExpiresAt: now + OTP_EXPIRATION_MS,
    };
    try {
        if (email) sessionStorage.setItem(otpKey(email), JSON.stringify(session));
    } catch {
        /* storage unavailable: the cool-down is then only kept in memory */
    }
    return session;
}

function clearOtpSession(email: string): void {
    try {
        if (email) sessionStorage.removeItem(otpKey(email));
    } catch {
        /* ignore */
    }
}

/** old: normalizeRecoveryCode - upper case, only the allowed characters, XXXX-XXXX */
function normalizeRecoveryCode(raw: string): string {
    const clean = raw.toUpperCase().replace(/[^23456789ABCDEFGHJKMNPQRSTUVWXYZ]/g, '').slice(0, 8);
    return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

/** The session id (`sid`) of the signed-in user's access token, if there is one. */
function currentSessionId(token: string | null): string | undefined {
    try {
        return token ? JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sid : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Port of old_hrms src/app/(auth)/forgot-password/page.tsx: e-mail -> e-mail code -> (authenticator code or recovery key)
 * -> new password. The server remembers the finished steps in a recovery token (old_hrms trusted the browser for that).
 */
@Component({
    selector: 'app-forgot-password',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, IconComponent, InputComponent, LegalDialogsComponent],
    templateUrl: './forgot-password.component.html',
    styleUrls: ['../auth.styles.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class ForgotPasswordComponent implements OnInit, OnDestroy {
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

    private readonly _recovery = inject(RecoveryService);
    private readonly _auth = inject(AuthService);
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);

    readonly normalizeRecoveryCode = normalizeRecoveryCode;

    private readonly _query = this._route.snapshot.queryParamMap;
    readonly initialEmail = this._query.get('email') || '';
    readonly fromSettings = signal(this._query.get('from') === 'settings' || !!this._query.get('return_to')?.includes('settings'));

    readonly step = signal<Step>('email');
    readonly email = signal(this.initialEmail);
    readonly otp = signal<string[]>(['', '', '', '', '', '']);
    readonly mfaOtp = signal<string[]>(['', '', '', '', '', '']);
    readonly password = signal('');
    readonly confirmPassword = signal('');
    readonly showPassword = signal(false);
    readonly showConfirmPassword = signal(false);
    readonly logoutOthers = signal(false);
    readonly showConditions = signal(false);
    readonly mfaMode = signal<'totp' | 'recovery_code'>('totp');
    readonly recoveryCode = signal('');
    readonly loading = signal(false);
    readonly isResending = signal(false);
    readonly resendTimer = signal(60);
    readonly error = signal<string | null>(null);
    readonly success = signal<string | null>(null);

    private _recoveryToken = '';
    private _timer?: ReturnType<typeof setInterval>;

    readonly passwordDone = computed(() => !!this.success() && this.success()!.includes('Password changed'));
    readonly hasUpper = computed(() => /[A-Z]/.test(this.password()));
    readonly hasDigit = computed(() => /[0-9]/.test(this.password()));
    readonly hasSpecial = computed(() => /[^A-Za-z0-9]/.test(this.password()));

    @ViewChildren('otpBox') otpBoxes!: QueryList<ElementRef<HTMLInputElement>>;
    @ViewChildren('mfaBox') mfaBoxes!: QueryList<ElementRef<HTMLInputElement>>;

    ngOnInit(): void {
        if (this.initialEmail) {
            const session = getValidOtpSession(this.initialEmail);
            if (session) {
                this.step.set('otp');
                this.resendTimer.set(Math.max(0, Math.ceil((session.cooldownExpiresAt - Date.now()) / 1000)));
                this.focusBox('otp', 0);
            }
        }
        // cool-down countdown, synchronised with the stored session
        this._timer = setInterval(() => {
            if (this.resendTimer() <= 0) return;
            const session = this.email() ? getValidOtpSession(this.email()) : null;
            this.resendTimer.set(session ? Math.max(0, Math.ceil((session.cooldownExpiresAt - Date.now()) / 1000)) : Math.max(0, this.resendTimer() - 1));
        }, 1000);
    }

    ngOnDestroy(): void {
        clearInterval(this._timer);
    }

    private focusBox(kind: 'otp' | 'mfa', i: number): void {
        setTimeout(() => (kind === 'otp' ? this.otpBoxes : this.mfaBoxes)?.get(i)?.nativeElement.focus(), 100);
    }

    // ---- step 1: e-mail -> send the code -----------------------------------------------------------------------------
    handleSendOtp(e: Event): void {
        e.preventDefault();
        const clean = this.email().trim();
        if (!clean) {
            this.error.set('Please enter your email address');
            return;
        }
        this.error.set(null);
        this.success.set(null);
        this.loading.set(true);
        this._recovery.start(clean, window.location.origin).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'No account found matching this email address.');
                    return;
                }
                if (res.email) this.email.set(res.email);
                saveOtpSession(res.email || clean);
                this.success.set('A verification code has been sent to your email.');
                this.resendTimer.set(60);
                this.step.set('otp');
                this.focusBox('otp', 0);
            },
            error: () => {
                this.loading.set(false);
                this.error.set('An unexpected error occurred. Please try again.');
            },
        });
    }

    handleResendOtp(): void {
        if (this.resendTimer() > 0 || this.isResending()) return;
        this.error.set(null);
        this.success.set(null);
        this.isResending.set(true);
        this.resendTimer.set(60);
        this.otp.set(['', '', '', '', '', '']);
        this.syncBoxes('otp');
        this._recovery.start(this.email().trim(), window.location.origin).subscribe({
            next: (res) => {
                this.isResending.set(false);
                if (!res.success) {
                    this.resendTimer.set(0);
                    this.error.set(res.message || 'Could not resend OTP.');
                    return;
                }
                saveOtpSession(res.email || this.email().trim());
                this.success.set('A new OTP has been sent to your email.');
            },
            error: () => {
                this.isResending.set(false);
                this.resendTimer.set(0);
                this.error.set('Could not resend OTP. Please try again.');
            },
        });
    }

    // ---- the 6 boxes --------------------------------------------------------------------------------------------------
    private syncBoxes(kind: 'otp' | 'mfa'): void {
        const boxes = kind === 'otp' ? this.otpBoxes : this.mfaBoxes;
        const values = kind === 'otp' ? this.otp() : this.mfaOtp();
        boxes?.forEach((ref, i) => {
            if (ref.nativeElement.value !== values[i]) ref.nativeElement.value = values[i];
        });
    }

    private changeBox(kind: 'otp' | 'mfa', index: number, value: string): void {
        const target = kind === 'otp' ? this.otp : this.mfaOtp;
        if (this.error()) this.error.set(null);
        const clean = value.replace(/\D/g, '');
        if (clean.length > 1) {
            // pasted code
            const pasted = clean.slice(0, 6).split('');
            const next = [...target()];
            pasted.forEach((c, i) => {
                if (index + i < 6) next[index + i] = c;
            });
            target.set(next);
            this.syncBoxes(kind);
            this.focusBox(kind, Math.min(index + pasted.length, 5));
            return;
        }
        const next = [...target()];
        next[index] = clean;
        target.set(next);
        this.syncBoxes(kind);
        if (clean !== '' && index < 5) this.focusBox(kind, index + 1);
    }

    handleOtpChange(index: number, value: string): void {
        this.changeBox('otp', index, value);
    }

    handleMfaOtpChange(index: number, value: string): void {
        this.changeBox('mfa', index, value);
    }

    private keyBox(kind: 'otp' | 'mfa', index: number, e: KeyboardEvent): void {
        const values = kind === 'otp' ? this.otp() : this.mfaOtp();
        if (e.key === 'Backspace' && !values[index] && index > 0) {
            this.focusBox(kind, index - 1);
        } else if (e.key === 'Enter' && index === 5) {
            e.preventDefault();
            if (kind === 'otp') this.handleVerifyOtp(e);
            else this.handleVerifyMfaCode(e);
        }
    }

    handleOtpKeyDown(index: number, e: KeyboardEvent): void {
        this.keyBox('otp', index, e);
    }

    handleMfaOtpKeyDown(index: number, e: KeyboardEvent): void {
        this.keyBox('mfa', index, e);
    }

    // ---- step 2: the e-mailed code -----------------------------------------------------------------------------------
    handleVerifyOtp(e: Event): void {
        e.preventDefault();
        const token = this.otp().join('');
        if (token.length < 6) {
            this.error.set('Please enter the complete 6-digit OTP');
            return;
        }
        this.error.set(null);
        this.success.set(null);
        this.loading.set(true);
        this._recovery.verifyOtp(this.email().trim(), token).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success || !res.recoveryToken) {
                    this.error.set(res.message || 'Invalid or expired verification code.');
                    return;
                }
                this._recoveryToken = res.recoveryToken;
                clearOtpSession(this.email().trim());
                if (res.mfaRequired) {
                    this.mfaOtp.set(['', '', '', '', '', '']);
                    this.mfaMode.set('recovery_code');
                    this.error.set(null);
                    this.success.set(null);
                    this.step.set('mfa');
                    return;
                }
                this.success.set('Identity verified. Please set your new password.');
                this.step.set('password');
            },
            error: () => {
                this.loading.set(false);
                this.error.set('An unexpected error occurred. Please try again.');
            },
        });
    }

    // ---- step 3: the second factor -----------------------------------------------------------------------------------
    handleVerifyMfaCode(e: Event): void {
        e.preventDefault();
        const token = this.mfaOtp().join('');
        if (token.length < 6) {
            this.error.set('Please enter the complete 6-digit authenticator code');
            return;
        }
        this.verifyMfa({ code: token }, 'Two-Factor Authentication verified. Please set your new password.');
    }

    handleVerifyRecoveryCode(e: Event): void {
        e.preventDefault();
        const clean = normalizeRecoveryCode(this.recoveryCode());
        if (!clean || !RECOVERY_KEY.test(clean)) {
            this.error.set('Please enter a valid Authenticator Recovery Code (e.g. XXXX-XXXX)');
            return;
        }
        this.verifyMfa({ recoveryKey: clean }, 'Authenticator recovery code verified. Please set your new password.');
    }

    private verifyMfa(input: { code?: string; recoveryKey?: string }, successMessage: string): void {
        this.error.set(null);
        this.success.set(null);
        this.loading.set(true);
        this._recovery.verifyMfa(this._recoveryToken, input).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'Invalid or already used authenticator recovery code.');
                    return;
                }
                this.success.set(successMessage);
                this.step.set('password');
            },
            error: () => {
                this.loading.set(false);
                this.error.set('An unexpected error occurred verifying your second factor.');
            },
        });
    }

    onRecoveryInput(value: string): void {
        if (this.error()) this.error.set(null);
        this.recoveryCode.set(normalizeRecoveryCode(value));
    }

    switchMfaMode(mode: 'totp' | 'recovery_code'): void {
        this.error.set(null);
        this.success.set(null);
        this.mfaMode.set(mode);
        if (mode === 'totp') this.focusBox('mfa', 0);
    }

    // ---- step 4: the new password ------------------------------------------------------------------------------------
    handleUpdatePassword(e: Event): void {
        e.preventDefault();
        if (!this.password()) {
            this.error.set('Please enter a new password');
            return;
        }
        if (this.password().length < 8) {
            this.error.set('Password must be at least 8 characters long');
            return;
        }
        if (this.password() !== this.confirmPassword()) {
            this.error.set('Passwords do not match');
            return;
        }
        this.error.set(null);
        this.success.set(null);
        this.loading.set(true);
        this._recovery.resetPassword(this._recoveryToken, this.password(), this.logoutOthers(), currentSessionId(this._auth.accessToken)).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'Failed to update password.');
                    return;
                }
                if (this.fromSettings()) {
                    this.success.set('Password changed successfully. Redirecting to settings...');
                    setTimeout(() => this._router.navigateByUrl('/dashboard/settings/account/security/password/change?success=true'), 1500);
                } else {
                    this.success.set('Password changed successfully. Redirecting to dashboard...');
                    setTimeout(() => this._router.navigateByUrl('/dashboard'), 1500);
                }
            },
            error: () => {
                this.loading.set(false);
                this.error.set('An unexpected error occurred. Please try again.');
            },
        });
    }
}
