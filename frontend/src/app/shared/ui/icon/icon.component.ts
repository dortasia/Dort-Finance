import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    Renderer2,
    effect,
    inject,
    input,
} from '@angular/core';
import { CUSTOM_ICON_DATA } from './custom-icons.data';
import { ICON_DATA, IconNode } from './icons.data';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Renders a Hugeicons glyph (same path data old_hrms got from `hugeicons-react`).
 *
 * It is an attribute component placed ON an <svg> element so that existing styles which target the
 * `svg` element (flex-shrink, margins, hover colours ...) keep working exactly as they did in React:
 *
 *   <svg appIcon="Mail01Icon" [size]="18" class="alertIcon"></svg>
 */
@Component({
    selector: 'svg[appIcon]',
    standalone: true,
    template: '',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        xmlns: SVG_NS,
        fill: 'none',
        '[attr.viewBox]': 'viewBox()',
        '[attr.width]': 'size()',
        '[attr.height]': 'size()',
        '[attr.color]': 'color()',
        '[attr.aria-hidden]': '"true"',
    },
})
export class IconComponent {
    /** Hugeicons name as used in old_hrms, e.g. "Mail01Icon". */
    readonly appIcon = input.required<string>();
    readonly size = input<number | string>(24);
    readonly color = input<string>('currentColor');
    readonly viewBox = input<string>('0 0 24 24');
    /** Overrides the stroke width of every element (Hugeicons default is 1.5). */
    readonly strokeWidth = input<number | string | undefined>(undefined);

    private readonly _el = inject<ElementRef<SVGElement>>(ElementRef);
    private readonly _renderer = inject(Renderer2);

    constructor() {
        effect(() => {
            const nodes: IconNode | undefined =
                CUSTOM_ICON_DATA[this.appIcon()] ?? ICON_DATA[this.appIcon()];
            const strokeWidth = this.strokeWidth();
            const host = this._el.nativeElement;
            while (host.firstChild) {
                this._renderer.removeChild(host, host.firstChild);
            }
            if (!nodes) {
                return;
            }
            for (const [tag, attrs] of nodes) {
                const child = document.createElementNS(SVG_NS, tag);
                for (const [name, value] of Object.entries(attrs)) {
                    child.setAttribute(name, value);
                }
                if (strokeWidth !== undefined && child.hasAttribute('stroke-width')) {
                    child.setAttribute('stroke-width', String(strokeWidth));
                }
                this._renderer.appendChild(host, child);
            }
        });
    }
}
