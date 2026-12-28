import { Component, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService, errorMessage } from 'app/core/auth/auth.service';
import { SocialAuthService } from 'app/core/auth/social-auth.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { InputComponent } from 'app/shared/ui/input/input.component';
import { isValidEmail } from 'app/shared/utils/validators';

/** Port of old_hrms src/app/(auth)/create-new-account/page.tsx */
@Component({
    selector: 'app-create-new-account',
    standalone: true,
    imports: [FormsModule, RouterLink, ButtonComponent, InputComponent, LegalDialogsComponent],
    templateUrl: './create-new-account.component.html',
    styleUrls: ['../auth.styles.scss'],
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class CreateNewAccountComponent implements OnInit {
    private readonly _auth = inject(AuthService);
    private readonly _router = inject(Router);
    private readonly _social = inject(SocialAuthService);

    fullName = '';
    email = '';
    password = '';
    confirmPassword = '';
    agreeTerms = false;

    // read-only popups of the terms link and the footer links
    termsOpen = false;
    supportOpen = false;

    showPassword = false;
    showConfirmPassword = false;

    error: string | null = null;
    emailError: string | null = null;
    loading = false;
    googleLoading = false;

    // Google button magnetic state
    googlePos = { x: 0, y: 0 };
    googlePressed = false;

    @ViewChild('fullNameInput') fullNameInput?: InputComponent;
    @ViewChild('emailInput') emailInput?: InputComponent;
    @ViewChild('passwordInput') passwordInput?: InputComponent;
    @ViewChild('confirmPasswordInput') confirmPasswordInput?: InputComponent;
    @ViewChild('googleBtn') googleBtn?: { nativeElement: HTMLButtonElement };

    openTerms(event: Event): void {
        event.preventDefault();
        this.termsOpen = true;
    }

    openSupport(event: Event): void {
        event.preventDefault();
        this.supportOpen = true;
    }

    ngOnInit(): void {
        // load Google's script + client id now, so the popup can open straight from the button click
        void this._social.prepare();
    }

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
                // second factor enrolled -> challenge first; otherwise the guards pick setup-account / dashboard
                if (res.mfaRequired) {
                    this._router.navigate(['/mfa-challenge'], {
                        queryParams: { email: res.user?.email ?? '', next: '/dashboard' },
                    });
                    return;
                }
                this._router.navigateByUrl('/dashboard');
            },
            error: (err) => {
                this.error = errorMessage(err, 'Could not initiate Google sign in. Please try again.');
                this.googleLoading = false;
            },
        });
    }

    handleXentraSignIn(): void {
        this.error = 'Xentra People sign-in is not configured yet. Please create an account with your email.';
    }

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

    onEnter(event: KeyboardEvent, next: () => void): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            next();
        }
    }

    focusEmail = () => this.emailInput?.focus();
    focusPassword = () => this.passwordInput?.focus();
    focusConfirmPassword = () => this.confirmPasswordInput?.focus();

    onEmailEnter(event: KeyboardEvent): void {
        if (event.key === 'Enter') {
            event.preventDefault();
            if (this.validateEmail(this.email)) {
                this.passwordInput?.focus();
            }
        }
    }

    handleSubmit(): void {
        this.error = null;

        if (!this.fullName.trim()) {
            this.error = 'Please enter your full name';
            this.fullNameInput?.focus();
            return;
        }
        if (!this.validateEmail(this.email)) {
            this.emailInput?.focus();
            return;
        }
        if (!this.password) {
            this.error = 'Please enter a password';
            this.passwordInput?.focus();
            return;
        }
        if (this.password.length < 6) {
            this.error = 'Password must be at least 6 characters';
            this.passwordInput?.focus();
            return;
        }
        if (this.password !== this.confirmPassword) {
            this.error = 'Passwords do not match';
            this.confirmPasswordInput?.focus();
            return;
        }
        if (!this.agreeTerms) {
            this.error = 'Please agree to the Dort Finance Terms to continue';
            return;
        }

        this.loading = true;
        this._auth.signup(this.fullName.trim(), this.email.trim(), this.password).subscribe({
            next: (res) => {
                if (!res.success) {
                    this.error = res.message ?? 'Could not create the account.';
                    this.loading = false;
                    return;
                }
                this._router.navigate(['/verify-otp'], { queryParams: { email: this.email, next: '/setup-account' } });
            },
            error: (err) => {
                this.error = errorMessage(err);
                this.loading = false;
            },
        });
    }
}
