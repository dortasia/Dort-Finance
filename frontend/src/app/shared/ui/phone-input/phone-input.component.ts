import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    HostListener,
    ViewChild,
    computed,
    inject,
    input,
    model,
    output,
    signal,
} from '@angular/core';
import {
    DEFAULT_PHONE_COUNTRY_CODE,
    PHONE_COUNTRIES,
    PhoneCountry,
    findPhoneCountry,
    flagUrl,
} from 'app/shared/data/phone-countries';
import { IconComponent } from '../icon/icon.component';

/**
 * Mobile number with country picker (flag + dial code). The number accepts digits only, at most as many as the
 * selected country allows (India 10, Singapore 8, ...).
 *
 *   <app-phone-input label="Mobile no" [(country)]="phoneCountry" [(number)]="mobileNo" [required]="true" />
 */
@Component({
    selector: 'app-phone-input',
    standalone: true,
    imports: [IconComponent],
    templateUrl: './phone-input.component.html',
    styleUrls: ['./phone-input.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneInputComponent {
    private readonly _host = inject(ElementRef<HTMLElement>);

    readonly label = input<string | undefined>(undefined);
    readonly inputId = input<string>('mobileNo');
    readonly placeholder = input<string>('Enter mobile number');
    readonly required = input<boolean>(false);
    readonly disabled = input<boolean>(false);
    /** validation message shown under the field (red border) */
    readonly error = input<string | undefined>(undefined);
    /** 38px variant for dense forms (the Edit Employee page); same design otherwise */
    readonly compact = input<boolean>(false);

    readonly country = model<PhoneCountry>(findPhoneCountry(DEFAULT_PHONE_COUNTRY_CODE));
    /** national number, digits only (without dial code) */
    readonly number = model<string>('');

    /** the number field lost focus (not named like the DOM event `blur`, which would fire twice) */
    readonly blurred = output<void>();

    @ViewChild('field', { static: true }) fieldRef!: ElementRef<HTMLInputElement>;

    readonly isOpen = signal(false);
    readonly query = signal('');
    readonly flagUrl = flagUrl;

    readonly filteredCountries = computed(() => {
        const q = this.query().trim().toLowerCase().replace(/^\+/, '');
        if (!q) {
            return PHONE_COUNTRIES;
        }
        return PHONE_COUNTRIES.filter(
            (p) => p.name.toLowerCase().includes(q) || p.dial.replace('+', '').startsWith(q) || p.code.toLowerCase() === q
        );
    });

    @HostListener('document:mousedown', ['$event'])
    onDocumentMouseDown(event: MouseEvent): void {
        if (!this._host.nativeElement.contains(event.target as Node)) {
            this.isOpen.set(false);
        }
    }

    toggle(): void {
        this.isOpen.update((v) => !v);
        this.query.set('');
    }

    select(country: PhoneCountry): void {
        this.country.set(country);
        this.number.update((n) => n.slice(0, country.max));
        this.isOpen.set(false);
        this.query.set('');
        setTimeout(() => this.fieldRef.nativeElement.focus());
    }

    onInput(event: Event): void {
        const field = event.target as HTMLInputElement;
        const val = field.value.replace(/\D/g, '').slice(0, this.country().max);
        this.number.set(val);
        // reset the DOM at once: a rejected keystroke must disappear even when the bound value did not change
        field.value = val;
    }

    onSearch(event: Event): void {
        this.query.set((event.target as HTMLInputElement).value);
    }
}
