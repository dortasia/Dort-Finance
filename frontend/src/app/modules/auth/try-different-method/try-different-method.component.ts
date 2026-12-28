import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { IconComponent } from 'app/shared/ui/icon/icon.component';

interface EnabledMethods {
    hasPasskeys: boolean;
    hasTotp: boolean;
    hasRecoveryCodes: boolean;
    hasMobile: boolean;
    hasBackupEmail: boolean;
    primaryEmail?: string;
    backupEmail?: string;
    loaded: boolean;
}

/**
 * Port of old_hrms src/app/(auth)/try-different-method/page.tsx: which other ways this account can sign in.
 * (The page's "recovery code -> new password" dialog can never be opened in old_hrms - nothing sets it open - so it is not ported.)
 */
@Component({
    selector: 'app-try-different-method',
    standalone: true,
    imports: [RouterLink, IconComponent, LegalDialogsComponent],
    templateUrl: './try-different-method.component.html',
    styleUrls: ['../auth.styles.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // header/main/footer must be direct flex children of the card (React page = fragment)
    host: { style: 'display: contents' },
})
export class TryDifferentMethodComponent implements OnInit {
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
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);

    private readonly _query = this._route.snapshot.queryParamMap;
    readonly emailParam = this._query.get('email') || '';
    readonly nextParam = this._query.get('next') || '';

    readonly recoveryEmail = signal(this.emailParam);
    readonly enabledMethods = signal<EnabledMethods>({
        hasPasskeys: false,
        hasTotp: false,
        hasRecoveryCodes: false,
        hasMobile: false,
        hasBackupEmail: false,
        loaded: false,
    });

    /** the e-mail code sign-in needs the account's e-mail (it is passed on to the login page) */
    readonly hasEmailCode = computed(() => this.enabledMethods().loaded && !!(this.recoveryEmail() || this.emailParam));

    readonly hasAnyMethod = computed(() => {
        const m = this.enabledMethods();
        return m.hasPasskeys || m.hasTotp || m.hasMobile || this.hasEmailCode();
    });

    ngOnInit(): void {
        const load = (email: string) => {
            if (!email) {
                this.enabledMethods.update((m) => ({ ...m, loaded: true }));
                return;
            }
            this._auth.mfaMethods(email).subscribe((methods) => {
                if (methods.primaryEmail) {
                    this.recoveryEmail.set(methods.primaryEmail);
                }
                this.enabledMethods.set({
                    hasPasskeys: methods.hasPasskeys,
                    hasTotp: methods.hasTotp,
                    hasRecoveryCodes: methods.hasRecoveryCodes || methods.hasTotp,
                    hasMobile: methods.hasMobile,
                    hasBackupEmail: !!methods.hasBackupEmail,
                    primaryEmail: methods.primaryEmail,
                    backupEmail: methods.backupEmail,
                    loaded: true,
                });
            });
        };
        if (this.emailParam) {
            load(this.emailParam);
        } else {
            // a signed-in user: their own account
            this._auth.me().subscribe((res) => {
                const email = res.user?.email || '';
                this.recoveryEmail.set(email);
                load(email);
            });
        }
    }

    /** the login page with the chosen method (and the e-mail / next target that were passed along) */
    paramsFor(method: string): Record<string, string> {
        const params: Record<string, string> = { method };
        const email = this.recoveryEmail() || this.emailParam;
        if (email) params['email'] = email;
        if (this.nextParam) params['next'] = this.nextParam;
        return params;
    }

    handleBack(): void {
        if (window.history.length > 1) {
            window.history.back();
        } else {
            this._router.navigateByUrl('/forgot-password');
        }
    }
}
