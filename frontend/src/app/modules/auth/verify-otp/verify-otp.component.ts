import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, errorMessage } from 'app/core/auth/auth.service';
import { RecoveryService } from 'app/core/auth/recovery.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { DashRingComponent } from 'app/shared/ui/dash-ring/dash-ring.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { safeNext } from 'app/shared/utils/validators';

const SIGNUP_OTP_EXPIRATION_MS = 5 * 60 * 1000;
const SIGNUP_RESEND_COOLDOWN_MS = 60 * 1000;

interface SignupOtpSession {
    email: string;
    sentAt: number;
    otpExpiresAt: number;
    cooldownExpiresAt: number;
}

const otpKey = (email: string) => `xentra_signup_otp_${email.trim().toLowerCase()}`;

function getValidSession(email: string): SignupOtpSession | null {
    if (!email) return null;
    try {
        const raw = sessionStorage.getItem(otpKey(email));
        if (!raw) return null;
        const session: SignupOtpSession = JSON.parse(raw);
        if (session.otpExpiresAt && Date.now() < session.otpExpiresAt) {
            return session;
        }
        sessionStorage.removeItem(otpKey(email));
        return null;
    } catch {
        return null;
    }
}

function saveSession(email: string): SignupOtpSession {
    const now = Date.now();
    const session: SignupOtpSession = {
        email: email.trim().toLowerCase(),
        sentAt: now,
        cooldownExpiresAt: now + SIGNUP_RESEND_COOLDOWN_MS,
        otpExpiresAt: now + SIGNUP_OTP_EXPIRATION_MS,
    };
    try {
        if (email) sessionStorage.setItem(otpKey(email), JSON.stringify(session));
    } catch (e) {
        console.error('Failed to save signup OTP session:', e);
    }
    return session;
}

function clearSession(email: string): void {
    try {
        if (email) sessionStorage.removeItem(otpKey(email));
    } catch (e) {
        console.error('Failed to clear signup OTP session:', e);
    }
}

