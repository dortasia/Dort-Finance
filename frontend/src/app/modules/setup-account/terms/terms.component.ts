import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { SetupAccountService } from '../setup-account.service';
import { TermsContentComponent } from 'app/shared/components/terms-content/terms-content.component';

/** Port of old_hrms setup-account/terms/TermsClient.tsx (step 6 - Terms & Conditions). */
@Component({
    selector: 'app-setup-terms',
    standalone: true,
    imports: [FormsModule, ButtonComponent, TermsContentComponent],
    templateUrl: './terms.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupTermsComponent {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);
    private readonly _auth = inject(AuthService);

    error: string | null = null;
    isPending = false;
    agreed = false;

    onAgreedChange(checked: boolean): void {
        this.agreed = checked;
        if (checked) {
            this.error = null;
        }
    }

    back(): void {
        void this._router.navigateByUrl('/setup-account/upload-profile-pic');
    }

    submit(): void {
        this.error = null;

        if (!this.agreed) {
            this.error = 'You must agree to the terms and conditions to proceed.';
            return;
        }

        this.isPending = true;
        this._setup.completeOnboardingSetup().subscribe({
            next: (result) => {
                if (result.error) {
                    this.isPending = false;
                    this.error = result.error;
                } else if (result.success) {
                    // the user is onboarded now: refresh the cached profile before the dashboard guard asks again
                    this._auth.me(true).subscribe({
                        next: () => void this._router.navigateByUrl('/dashboard'),
                        error: () => void this._router.navigateByUrl('/dashboard'),
                    });
                }
            },
            error: (err: unknown) => {
                this.isPending = false;
                this.error = err instanceof Error ? err.message : 'An unexpected error occurred.';
            },
        });
    }
}
