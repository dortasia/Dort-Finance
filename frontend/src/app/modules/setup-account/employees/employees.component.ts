import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { InputComponent } from 'app/shared/ui/input/input.component';
import { SetupAccountService } from '../setup-account.service';

const EMPLOYEE_TIERS = [
    { id: '10-25', label: '10-25', icon: 'UserMultiple02Icon' },
    { id: '25-50', label: '25-50', icon: 'UserGroupIcon' },
    { id: '50-100', label: '50-100', icon: 'Building03Icon' },
];

/** Port of old_hrms setup-account/employees/EmployeesClient.tsx (step 3 - Employees). */
@Component({
    selector: 'app-setup-employees',
    standalone: true,
    imports: [FormsModule, ButtonComponent, InputComponent, IconComponent],
    templateUrl: './employees.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupEmployeesComponent implements OnInit {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);

    readonly tiers = EMPLOYEE_TIERS;

    selectedTier: string | null = null;
    showManualInput = false;
    manualCount = '';
    isPending = false;
    error: string | null = null;

    ngOnInit(): void {
        this._setup.getState().subscribe((state) => {
            const rawCount = state?.company?.employee_count;
            let initialCount = rawCount !== undefined && rawCount !== null ? rawCount.toString() : '';

            // a stored 10 / 25 / 50 (or the range itself) selects the matching card
            let initialTier: string | null = null;
            if (initialCount === '10' || initialCount === '10-25') {
                initialTier = '10-25';
                initialCount = '10-25';
            } else if (initialCount === '25' || initialCount === '25-50') {
                initialTier = '25-50';
                initialCount = '25-50';
            } else if (initialCount === '50' || initialCount === '50-100') {
                initialTier = '50-100';
                initialCount = '50-100';
            }

            const manual = !initialTier && !!initialCount;
            this.selectedTier = initialTier;
            this.showManualInput = manual;
            this.manualCount = manual ? initialCount : '';
        });
    }

    go(path: string): void {
        void this._router.navigateByUrl(path);
    }

    useManual(): void {
        this.showManualInput = true;
        this.selectedTier = null;
    }

    usePresets(): void {
        this.showManualInput = false;
        this.manualCount = '';
    }

    get canContinue(): boolean {
        return !!(this.selectedTier || this.manualCount) && !this.isPending;
    }

    next(): void {
        this.error = null;
        const count = this.selectedTier || this.manualCount;
        if (!count) {
            this.error = 'Please provide employee strength';
            return;
        }
        this.isPending = true;
        this._setup.saveCompanyEmployees(count).subscribe((res) => {
            this.isPending = false;
            if (res.error) {
                this.error = res.error;
            } else {
                this.go('/setup-account/social-media');
            }
        });
    }
}