/** Port of old_hrms src/app/(auth)/verify-otp/page.tsx (types: signup | email | backup-email). */
@Component({
    selector: 'app-verify-otp',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, DashRingComponent, IconComponent, LegalDialogsComponent],
    templateUrl: './verify-otp.component.html',
    styleUrls: ['../auth.styles.scss'],
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class VerifyOtpComponent implements OnInit, OnDestroy {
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

    private readonly _auth = inject(AuthService);
    private readonly _recovery = inject(RecoveryService);
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);

    readonly email = this._route.snapshot.queryParamMap.get('email') || '';
    readonly otpType = this._route.snapshot.queryParamMap.get('type') || 'signup';
    readonly next = safeNext(
        this._route.snapshot.queryParamMap.get('next'),
        this.otpType === 'email' ? '/dashboard' : '/setup-account'
    );

    otp: string[] = ['', '', '', '', '', ''];
    loading = false;
    isResending = false;
    isConfirmed = false;
    error: string | null = null;
    resendSuccess: string | null = null;
    resendTimer = 60;

    private _interval?: ReturnType<typeof setInterval>;

    @ViewChildren('otpBox') otpBoxes!: QueryList<ElementRef<HTMLInputElement>>;

    get backLink(): { path: string; params: Record<string, string> } {
        return this.otpType === 'email'
            ? { path: '/try-different-method', params: { email: this.email } }
            : { path: '/create-new-account', params: {} };
    }

    ngOnInit(): void {
        if (!this.email) {
            this._router.navigateByUrl('/login', { replaceUrl: true });
            return;
        }
        // Initialize or recover an existing resend cool-down
        const existing = getValidSession(this.email);
        if (existing) {
            this.resendTimer = Math.max(0, Math.ceil((existing.cooldownExpiresAt - Date.now()) / 1000));
        } else {
            saveSession(this.email);
            this.resendTimer = 60;
        }
        this._interval = setInterval(() => {
            if (this.resendTimer <= 0) return;
            const session = getValidSession(this.email);
            this.resendTimer = session
                ? Math.max(0, Math.ceil((session.cooldownExpiresAt - Date.now()) / 1000))
                : Math.max(0, this.resendTimer - 1);
        }, 1000);
    }

    ngOnDestroy(): void {
        if (this._interval) clearInterval(this._interval);
    }

    private _focus(i: number): void {
        this.otpBoxes?.get(i)?.nativeElement.focus();
    }

    handleChange(index: number, value: string): void {
        if (this.error) this.error = null;
        if (this.resendSuccess) this.resendSuccess = null;

        const cleanVal = value.replace(/\D/g, '');

        if (cleanVal.length > 1) {
            // Handle paste
            const pasted = cleanVal.slice(0, 6).split('');
            const newOtp = [...this.otp];
            pasted.forEach((char, i) => {
                if (index + i < 6) newOtp[index + i] = char;
            });
            this.otp = newOtp;
            this._syncBoxes();
            this._focus(Math.min(index + pasted.length, 5));
            return;
        }

        const newOtp = [...this.otp];
        newOtp[index] = cleanVal;
        this.otp = newOtp;
        this._syncBoxes();

        // Auto-advance
        if (cleanVal !== '' && index < 5) {
            this._focus(index + 1);
        }
    }

    /** The boxes are uncontrolled <input>s: keep their DOM value equal to the model after edits/paste. */
    private _syncBoxes(): void {
        this.otpBoxes?.forEach((ref, i) => {
            if (ref.nativeElement.value !== this.otp[i]) ref.nativeElement.value = this.otp[i];
        });
    }

    handleKeyDown(index: number, e: KeyboardEvent): void {
        if (e.key === 'Backspace' && !this.otp[index] && index > 0) {
            // Move to previous input on backspace if current is empty
            this._focus(index - 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (index === 5) {
                this.handleSubmit();
            }
        }
    }

    handleResend(): void {
        if (this.resendTimer > 0 || this.isResending) return;

        // Instant optimistic feedback to prevent UI freeze and double-clicks
        this.error = null;
        this.resendSuccess = null;
        this.isResending = true;
        this.resendTimer = 60;
        this.otp = ['', '', '', '', '', '']; // Invalidate existing input
        this._syncBoxes();

        const onError = (message: string) => {
            // Roll the timer back if the request failed
            this.resendTimer = 0;
            this.error = message;
            this.isResending = false;
        };

        if (this.otpType === 'backup-email') {
            this._recovery.sendBackupEmailOtp(this.email).subscribe({
                next: (res) => {
                    if (!res.success) return onError(res.message ?? res.error ?? 'Could not resend OTP.');
                    saveSession(this.email);
                    this.resendSuccess = 'A new OTP has been sent to your backup email.';
                    this.isResending = false;
                },
                error: (err) => onError(errorMessage(err, 'Could not resend OTP. Please try again.')),
            });
            return;
        }

        this._auth.sendOtp(this.email, this.otpType === 'email' ? 'login' : 'signup').subscribe({
            next: (res) => {
                if (!res.success) return onError(res.message ?? 'Could not resend OTP.');
                saveSession(this.email);
                this.resendSuccess = 'A new OTP has been sent to your email.';
                this.isResending = false;
            },
            error: (err) => onError(errorMessage(err, 'Could not resend OTP. Please try again.')),
        });
    }

    handleSubmit(): void {
        const token = this.otp.join('');
        if (token.length < 6) {
            this.error = 'Please enter the 6-digit code';
            return;
        }

        this.loading = true;
        this.error = null;

        const fail = (message: string) => {
            this.error = message;
            this.loading = false;
        };

        // verifyBackupEmailOtpForAuthAction: the code of the verified backup e-mail opens a session of the main account
        if (this.otpType === 'backup-email') {
            this._recovery.verifyBackupEmailOtp(this.email, token).subscribe({
                next: (res) => {
                    if (!res.success) return fail(res.message ?? res.error ?? 'Failed to verify OTP code.');
                    clearSession(this.email);
                    this.isConfirmed = true;
                    // old_hrms announced the sign-in to its other tabs (BroadcastChannel / localStorage)
                    try {
                        new BroadcastChannel('xentra-auth-sync').postMessage({ type: 'AUTH_SUCCESS', timestamp: Date.now() });
                        localStorage.setItem('xentra_auth_timestamp', Date.now().toString());
                    } catch {
                        /* not available */
                    }
                    // the second factor of the main account still applies
                    if (res.mfaRequired) {
                        this._router.navigate(['/mfa-challenge'], { queryParams: { next: this.next } });
                        return;
                    }
                    const target = res.user && !res.user.onboarded ? '/setup-account' : this.next;
                this._router.navigateByUrl(target);
                },
                error: (err) => fail(errorMessage(err)),
            });
            return;
        }

        this._auth.verifyOtp(this.email, token, this.otpType === 'email' ? 'login' : 'signup').subscribe({
            next: (res) => {
                if (!res.success) return fail(res.message ?? 'Failed to verify OTP code.');
                clearSession(this.email);
                this.isConfirmed = true;
                // A second factor may still be pending after an e-mail OTP sign-in
                if (res.mfaRequired) {
                    this._router.navigate(['/mfa-challenge'], {
                        queryParams: { email: this.email, next: this.next },
                    });
                    return;
                }
                const target = res.user && !res.user.onboarded ? '/setup-account' : this.next;
                this._router.navigateByUrl(target);
            },
            error: (err) => fail(errorMessage(err)),
        });
    }
}
