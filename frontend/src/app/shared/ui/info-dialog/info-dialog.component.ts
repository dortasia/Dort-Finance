import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/**
 * Read-only popup card (logo, close button, title, subtitle, projected content). Closes with the X, a click
 * on the backdrop or Esc.
 *
 *   @if (open) { <app-info-dialog title="Support" (closed)="open = false">...</app-info-dialog> }
 */
@Component({
    selector: 'app-info-dialog',
    standalone: true,
    imports: [IconComponent],
    templateUrl: './info-dialog.component.html',
    styleUrls: ['./info-dialog.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoDialogComponent {
    readonly title = input.required<string>();
    readonly subtitle = input<string | undefined>(undefined);
    readonly closed = output<void>();

    @HostListener('document:keydown.escape')
    close(): void {
        this.closed.emit();
    }
}
