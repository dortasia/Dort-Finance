import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Spinning dash ring (old_hrms components/ui/dash-ring). */
@Component({
    selector: 'app-dash-ring',
    standalone: true,
    templateUrl: './dash-ring.component.html',
    styleUrls: ['./dash-ring.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { '[style.display]': '"inline-flex"' },
})
export class DashRingComponent {
    readonly size = input<number | string>(20);
    readonly color = input<string>('currentColor');
    readonly speed = input<number | string>('1.5s');
    readonly stroke = input<number | string>(2.5);

    readonly cssVars = computed(() => {
        const size = this.size();
        const speed = this.speed();
        const stroke = this.stroke();
        return {
            '--uib-size': typeof size === 'number' ? `${size}px` : size,
            '--uib-color': this.color(),
            '--uib-speed': typeof speed === 'number' ? `${speed}s` : speed,
            '--uib-stroke': typeof stroke === 'number' ? `${stroke}px` : stroke,
        };
    });
}
