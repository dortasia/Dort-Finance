import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    HostListener,
    computed,
    inject,
    input,
    signal,
} from '@angular/core';
import { DashRingComponent } from '../dash-ring/dash-ring.component';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * Button (old_hrms components/ui/button). Used as an attribute on a native <button>:
 *
 *   <button appButton type="submit" fullWidth pill [loading]="loading">Login</button>
 *
 * Keeps the "magnetic press" micro-interaction of the original.
 */
@Component({
    selector: 'button[appButton]',
    standalone: true,
    imports: [DashRingComponent],
    templateUrl: './button.component.html',
    styleUrls: ['./button.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class]': 'classNames()',
        '[disabled]': 'disabled() || loading()',
        '[attr.aria-disabled]': 'disabled() || loading()',
        '[style.transform]': 'transform()',
        '[style.transition]': 'transition()',
    },
})
export class ButtonComponent {
    readonly variant = input<ButtonVariant>('primary');
    readonly size = input<ButtonSize>('md');
    readonly loading = input<boolean>(false);
    readonly fullWidth = input<boolean, boolean | string>(false, { transform: coerceBool });
    readonly pill = input<boolean, boolean | string>(false, { transform: coerceBool });
    readonly disabled = input<boolean, boolean | string>(false, { transform: coerceBool });

    private readonly _el = inject<ElementRef<HTMLButtonElement>>(ElementRef);
    private readonly _position = signal({ x: 0, y: 0 });
    private readonly _pressed = signal(false);

    readonly classNames = computed(() =>
        [
            'btn',
            `btn--${this.variant()}`,
            this.size() !== 'md' ? `btn--${this.size()}` : '',
            this.fullWidth() ? 'btn--full' : '',
            this.pill() ? 'btn--pill' : '',
        ]
            .filter(Boolean)
            .join(' ')
    );

    readonly transform = computed(() => {
        const { x, y } = this._position();
        return `translate3d(${x}px, ${y}px, 0) scale(${this._pressed() ? 0.96 : 1})`;
    });

    readonly transition = computed(() => {
        const { x } = this._position();
        return x === 0 && !this._pressed()
            ? 'transform 0.35s cubic-bezier(0.25, 1, 0.5, 1), background-color 0.2s, color 0.2s'
            : 'transform 0.08s ease-out, background-color 0.2s, color 0.2s';
    });

    private _offset(e: MouseEvent): { x: number; y: number } {
        const { height, width, left, top } = this._el.nativeElement.getBoundingClientRect();
        return {
            x: (e.clientX - (left + width / 2)) * 0.14,
            y: (e.clientY - (top + height / 2)) * 0.14,
        };
    }

    @HostListener('mousemove', ['$event'])
    onMouseMove(e: MouseEvent): void {
        if (this.disabled() || this.loading() || !this._pressed()) return;
        this._position.set(this._offset(e));
    }

    @HostListener('mouseleave')
    onMouseLeave(): void {
        this._position.set({ x: 0, y: 0 });
        this._pressed.set(false);
    }

    @HostListener('mousedown', ['$event'])
    onMouseDown(e: MouseEvent): void {
        if (!this.disabled() && !this.loading()) {
            this._pressed.set(true);
            this._position.set(this._offset(e));
        }
    }

    @HostListener('mouseup')
    onMouseUp(): void {
        this._pressed.set(false);
        this._position.set({ x: 0, y: 0 });
    }
}

/** Allows the bare-attribute form: <button appButton pill fullWidth>. */
export function coerceBool(value: boolean | string | null | undefined): boolean {
    return value != null && `${value}` !== 'false';
}
