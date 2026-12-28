import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    ViewChild,
    forwardRef,
    input,
    output,
    signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from '../icon/icon.component';

let nextId = 0;

/**
 * Input (old_hrms components/ui/input).
 *
 *   <app-input label="Email" type="email" leftIcon="Mail01Icon" [(ngModel)]="email" [error]="emailError" />
 *
 * leftIcon / rightIcon take a Hugeicons name (old_hrms passed <Mail01Icon size={18} /> elements).
 */
@Component({
    selector: 'app-input',
    standalone: true,
    imports: [IconComponent],
    templateUrl: './input.component.html',
    styleUrls: ['./input.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => InputComponent),
            multi: true,
        },
    ],
})
export class InputComponent implements ControlValueAccessor {
    readonly label = input<string | undefined>(undefined);
    readonly error = input<string | undefined | null>(undefined);
    readonly hint = input<string | undefined>(undefined);
    readonly leftIcon = input<string | undefined>(undefined);
    /** Text shown in the left slot instead of an icon (old_hrms passed a <span>+65</span> as leftIcon). */
    readonly leftText = input<string | undefined>(undefined);
    /** Small image (e.g. a country flag) shown in the left slot (old_hrms passed an <img> as leftIcon). */
    readonly leftImage = input<string | undefined>(undefined);
    readonly leftImageAlt = input<string>('');
    readonly rightIcon = input<string | undefined>(undefined);
    readonly iconSize = input<number>(18);
    readonly rightIconAriaLabel = input<string | undefined>(undefined);
    readonly showRightIconOnHoverOnly = input<boolean>(false);

    readonly type = input<string>('text');
    readonly name = input<string | undefined>(undefined);
    readonly placeholder = input<string>('');
    readonly autocomplete = input<string | undefined>(undefined);
    readonly inputmode = input<string | undefined>(undefined);
    readonly maxlength = input<number | string | undefined>(undefined);
    readonly required = input<boolean>(false);
    /** Opt-in: shows a red * after the label (only where a screen marks its mandatory fields that way). */
    readonly requiredMark = input<boolean>(false);
    /** Plain disabled flag (old: <Input disabled>). With ngModel / forms the control state is used as well. */
    readonly disabledInput = input<boolean>(false, { alias: 'disabled' });
    readonly readonly = input<boolean>(false);
    /** Marks a field that cannot be changed (read-only view): grey background, same grey as the active Settings menu item. */
    readonly locked = input<boolean>(false);
    readonly autofocus = input<boolean>(false);
    readonly inputId = input<string | undefined>(undefined);
    readonly inputClass = input<string>('');

    /** Fires when the right-hand icon button is clicked (e.g. show / hide password). */
    readonly rightIconClick = output<void>();
    readonly blurred = output<FocusEvent>();
    readonly focused = output<FocusEvent>();
    readonly keyDown = output<KeyboardEvent>();
    readonly pasted = output<ClipboardEvent>();
    readonly clicked = output<MouseEvent>();

    @ViewChild('field', { static: true }) fieldRef!: ElementRef<HTMLInputElement>;

    readonly generatedId = `app-input-${nextId++}`;
    readonly value = signal<string>('');
    readonly isDisabled = signal<boolean>(false);

    private _onChange: (v: string) => void = () => {};
    private _onTouched: () => void = () => {};

    get id(): string {
        return this.inputId() ?? this.generatedId;
    }

    focus(): void {
        this.fieldRef.nativeElement.focus();
    }

    select(): void {
        this.fieldRef.nativeElement.select();
    }

    onInput(e: Event): void {
        const v = (e.target as HTMLInputElement).value;
        this.value.set(v);
        this._onChange(v);
    }

    onBlur(e: FocusEvent): void {
        this._onTouched();
        this.blurred.emit(e);
    }

    writeValue(v: string | null): void {
        this.value.set(v ?? '');
        // also reset the DOM right away: a rejected keystroke (e.g. non-digit) must disappear immediately,
        // even when the bound value did not change (React: controlled input)
        if (this.fieldRef) {
            this.fieldRef.nativeElement.value = v ?? '';
        }
    }

    registerOnChange(fn: (v: string) => void): void {
        this._onChange = fn;
    }

    registerOnTouched(fn: () => void): void {
        this._onTouched = fn;
    }

    setDisabledState(isDisabled: boolean): void {
        this.isDisabled.set(isDisabled);
    }
}
