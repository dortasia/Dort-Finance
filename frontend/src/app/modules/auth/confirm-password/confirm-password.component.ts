import { ChangeDetectionStrategy, Component, ElementRef, OnInit, QueryList, ViewChild, ViewChildren, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, errorMessage } from 'app/core/auth/auth.service';
import { PasskeyService } from 'app/core/auth/passkey.service';
import { SecuritySettingsService } from 'app/core/auth/security-settings.service';
import { MfaMethods } from 'app/core/user/user.types';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { InputComponent } from 'app/shared/ui/input/input.component';

type Step = 'email' | 'password' | 'mfa' | 'success';

const RECOVERY_KEY = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

/** old: normalizeRecoveryCode - upper case, only the allowed characters, XXXX-XXXX */
function normalizeRecoveryCode(raw: string): string {
    const clean = raw.toUpperCase().replace(/[^23456789ABCDEFGHJKMNPQRSTUVWXYZ]/g, '').slice(0, 8);
    return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

/** old: maskEmail - k********d@gmail.com */
function maskEmail(val?: string): string {
    if (!val || !val.includes('@')) return val || '';
    const [local, domain] = val.split('@');
    if (local.length <= 2) return `${local[0]}*@${domain}`;
    const maskLen = Math.max(local.length - 2, 6);
    return `${local[0]}${'*'.repeat(maskLen)}${local[local.length - 1]}@${domain}`;
}

/**
 * Port of old_hrms src/app/(auth)/confirm-password/page.tsx: "Confirm it's you" before a sensitive Settings action (adding a
 * backup e-mail, signing a session out): type the e-mail, then password or passkey, then the second factor if there is one.
 * The server remembers the check for ten minutes (old_hrms trusted the browser). The page needs a signed-in session - old_hrms
 * signed the visitor in again with the password, which is what the login page is for here.
 */
@Component({
    selector: 'app-confirm-password',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, IconComponent, InputComponent],
    templateUrl: './confirm-password.component.html',
    styleUrls: ['../auth.styles.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // header/main must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class ConfirmPasswordComponent implements OnInit {
    private readonly _auth = inject(AuthService);
    private readonly _security = inject(SecuritySettingsService);
    private readonly _passkeys = inject(PasskeyService);
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);

    readonly maskEmail = maskEmail;
    readonly normalizeRecoveryCode = normalizeRecoveryCode;

    private readonly _q = this._route.snapshot.queryParamMap;
    private readonly _emailParam = this._q.get('email') || '';
    readonly backupEmail = this._q.get('backup_email') || '';
    readonly actionParam = this._q.get('action') || '';
    private readonly _sessionId = this._q.get('session_id') || '';
    private readonly _isAll = this._q.get('is_all') === 'true';
    private readonly _isCurrent = this._q.get('is_current') === 'true';
    private readonly _returnTo = this._q.get('return_to') || '';

    readonly step = signal<Step>('email');
    readonly email = signal(this._emailParam);
    readonly confirmEmailInput = signal('');
    readonly existingBackupEmail = signal('');
    readonly hasBackupEmail = signal(false);
    readonly useBackupEmail = signal(false);

    readonly password = signal('');
    readonly showPassword = signal(false);
    readonly totpOtp = signal<string[]>(['', '', '', '', '', '']);
    readonly hasPasskeys = signal(false);

    readonly mfaMode = signal<'totp' | 'recovery'>('totp');
    readonly recoveryCode = signal('');

    readonly loading = signal(false);
    readonly passkeyLoading = signal(false);
    readonly error = signal<string | null>(null);

    @ViewChild('passwordInput') passwordInput?: InputComponent;
    @ViewChildren('totpBox') totpBoxes!: QueryList<ElementRef<HTMLInputElement>>;

    ngOnInit(): void {
        if (!this._auth.accessToken) {
            // needs a signed-in session: sign in first, then come back here
            this._router.navigate(['/login'], { queryParams: { next: this._router.url } });
            return;
        }
        this._auth.me().subscribe((res) => {
            let target = this._emailParam;
            if (!target && res.user?.email) {
                target = res.user.email;
                this.email.set(target);
            }
            if (!target) return;
            this._auth.mfaMethods(target).subscribe((methods: MfaMethods) => {
                this.hasPasskeys.set(Boolean(methods.hasPasskeys));
                if (methods.backupEmail) {
                    this.existingBackupEmail.set(methods.backupEmail);
                    this.hasBackupEmail.set(true);
                }
            });
        });
    }

    setBackupMode(useBackup: boolean): void {
        this.useBackupEmail.set(useBackup);
        this.confirmEmailInput.set('');
        this.error.set(null);
    }

    onConfirmEmailChange(value: string): void {
        this.confirmEmailInput.set(value);
        if (this.error()) this.error.set(null);
    }

    /** Step 1: confirm the masked e-mail */
    handleConfirmEmailSubmit(e: Event): void {
        e.preventDefault();
        this.error.set(null);
        const input = this.confirmEmailInput().trim().toLowerCase();
        const expected = (this.useBackupEmail() ? this.existingBackupEmail() : this.email() || '').trim().toLowerCase();

        if (!input) {
            this.error.set(this.useBackupEmail() ? 'Please enter your backup email address.' : 'Please enter your primary work email address.');
            return;
        }
        if (expected && input !== expected) {
            this.error.set(this.useBackupEmail() ? 'The entered email does not match your registered backup email.' : 'The entered email address does not match your account email.');
            return;
        }
        this.step.set('password');
        setTimeout(() => this.passwordInput?.focus(), 150);
    }

    /** Complete authentication and return to the page that asked for it */
    private complete(): void {
        this.step.set('success');
        const action = this.actionParam;
        let returnUrl = `/dashboard/settings/account/security/email?verify_backup=${encodeURIComponent(this.backupEmail)}`;

        if (action.startsWith('logout') || action.startsWith('revoke')) {
            const base = this._returnTo || (action.includes('device') ? '/dashboard/settings/security/devices' : '/dashboard/settings/security/sessions');
            returnUrl = `${base}?action=${encodeURIComponent(action)}&session_id=${encodeURIComponent(this._sessionId)}&is_all=${this._isAll}&is_current=${this._isCurrent}&verified=true`;
        }

        if (window.opener && !window.opener.closed) {
            try {
                window.opener.postMessage(
                    {
                        type: 'XENTRA_REAUTH_COMPLETE',
                        action: action || 'email_verify',
                        backupEmail: this.backupEmail,
                        sessionId: this._sessionId,
                        isAll: this._isAll,
                        isCurrent: this._isCurrent,
                    },
                    window.location.origin,
                );
                window.opener.focus();
            } catch (err) {
                console.warn('postMessage to opener failed:', err);
            }
            setTimeout(() => {
                try {
                    if (window.opener && !window.opener.closed) window.opener.focus();
                    window.close();
                } catch {
                    this._router.navigateByUrl(returnUrl);
                }
                // a tab that was not opened by a script cannot close itself
                setTimeout(() => this._router.navigateByUrl(returnUrl), 600);
            }, 400);
        } else {
            setTimeout(() => this._router.navigateByUrl(returnUrl), 400);
        }
    }

    /** "Use Passkey Instead": a passkey is a complete proof (it bypasses the second factor) */
    handlePasskeyAuth(): void {
        this.error.set(null);
        this.passkeyLoading.set(true);
        this._passkeys.confirm(this.email() || undefined).subscribe({
            next: () => {
                this.passkeyLoading.set(false);
                this.complete();
            },
            error: (err) => {
                this.passkeyLoading.set(false);
                const msg = String(err?.message || '').toLowerCase();
                if (err?.name === 'NotAllowedError' || msg.includes('cancel') || msg.includes('abort')) {
                    this.error.set('Passkey prompt was cancelled. You may try again or enter your password.');
                } else {
                    this.error.set(errorMessage(err, 'Passkey authentication failed.'));
                }
            },
        });
    }

    onPasswordChange(value: string): void {
        this.password.set(value);
        if (this.error()) this.error.set(null);
    }

    handlePasswordSubmit(e: Event): void {
        e.preventDefault();
        this.error.set(null);
        const password = this.password().trim();
        if (!password) {
            this.error.set('Please enter your account password.');
            this.passwordInput?.focus();
            return;
        }
        this.loading.set(true);
        this._security.reauthPassword(password).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || 'Incorrect password. Please try again.');
                    return;
                }
                if (res.mfaRequired) {
                    this.step.set('mfa');
                    setTimeout(() => this.focusBox(0), 150);
                    return;
                }
                this.complete();
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(errorMessage(err, 'An error occurred during authentication.'));
            },
        });
    }

    private focusBox(i: number): void {
        this.totpBoxes?.get(i)?.nativeElement.focus();
    }

    private syncBoxes(): void {
        this.totpBoxes?.forEach((ref, i) => {
            if (ref.nativeElement.value !== this.totpOtp()[i]) ref.nativeElement.value = this.totpOtp()[i];
        });
    }

    handleTotpChange(index: number, val: string): void {
        if (this.error()) this.error.set(null);
        const clean = val.replace(/\D/g, '');

        if (clean.length > 1) {
            const chars = clean.slice(0, 6).split('');
            const updated = [...this.totpOtp()];
            chars.forEach((c, i) => {
                if (index + i < 6) updated[index + i] = c;
            });
            this.totpOtp.set(updated);
            this.syncBoxes();
            this.focusBox(Math.min(index + chars.length, 5));
            return;
        }

        const updated = [...this.totpOtp()];
        updated[index] = clean;
        this.totpOtp.set(updated);
        this.syncBoxes();
        if (clean !== '' && index < 5) this.focusBox(index + 1);
    }

    handleTotpKeyDown(index: number, e: KeyboardEvent): void {
        if (e.key === 'Backspace' && !this.totpOtp()[index] && index > 0) this.focusBox(index - 1);
    }

    handleMfaSubmit(e: Event): void {
        e.preventDefault();
        const token = this.totpOtp().join('').trim();
        if (token.length < 6) {
            this.error.set('Please enter the complete 6-digit authentication code.');
            return;
        }
        this.verifyMfa({ code: token }, 'Failed to verify two-factor code.');
    }

    handleVerifyRecoveryKey(e: Event): void {
        e.preventDefault();
        const clean = normalizeRecoveryCode(this.recoveryCode());
        if (!clean || !RECOVERY_KEY.test(clean)) {
            this.error.set('Please enter your 8-character recovery key (e.g. XXXX-XXXX).');
            return;
        }
        this.verifyMfa({ recoveryKey: clean }, 'Failed to verify recovery key.');
    }

    private verifyMfa(input: { code?: string; recoveryKey?: string }, fallback: string): void {
        this.loading.set(true);
        this.error.set(null);
        this._security.reauthMfa(input).subscribe({
            next: (res) => {
                this.loading.set(false);
                if (!res.success) {
                    this.error.set(res.message || fallback);
                    return;
                }
                this.complete();
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(errorMessage(err, fallback));
            },
        });
    }

    onRecoveryInput(value: string): void {
        if (this.error()) this.error.set(null);
        this.recoveryCode.set(normalizeRecoveryCode(value));
    }

    setMfaMode(mode: 'totp' | 'recovery'): void {
        this.error.set(null);
        this.mfaMode.set(mode);
        if (mode === 'totp') setTimeout(() => this.focusBox(0), 100);
    }
}
