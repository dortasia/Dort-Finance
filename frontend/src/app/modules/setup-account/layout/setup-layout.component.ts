import { Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { filter } from 'rxjs/operators';
import { SetupAccountService } from '../setup-account.service';
import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { TermsContentComponent } from 'app/shared/components/terms-content/terms-content.component';

interface SidebarStep {
    id: string;
    label: string;
    icon: string;
    path: string;
}

/**
 * Frame of the setup-account wizard: step list on the left, white card with logo, "Current Phase (Phase n)",
 * the step content (router outlet) and the footer. old_hrms repeated this markup in each of the six step pages.
 */
@Component({
    selector: 'app-setup-layout',
    standalone: true,
    imports: [RouterOutlet, IconComponent, TermsContentComponent, LegalDialogsComponent],
    templateUrl: './setup-layout.component.html',
    styleUrls: ['../setup.styles.scss'],
})
export class SetupLayoutComponent {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);

    readonly steps: SidebarStep[] = [
        { id: 'company', label: 'Company Details', icon: 'Building03Icon', path: '/setup-account' },
        { id: 'personal', label: 'Personal Details', icon: 'UserIcon', path: '/setup-account/personal-details' },
        { id: 'employees', label: 'Employees', icon: 'UserGroupIcon', path: '/setup-account/employees' },
        { id: 'social', label: 'Social Media', icon: 'Link01Icon', path: '/setup-account/social-media' },
        { id: 'upload', label: 'Upload Profile Pic', icon: 'Image01Icon', path: '/setup-account/upload-profile-pic' },
        { id: 'terms', label: 'Terms & Conditions', icon: 'File01Icon', path: '/setup-account/terms' },
    ];

    /** index of the step that is open (drives the highlighted entry and the phase number) */
    readonly activeIndex = signal(this._indexOf(this._router.url));

    constructor() {
        this._router.events
            .pipe(
                filter((e): e is NavigationEnd => e instanceof NavigationEnd),
                takeUntilDestroyed(inject(DestroyRef))
            )
            .subscribe((e) => this.activeIndex.set(this._indexOf(e.urlAfterRedirects)));
    }

    /** footer "Terms & Conditions": read-only popup with the terms text only (no wizard step, no checkbox) */
    readonly termsOpen = signal(false);

    openTerms(event: Event): void {
        event.preventDefault();
        this.termsOpen.set(true);
    }

    /** footer "Support": popup with the support contact details */
    readonly supportOpen = signal(false);

    openSupport(event: Event): void {
        event.preventDefault();
        this.supportOpen.set(true);
    }

    @HostListener('document:keydown.escape')
    closeTerms(): void {
        this.termsOpen.set(false);
    }

    /** sidebar "Back to Login": available on every step */
    backToLogin(): void {
        this._setup.backToLogin();
    }

    go(path: string): void {
        void this._router.navigateByUrl(path);
    }

    private _indexOf(url: string): number {
        const path = url.split('?')[0].split('#')[0].replace(/\/+$/, '');
        const i = this.steps.findIndex((s) => s.path === path);
        return i < 0 ? 0 : i;
    }
}
