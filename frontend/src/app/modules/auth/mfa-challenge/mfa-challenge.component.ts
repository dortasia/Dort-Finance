import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, errorMessage } from 'app/core/auth/auth.service';
import { MobileService } from 'app/core/auth/mobile.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { InputComponent } from 'app/shared/ui/input/input.component';
import { safeNext } from 'app/shared/utils/validators';
import { Subscription, timer } from 'rxjs';
import { exhaustMap } from 'rxjs/operators';

type Method = 'totp' | 'mobile' | 'methods' | 'recovery';

const RECOVERY_KEY = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

/** old: normalizeRecoveryCode - upper case, only the allowed characters, XXXX-XXXX */
function normalizeRecoveryCode(raw: string): string {
    const clean = raw.toUpperCase().replace(/[^23456789ABCDEFGHJKMNPQRSTUVWXYZ]/g, '').slice(0, 8);
    return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

/**
 * Port of old_hrms src/app/(auth)/mfa-challenge/page.tsx: the second-factor step after a password / code sign-in
 * (authenticator code, recovery key, or the mobile prompt).
 */
@Component({
    selector: 'app-mfa-challenge',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, IconComponent, InputComponent, LegalDialogsComponent],
    templateUrl: './mfa-challenge.component.html',
    styleUrls: ['../auth.styles.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class MfaChallengeComponent implements OnInit, OnDestroy {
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
    private readonly _mobile = inject(MobileService);
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);

    readonly normalizeRecoveryCode = normalizeRecoveryCode;

    private readonly _query = this._route.snapshot.queryParamMap;
    private readonly _next = safeNext(this._query.get('next'), '/dashboard');

    readonly activeMethod = signal<Method>('totp');
    readonly otp = signal<string[]>(['', '', '', '', '', '']);
    readonly recoveryCode = signal('');
    readonly loading = signal(false);
    readonly mobilePromptLoading = signal(false);
    readonly error = signal<string | null>(null);
    readonly success = signal<string | null>(null);
    readonly initialized = signal(false);
    /** Dort Finance Mobile: the sign-in request sent to the user's phones */
    readonly mobileState = signal<'sending' | 'waiting' | 'denied' | 'expired' | 'error'>('sending');
    private _mobilePoll: Subscription | null = null;

    @ViewChildren('otpBox') otpBoxes!: QueryList<ElementRef<HTMLInputElement>>;

    ngOnInit(): void {
        const param = this._query.get('method');
        const fromQuery = param === 'mobile' || param === 'totp' || param === 'methods' || param === 'recovery' ? (param as Method) : null;
        // the user's primary second factor decides where to start (old: localStorage xentra_primary_2fa_method)
        this._auth.primaryMethod().subscribe((primary) => {
            const chosen: Method = fromQuery ?? (primary === 'mobile' ? 'mobile' : 'totp');
            this.activeMethod.set(chosen);
            // already cleared for this session?
            this._auth.me(true).subscribe((res) => {
                if (res.success && res.user && !res.mfaRequired) {
                    this._router.navigateByUrl(this._next);
                    return;
                }
                this.initialized.set(true);
                if (chosen === 'totp') {
                    this.focusBox(0);
                } else if (chosen === 'mobile') {
                    this.startMobile();
                }
            });
        });
    }

    private focusBox(i: number): void {
        setTimeout(() => this.otpBoxes?.get(i)?.nativeElement.focus(), 100);
    }

    /**
     * "Back to Login": the password step is already done, so the half-finished sign-in is signed out first (/login is
     * guest-only and would send a signed-in user straight back here).
     */
    backToLogin(): void {
        this._auth.signOut().subscribe(() => void this._router.navigateByUrl('/login'));
    }

    setMethod(method: Method): void {
        this.error.set(null);
        this.stopMobilePoll();
        this.activeMethod.set(method);
        if (method === 'totp') {
            this.focusBox(0);
        } else if (method === 'mobile') {
            this.startMobile();
        }
    }

    ngOnDestroy(): void {
        this.stopMobilePoll();
    }

    private syncBoxes(): void {
        this.otpBoxes?.forEach((ref, i) => {
            if (ref.nativeElement.value !== this.otp()[i]) ref.nativeElement.value = this.otp()[i];
        });
    }

    handleOtpChange(idx: number, value: string): void {
        const digits = value.replace(/\D/g, '');
        if (!digits && !value) {
            const cleared = [...this.otp()];
            cleared[idx] = '';
            this.otp.set(cleared);
            return;
        }
        if (digits.length > 1) {
            const pasted = digits.slice(0, 6).split('');
            const next = [...this.otp()];
            pasted.forEach((d, i) => {
                if (idx + i < 6) next[idx + i] = d;
            });
            this.otp.set(next);
            this.syncBoxes();
            this.focusBox(Math.min(idx + pasted.length, 5));
            return;
        }
        const next = [...this.otp()];
        next[idx] = digits;
        this.otp.set(next);
        this.syncBoxes();
        if (digits && idx < 5) {
            this.focusBox(idx + 1);
        }
    }

    handleOtpKeyDown(idx: number, e: KeyboardEvent): void {
        if (e.key === 'Backspace' && !this.otp()[idx] && idx > 0) {
            this.focusBox(idx - 1);
        }
    }

    handleVerifyTotp(e: Event): void {
        e.preventDefault();
        const token = this.otp().join('');
        if (token.length < 6) {
            this.error.set('Please enter the complete 6-digit code');
            return;
        }
        this.error.set(null);
        this.loading.set(true);
        this._auth.verifyTotp(token).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'Invalid 6-digit authenticator code. If you lost access, use your emergency Authenticator Recovery Key.');
                    return;
                }
                this.finish('Verified! Redirecting...');
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(errorMessage(err, 'An unexpected error occurred. Please try again.'));
            },
        });
    }

    handleVerifyRecoveryKey(e: Event): void {
        e.preventDefault();
        const clean = normalizeRecoveryCode(this.recoveryCode());
        if (!clean || !RECOVERY_KEY.test(clean)) {
            this.error.set('Please enter your 8-character recovery key (e.g. 8B4F-29A2)');
            return;
        }
        this.error.set(null);
        this.loading.set(true);
        this._auth.verifyRecoveryKey(clean).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'Invalid or already used authenticator recovery key.');
                    return;
                }
                this.finish('Recovery key verified! Redirecting...');
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(errorMessage(err, 'An unexpected error occurred. Please try again.'));
            },
        });
    }

    private finish(message: string): void {
        this.success.set(message);
        setTimeout(() => this._router.navigateByUrl(this._next), 600);
    }

    onRecoveryInput(value: string): void {
        if (this.error()) this.error.set(null);
        this.recoveryCode.set(normalizeRecoveryCode(value));
    }

    /**
     * Dort Finance Mobile: sends this sign-in to the user's linked phones and waits for Approve / Deny there (the phone page asks
     * the server every 2 seconds). old_hrms faked a "sent" message here.
     */
    startMobile(): void {
        this.stopMobilePoll();
        this.error.set(null);
        this.mobileState.set('sending');
        this.mobilePromptLoading.set(true);
        this._mobile.startChallenge().subscribe({
            next: (res) => {
                this.mobilePromptLoading.set(false);
                if (!res.success || !res.requestId) {
                    this.mobileState.set('error');
                    this.error.set(res.message || 'No phone is linked to this account. Use your authenticator code.');
                    return;
                }
                this.mobileState.set('waiting');
                this.pollMobile(res.requestId);
            },
            error: (err) => {
                this.mobilePromptLoading.set(false);
                this.mobileState.set('error');
                this.error.set(errorMessage(err, 'Could not send the request to your phone. Please try again.'));
            },
        });
    }

    handleSendMobilePrompt(): void {
        this.startMobile();
    }

    private pollMobile(requestId: string): void {
        this._mobilePoll = timer(2000, 2000)
            .pipe(exhaustMap(() => this._mobile.challengeStatus(requestId)))
            .subscribe({
                next: (res) => {
                    if (res.status === 'approved' && res.success) {
                        this.stopMobilePoll();
                        this.finish('Approved on your phone! Redirecting...');
                    } else if (res.status === 'denied') {
                        this.stopMobilePoll();
                        this.mobileState.set('denied');
                    } else if (res.status === 'expired') {
                        this.stopMobilePoll();
                        this.mobileState.set('expired');
                    }
                },
                error: () => {
                    // a network blip: the stream ends here, so start polling again
                    this.mobileState.set('error');
                    this.error.set('Lost the connection while waiting for your phone. Tap Resend to try again.');
                },
            });
    }

    private stopMobilePoll(): void {
        this._mobilePoll?.unsubscribe();
        this._mobilePoll = null;
    }
}
