import { Component, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import {
    DEFAULT_PHONE_COUNTRY_CODE,
    PhoneCountry,
    findPhoneCountry,
    parseMobile,
    phoneLengthLabel,
} from 'app/shared/data/phone-countries';
import { InputComponent } from 'app/shared/ui/input/input.component';
import { PhoneInputComponent } from 'app/shared/ui/phone-input/phone-input.component';
import { YearCalendarComponent } from 'app/shared/ui/year-calendar/year-calendar.component';
import { OnboardingState, SetupAccountService } from '../setup-account.service';

const SECTORS = [
    'Information Technology (IT)', 'Construction', 'Manufacturing', 'Marine & Shipyard',
    'Process / Chemical', 'Financial Services', 'Banking', 'Insurance', 'Real Estate',
    'Professional Services', 'Consulting', 'Accounting & Auditing', 'Legal Services',
    'Healthcare & Medical', 'Pharmaceuticals & Biotechnology', 'Education', 'Retail',
    'Wholesale & Distribution', 'Transportation & Logistics', 'Food & Beverage (F&B)',
    'Hospitality & Tourism', 'Entertainment & Media', 'Telecommunications', 'Engineering',
    'Architecture', 'Security Services', 'Cleaning Services', 'Facilities Management',
    'Agriculture & Food Production', 'Energy & Utilities', 'Oil & Gas', 'Automotive',
    'Aviation', 'Shipping & Maritime', 'E-Commerce', 'Digital & Software Services',
    'Research & Development', 'Non-Profit / Charity', 'Government / Public Sector', 'Other',
];

/** Port of old_hrms setup-account/SetupCompanyClient.tsx (step 1 - Company Details). */
@Component({
    selector: 'app-setup-company',
    standalone: true,
    imports: [FormsModule, ButtonComponent, InputComponent, PhoneInputComponent, YearCalendarComponent],
    templateUrl: './company.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupCompanyComponent implements OnInit {
    private readonly _router = inject(Router);
    private readonly _route = inject(ActivatedRoute);
    private readonly _setup = inject(SetupAccountService);

    @ViewChild('dropdownRef') dropdownRef?: ElementRef<HTMLDivElement>;
    @ViewChild('calendarRef') calendarRef?: ElementRef<HTMLDivElement>;

    error: string | null = null;
    isPending = false;

    companyName = '';
    legalName = '';
    mobileNo = '';

    // mobile number: country picker (flag + dial code) and the digits allowed for the selected country
    phoneCountry: PhoneCountry = findPhoneCountry(DEFAULT_PHONE_COUNTRY_CODE);

    // custom sector dropdown
    sectorQuery = '';
    isSectorDropdownOpen = false;
    isSectorManual = false;

    // custom calendar
    isCalendarOpen = false;
    foundedDate: Date | null = null;

    /** first step: Back returns to the login page (the session is signed out; progress resumes on the next sign-in) */
    back(): void {
        this._setup.backToLogin();
    }

    ngOnInit(): void {
        if (this._route.snapshot.queryParamMap.get('notice') === 'company-required') {
            this.error = 'Please complete Company Details first. Upload Profile Pic opens once your company is saved.';
        }
        this._setup.getState().subscribe((state) => this._hydrate(state));
    }

    private _hydrate(state: OnboardingState | null): void {
        const company = state?.company;
        this.companyName = company?.name || '';
        this.legalName = company?.legal_name || '';
        const parsed = parseMobile(company?.mobile);
        this.phoneCountry = parsed.country;
        this.mobileNo = parsed.number.slice(0, parsed.country.max);
        this.sectorQuery = company?.sector || '';
        this.foundedDate = company?.founded_date ? new Date(company.founded_date) : null;
    }

    @HostListener('document:mousedown', ['$event'])
    onDocumentMouseDown(event: MouseEvent): void {
        const target = event.target as Node;
        if (this.dropdownRef && !this.dropdownRef.nativeElement.contains(target)) {
            this.isSectorDropdownOpen = false;
        }
        if (this.calendarRef && !this.calendarRef.nativeElement.contains(target)) {
            this.isCalendarOpen = false;
        }
    }

    get filteredSectors(): string[] {
        return SECTORS.filter((s) => s.toLowerCase().includes(this.sectorQuery.toLowerCase()));
    }

    onSectorInput(value: string): void {
        this.sectorQuery = value;
        if (!this.isSectorManual) {
            this.isSectorDropdownOpen = true;
        }
    }

    onSectorFocus(): void {
        if (!this.isSectorManual) {
            this.isSectorDropdownOpen = true;
        }
    }

    onSectorRightIconClick(): void {
        if (this.isSectorManual) {
            this.isSectorManual = false;
            this.sectorQuery = '';
        } else {
            this.isSectorDropdownOpen = !this.isSectorDropdownOpen;
        }
    }

    selectSector(sector: string): void {
        if (sector === 'Other') {
            this.isSectorManual = true;
            this.sectorQuery = ''; // clear query for manual entry
        } else {
            this.sectorQuery = sector;
        }
        this.isSectorDropdownOpen = false;
    }

    get foundedDateLabel(): string {
        return this.foundedDate
            ? this.foundedDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
            : '';
    }

    onDateSelected(date: Date | undefined): void {
        this.foundedDate = date ?? null;
        if (date) {
            this.isCalendarOpen = false;
        }
    }

    submit(): void {
        this.error = null;
        const companyName = this.companyName.trim();
        const legalName = this.legalName.trim();

        if (!companyName) {
            this.error = 'Company Name is required';
            return;
        }
        if (!legalName) {
            this.error = 'Legal Company Name is required';
            return;
        }
        if (!this.sectorQuery.trim()) {
            this.error = 'Please select or enter a Company Sector';
            return;
        }
        if (!this.mobileNo.trim()) {
            this.error = 'Mobile number is required';
            return;
        }
        if (this.mobileNo.length < this.phoneCountry.min) {
            this.error = `Mobile number must be ${phoneLengthLabel(this.phoneCountry)} for ${this.phoneCountry.name}`;
            return;
        }

        let founded: string | null = null;
        if (this.foundedDate) {
            // YYYY-MM-DD in local time (old: shift by the timezone offset, then toISOString)
            const offset = this.foundedDate.getTimezoneOffset();
            founded = new Date(this.foundedDate.getTime() - offset * 60 * 1000).toISOString().split('T')[0];
        }

        this.isPending = true;
        this._setup
            .completeOnboarding({
                companyName,
                legalName,
                sector: this.sectorQuery,
                mobile: `${this.phoneCountry.dial} ${this.mobileNo}`,
                foundedDate: founded,
            })
            .subscribe((result) => {
                this.isPending = false;
                if (result.error) {
                    this.error = result.error;
                } else {
                    void this._router.navigateByUrl('/setup-account/personal-details');
                }
            });
    }
}
