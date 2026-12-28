import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { SUPPORT_CONTACT } from 'app/shared/data/support-contact';
import { InfoDialogComponent } from 'app/shared/ui/info-dialog/info-dialog.component';
import { TermsContentComponent } from '../terms-content/terms-content.component';

/**
 * Read-only "Terms & Conditions" and "Support" popups for the footer links of the auth pages.
 *
 *   <app-legal-dialogs [(termsOpen)]="termsOpen" [(supportOpen)]="supportOpen" />
 */
@Component({
    selector: 'app-legal-dialogs',
    standalone: true,
    imports: [InfoDialogComponent, TermsContentComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // the host takes no space in the card's flex layout; only the fixed overlay shows when a popup is open
    host: { style: 'display: contents' },
    template: `
        @if (termsOpen()) {
            <app-info-dialog
                title="Terms &amp; Conditions"
                subtitle="Please review Dort Finanace service policies."
                (closed)="termsOpen.set(false)"
            >
                <app-terms-content maxHeight="min(380px, 50vh)" [showAgreementNote]="false" />
            </app-info-dialog>
        }

        @if (supportOpen()) {
            <app-info-dialog
                title="Finance Support"
                subtitle="Need help with your Dort Finanace account or billing? Our team is here to assist."
                (closed)="supportOpen.set(false)"
            >
                <ul class="supportList">
                    @if (support.email) {
                        <li>
                            <span class="supportLabel">Email</span>
                            <a [href]="'mailto:' + support.email">{{ support.email }}</a>
                        </li>
                    }
                    @if (support.phone) {
                        <li>
                            <span class="supportLabel">Phone</span>
                            <a [href]="'tel:' + support.phone">{{ support.phone }}</a>
                        </li>
                    }
                    @if (support.hours) {
                        <li><span class="supportLabel">Hours</span><span>{{ support.hours }}</span></li>
                    }
                    @if (!support.email && !support.phone && !support.hours) {
                        <li class="supportEmpty">Support contact details are not available yet.</li>
                    }
                </ul>
            </app-info-dialog>
        }
    `,
    styles: [
        `
            .supportList {
                list-style: none;
                margin: 0;
                padding: 0;
                background-color: #f5f5f7;
                border: 1px solid rgba(0, 0, 0, 0.06);
                border-radius: 14px;
                overflow: hidden;
            }
            .supportList li {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 16px;
                padding: 13px 16px;
                font-size: 14px;
                color: #1d1d1f;
            }
            .supportList li + li {
                border-top: 1px solid rgba(0, 0, 0, 0.06);
            }
            .supportLabel {
                flex-shrink: 0;
                font-weight: 500;
                color: #6e6e73;
            }
            .supportList a {
                color: #1d1d1f;
                font-weight: 500;
                text-decoration: none;
            }
            .supportList a:hover {
                text-decoration: underline;
            }
            .supportList .supportEmpty {
                justify-content: center;
                color: #6e6e73;
            }
        `,
    ],
})
export class LegalDialogsComponent {
    readonly termsOpen = model<boolean>(false);
    readonly supportOpen = model<boolean>(false);
    readonly support = SUPPORT_CONTACT;
}
