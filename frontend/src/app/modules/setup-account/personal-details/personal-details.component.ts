import { Component, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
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

const DESIGNATIONS = [
    'Founder / Co-Founder',
    'Chief Executive Officer (CEO)',
    'Chief Operating Officer (COO)',
    'Chief Financial Officer (CFO)',
    'Chief Technology Officer (CTO)',
    'Managing Director',
    'Director',
    'Human Resources Director',
    'HR Manager',
    'HR Executive / Generalist',
    'Operations Manager',
    'Finance & Accounts Manager',
    'Product Manager',
    'Marketing Manager',
    'Sales Manager',
    'Software Engineer',
    'Office Administrator',
    'Consultant / Advisor',
    'Other',
];

interface Nationality {
    label: string;
    code: string;
}

const NATIONALITIES: Nationality[] = [
    { label: 'Afghan', code: 'AF' }, { label: 'American', code: 'US' }, { label: 'Armenian', code: 'AM' },
    { label: 'Australian', code: 'AU' }, { label: 'Austrian', code: 'AT' }, { label: 'Azerbaijani', code: 'AZ' },
    { label: 'Bahraini', code: 'BH' }, { label: 'Bangladeshi', code: 'BD' }, { label: 'Belgian', code: 'BE' },
    { label: 'Bhutanese', code: 'BT' }, { label: 'Brazilian', code: 'BR' }, { label: 'British', code: 'GB' },
    { label: 'Bruneian', code: 'BN' }, { label: 'Burmese', code: 'MM' }, { label: 'Cambodian', code: 'KH' },
    { label: 'Canadian', code: 'CA' }, { label: 'Chinese', code: 'CN' }, { label: 'Cypriot', code: 'CY' },
    { label: 'Danish', code: 'DK' }, { label: 'Dutch', code: 'NL' }, { label: 'Emirati', code: 'AE' },
    { label: 'Filipino', code: 'PH' }, { label: 'Finnish', code: 'FI' }, { label: 'French', code: 'FR' },
    { label: 'Georgian', code: 'GE' }, { label: 'German', code: 'DE' }, { label: 'Greek', code: 'GR' },
    { label: 'Hong Konger', code: 'HK' }, { label: 'Indian', code: 'IN' }, { label: 'Indonesian', code: 'ID' },
    { label: 'Iranian', code: 'IR' }, { label: 'Iraqi', code: 'IQ' }, { label: 'Irish', code: 'IE' },
    { label: 'Israeli', code: 'IL' }, { label: 'Italian', code: 'IT' }, { label: 'Japanese', code: 'JP' },
    { label: 'Jordanian', code: 'JO' }, { label: 'Kazakhstani', code: 'KZ' }, { label: 'Kuwaiti', code: 'KW' },
    { label: 'Kyrgyz', code: 'KG' }, { label: 'Laotian', code: 'LA' }, { label: 'Lebanese', code: 'LB' },
    { label: 'Macanese', code: 'MO' }, { label: 'Malaysian', code: 'MY' }, { label: 'Maldivian', code: 'MV' },
    { label: 'Mexican', code: 'MX' }, { label: 'Mongolian', code: 'MN' }, { label: 'Nepalese', code: 'NP' },
    { label: 'New Zealander', code: 'NZ' }, { label: 'North Korean', code: 'KP' }, { label: 'Norwegian', code: 'NO' },
    { label: 'Omani', code: 'OM' }, { label: 'Pakistani', code: 'PK' }, { label: 'Palestinian', code: 'PS' },
    { label: 'Polish', code: 'PL' }, { label: 'Portuguese', code: 'PT' }, { label: 'Qatari', code: 'QA' },
    { label: 'Russian', code: 'RU' }, { label: 'Saudi', code: 'SA' }, { label: 'Singaporean', code: 'SG' },
    { label: 'South African', code: 'ZA' }, { label: 'South Korean', code: 'KR' }, { label: 'Spanish', code: 'ES' },
    { label: 'Sri Lankan', code: 'LK' }, { label: 'Swedish', code: 'SE' }, { label: 'Swiss', code: 'CH' },
    { label: 'Syrian', code: 'SY' }, { label: 'Taiwanese', code: 'TW' }, { label: 'Tajik', code: 'TJ' },
    { label: 'Thai', code: 'TH' }, { label: 'Timorese', code: 'TL' }, { label: 'Turkish', code: 'TR' },
    { label: 'Turkmen', code: 'TM' }, { label: 'Uzbek', code: 'UZ' }, { label: 'Vietnamese', code: 'VN' },
    { label: 'Yemeni', code: 'YE' },
];

const DRAFT_STORAGE_KEY = 'xentra_draft_personal_details';

interface Draft {
    firstName?: string;
    lastName?: string;
    designationQuery?: string;
    isDesignationManual?: boolean;
    nationalityQuery?: string;
    selectedNationality?: Nationality | null;
    mobileNo?: string;
    phoneCountryCode?: string;
    dob?: string | null;
}

/** Port of old_hrms setup-account/personal-details/PersonalDetailsClient.tsx (step 2 - Personal Details). */
@Component({
    selector: 'app-setup-personal-details',
    standalone: true,
    imports: [FormsModule, ButtonComponent, InputComponent, PhoneInputComponent, YearCalendarComponent],
    templateUrl: './personal-details.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupPersonalDetailsComponent implements OnInit {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);

    @ViewChild('designationRef') designationRef?: ElementRef<HTMLDivElement>;
    @ViewChild('nationalityRef') nationalityRef?: ElementRef<HTMLDivElement>;
    @ViewChild('calendarRef') calendarRef?: ElementRef<HTMLDivElement>;

    readonly nationalities = NATIONALITIES;

    error: string | null = null;
    isPending = false;

    firstName = '';
    lastName = '';

    designationQuery = '';
    isDesignationDropdownOpen = false;
    isDesignationManual = false;

    nationalityQuery = '';
    selectedNationality: Nationality | null = null;
    isNationalityDropdownOpen = false;

    // mobile number: country (flag + dial code) and the digits of the national number
    phoneCountry: PhoneCountry = findPhoneCountry(DEFAULT_PHONE_COUNTRY_CODE);
    mobileNo = '';

    isCalendarOpen = false;
    dob: Date | null = null;

    /** the date of birth must be at least 18 years ago */
    readonly maxDob = new Date(new Date().setFullYear(new Date().getFullYear() - 18));

    private _ready = false;

    ngOnInit(): void {
        this._setup.getState().subscribe((state) => {
            this._hydrate(state);
            this._ready = true;
        });
    }

    private _readDraft(): Draft | null {
        try {
            const saved = sessionStorage.getItem(DRAFT_STORAGE_KEY);
            return saved ? (JSON.parse(saved) as Draft) : null;
        } catch {
            return null;
        }
    }

    /** same precedence as the old page: draft -> profile first/last name -> full name of profile / user metadata */
    private _hydrate(state: OnboardingState | null): void {
        const draft = this._readDraft();
        const profile = state?.profile;

        if (draft?.firstName || draft?.lastName) {
            this.firstName = draft.firstName || '';
            this.lastName = draft.lastName || '';
        } else if (profile?.first_name || profile?.last_name) {
            this.firstName = profile.first_name || '';
            this.lastName = profile.last_name || '';
        } else {
            const fullName = (profile?.full_name ||
                (state?.user_metadata?.['full_name'] as string | undefined) ||
                (state?.user_metadata?.['name'] as string | undefined) ||
                '') as string;
            if (fullName) {
                const parts = fullName.trim().split(' ');
                this.firstName = parts[0] || '';
                this.lastName = parts.slice(1).join(' ') || '';
            }
        }

        this.designationQuery = draft?.designationQuery ?? profile?.designation ?? '';
        this.isDesignationManual = draft?.isDesignationManual ?? false;

        this.nationalityQuery = draft?.nationalityQuery ?? profile?.nationality ?? '';
        if (draft?.selectedNationality) {
            this.selectedNationality = draft.selectedNationality;
        } else if (profile?.nationality) {
            this.selectedNationality =
                NATIONALITIES.find((n) => n.label === profile.nationality) || { label: profile.nationality, code: '' };
        }

        if (draft?.mobileNo !== undefined) {
            this.phoneCountry = findPhoneCountry(draft.phoneCountryCode ?? DEFAULT_PHONE_COUNTRY_CODE);
            this.mobileNo = draft.mobileNo.slice(0, this.phoneCountry.max);
        } else {
            const parsed = parseMobile(profile?.mobile);
            this.phoneCountry = parsed.country;
            this.mobileNo = parsed.number.slice(0, parsed.country.max);
        }

        if (draft?.dob) {
            this.dob = new Date(draft.dob);
        } else if (profile?.date_of_birth) {
            this.dob = new Date(profile.date_of_birth);
        }
    }

    /** persist unsaved form state in the tab-scoped sessionStorage (old: useEffect on every change) */
    private _saveDraft(): void {
        if (!this._ready) {
            return;
        }
        try {
            const draft: Draft = {
                firstName: this.firstName,
                lastName: this.lastName,
                designationQuery: this.designationQuery,
                isDesignationManual: this.isDesignationManual,
                nationalityQuery: this.nationalityQuery,
                selectedNationality: this.selectedNationality,
                mobileNo: this.mobileNo,
                phoneCountryCode: this.phoneCountry.code,
                dob: this.dob ? this.dob.toISOString() : null,
            };
            sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
        } catch (err) {
            console.error('Failed to save draft to sessionStorage:', err);
        }
    }

    @HostListener('document:mousedown', ['$event'])
    onDocumentMouseDown(event: MouseEvent): void {
        const target = event.target as Node;
        if (this.designationRef && !this.designationRef.nativeElement.contains(target)) {
            this.isDesignationDropdownOpen = false;
        }
        if (this.nationalityRef && !this.nationalityRef.nativeElement.contains(target)) {
            this.isNationalityDropdownOpen = false;
        }
        if (this.calendarRef && !this.calendarRef.nativeElement.contains(target)) {
            this.isCalendarOpen = false;
        }
    }

    // --- field handlers (each one also refreshes the draft) ---------------------------------------
    onFirstName(v: string): void {
        this.firstName = v;
        this._saveDraft();
    }

    onLastName(v: string): void {
        this.lastName = v;
        this._saveDraft();
    }

    get filteredDesignations(): string[] {
        if (!this.designationQuery.trim()) {
            return DESIGNATIONS;
        }
        return DESIGNATIONS.filter((d) => d.toLowerCase().includes(this.designationQuery.toLowerCase()));
    }

    get filteredNationalities(): Nationality[] {
        if (!this.nationalityQuery.trim()) {
            return NATIONALITIES;
        }
        return NATIONALITIES.filter((n) => n.label.toLowerCase().includes(this.nationalityQuery.toLowerCase()));
    }

    onDesignationInput(v: string): void {
        this.designationQuery = v;
        if (!this.isDesignationManual) {
            this.isDesignationDropdownOpen = true;
        }
        this._saveDraft();
    }

    onDesignationFocus(): void {
        if (!this.isDesignationManual) {
            this.isDesignationDropdownOpen = true;
        }
    }

    onDesignationRightIconClick(): void {
        if (this.isDesignationManual) {
            this.isDesignationManual = false;
            this.designationQuery = '';
        } else {
            this.isDesignationDropdownOpen = !this.isDesignationDropdownOpen;
        }
        this._saveDraft();
    }

    selectDesignation(designation: string): void {
        if (designation === 'Other') {
            this.isDesignationManual = true;
            this.designationQuery = '';
        } else {
            this.designationQuery = designation;
        }
        this.isDesignationDropdownOpen = false;
        this._saveDraft();
    }

    onNationalityInput(v: string): void {
        this.nationalityQuery = v;
        this.isNationalityDropdownOpen = true;
        this._saveDraft();
    }

    onNationalityRightIconClick(): void {
        if (this.nationalityQuery) {
            this.clearNationality();
        } else {
            this.isNationalityDropdownOpen = !this.isNationalityDropdownOpen;
        }
    }

    selectNationality(item: Nationality): void {
        this.selectedNationality = item;
        this.nationalityQuery = item.label;
        this.isNationalityDropdownOpen = false;
        this._saveDraft();
    }

    clearNationality(): void {
        this.selectedNationality = null;
        this.nationalityQuery = '';
        this.isNationalityDropdownOpen = false;
        this._saveDraft();
    }

    flagUrl(n: Nationality): string {
        return `https://flagcdn.com/w40/${n.code.toLowerCase()}.png`;
    }

    onPhoneCountryChange(country: PhoneCountry): void {
        this.phoneCountry = country;
        this._saveDraft();
    }

    /** digits only, at most the maximum of the selected country (enforced by app-phone-input) */
    onMobileNumberChange(value: string): void {
        this.mobileNo = value;
        this._saveDraft();
    }

    get dobLabel(): string {
        return this.dob ? this.dob.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
    }

    onDateSelected(date: Date | undefined): void {
        this.dob = date ?? null;
        if (date) {
            this.isCalendarOpen = false;
        }
        this._saveDraft();
    }

    back(): void {
        void this._router.navigateByUrl('/setup-account');
    }

    submit(): void {
        this.error = null;

        if (!this.firstName.trim()) {
            this.error = 'First Name is required';
            return;
        }
        if (!this.designationQuery.trim()) {
            this.error = 'Please select or enter your Designation';
            return;
        }
        const nat = this.selectedNationality?.label || this.nationalityQuery;
        if (!nat.trim()) {
            this.error = 'Please select a Nationality';
            return;
        }
        if (this.mobileNo && this.mobileNo.length < this.phoneCountry.min) {
            this.error = `Mobile number must be ${phoneLengthLabel(this.phoneCountry)} for ${this.phoneCountry.name}`;
            return;
        }
        if (!this.dob) {
            this.error = 'Date of Birth is required';
            return;
        }

        const offset = this.dob.getTimezoneOffset();
        const dobString = new Date(this.dob.getTime() - offset * 60 * 1000).toISOString().split('T')[0];

        this.isPending = true;
        this._setup
            .savePersonalDetails({
                firstName: this.firstName,
                lastName: this.lastName || null,
                designation: this.designationQuery || null,
                nationality: nat || null,
                mobile: this.mobileNo.trim() ? `${this.phoneCountry.dial} ${this.mobileNo}` : null,
                dateOfBirth: dobString,
            })
            .subscribe((result) => {
                this.isPending = false;
                if (result.error) {
                    this.error = result.error;
                    return;
                }
                // clear the draft after a successful submission
                sessionStorage.removeItem(DRAFT_STORAGE_KEY);
                void this._router.navigateByUrl('/setup-account/employees');
            });
    }
}
