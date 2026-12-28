import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    HostListener,
    ViewChild,
    computed,
    effect,
    inject,
    input,
    signal,
} from '@angular/core';

/**
 * Square image cropper with drag, wheel-zoom, rotate and flip - same behaviour as the react-easy-crop setup of old_hrms
 * (aspect 1, zoom 1..3, crop area = largest square that fits the image, crop always stays inside the image) plus
 * old_hrms' lib/cropImage.ts for the result (JPEG data URL, quality 0.8).
 *
 *   <app-image-cropper #cropper [image]="url" />
 *   const dataUrl = await cropper.crop();
 */
@Component({
    selector: 'app-image-cropper',
    standalone: true,
    templateUrl: './image-cropper.component.html',
    styleUrls: ['./image-cropper.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageCropperComponent {
    readonly image = input.required<string>();

    @ViewChild('container', { static: true }) containerRef!: ElementRef<HTMLDivElement>;
    @ViewChild('img') imgRef?: ElementRef<HTMLImageElement>;

    readonly crop = signal({ x: 0, y: 0 });
    readonly zoom = signal(1);
    readonly rotation = signal(0);
    readonly flipH = signal(false);

    private readonly _naturalW = signal(0);
    private readonly _naturalH = signal(0);
    private readonly _containerW = signal(0);
    private readonly _containerH = signal(0);

    private _dragging = false;
    private _last = { x: 0, y: 0 };
    private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);

    constructor() {
        // a new image resets the view (old: openCropModal)
        effect(() => {
            this.image();
            this.crop.set({ x: 0, y: 0 });
            this.zoom.set(1);
            this.rotation.set(0);
            this.flipH.set(false);
        });
    }

    // --- geometry ---------------------------------------------------------------------------------
    /** image size as drawn at zoom 1 ("contain" inside the container) */
    readonly baseSize = computed(() => {
        const nw = this._naturalW(), nh = this._naturalH(), cw = this._containerW(), ch = this._containerH();
        if (!nw || !nh || !cw || !ch) {
            return { w: 0, h: 0 };
        }
        const s = Math.min(cw / nw, ch / nh);
        return { w: nw * s, h: nh * s };
    });

    /** bounding box of the (possibly 90°-rotated) image at zoom 1 */
    private readonly _rotated = computed(() => {
        const { w, h } = this.baseSize();
        const r = (this.rotation() * Math.PI) / 180;
        return { w: Math.abs(Math.cos(r) * w) + Math.abs(Math.sin(r) * h), h: Math.abs(Math.sin(r) * w) + Math.abs(Math.cos(r) * h) };
    });

    /** side of the square crop area: the largest square inside the image that also fits the container */
    readonly cropSize = computed(() => {
        const r = this._rotated();
        return Math.max(0, Math.min(r.w, this._containerW(), r.h, this._containerH()));
    });

    readonly transform = computed(
        () =>
            `translate(${this.crop().x}px, ${this.crop().y}px) rotate(${this.rotation()}deg) scale(${this.zoom()}) scaleX(${this.flipH() ? -1 : 1})`
    );

    // --- events -----------------------------------------------------------------------------------
    onImageLoad(): void {
        const img = this.imgRef?.nativeElement;
        if (!img) {
            return;
        }
        this._naturalW.set(img.naturalWidth);
        this._naturalH.set(img.naturalHeight);
        this.measure();
    }

    @HostListener('window:resize')
    measure(): void {
        const el = this.containerRef.nativeElement;
        this._containerW.set(el.clientWidth);
        this._containerH.set(el.clientHeight);
        this.crop.update((c) => this.restrict(c.x, c.y, this.zoom()));
    }

    onPointerDown(e: PointerEvent): void {
        this._dragging = true;
        this._last = { x: e.clientX, y: e.clientY };
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        e.preventDefault();
    }

    onPointerMove(e: PointerEvent): void {
        if (!this._dragging) {
            return;
        }
        const dx = e.clientX - this._last.x;
        const dy = e.clientY - this._last.y;
        this._last = { x: e.clientX, y: e.clientY };
        this.crop.update((c) => this.restrict(c.x + dx, c.y + dy, this.zoom()));
    }

    onPointerUp(): void {
        this._dragging = false;
    }

    onWheel(e: WheelEvent): void {
        e.preventDefault();
        const next = Math.min(3, Math.max(1, this.zoom() - e.deltaY / 200));
        this.zoom.set(next);
        this.crop.update((c) => this.restrict(c.x, c.y, next));
    }

    rotate(): void {
        this.rotation.update((r) => (r + 90) % 360);
        this.crop.set({ x: 0, y: 0 });
    }

    flip(): void {
        this.flipH.update((f) => !f);
    }

    /** keeps the crop area inside the image */
    private restrict(x: number, y: number, zoom: number): { x: number; y: number } {
        const r = this._rotated();
        const side = this.cropSize();
        const maxX = Math.max(0, (r.w * zoom - side) / 2);
        const maxY = Math.max(0, (r.h * zoom - side) / 2);
        return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
    }

    // --- result -----------------------------------------------------------------------------------
    /** The visible square as a JPEG data URL (quality 0.8), like old_hrms lib/cropImage.ts. */
    async cropToDataUrl(): Promise<string | null> {
        const img = this.imgRef?.nativeElement;
        const nw = this._naturalW();
        const base = this.baseSize();
        if (!img || !nw || !base.w) {
            return null;
        }
        const f = (base.w / nw) * this.zoom(); // natural px -> screen px
        const out = Math.max(1, Math.round(this.cropSize() / f));
        const canvas = document.createElement('canvas');
        canvas.width = out;
        canvas.height = out;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return null;
        }
        const c = this.crop();
        ctx.translate(out / 2 + c.x / f, out / 2 + c.y / f);
        ctx.rotate((this.rotation() * Math.PI) / 180);
        ctx.scale(this.flipH() ? -1 : 1, 1);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        return canvas.toDataURL('image/jpeg', 0.8);
    }
}
