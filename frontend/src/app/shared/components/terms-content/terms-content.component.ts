import { Component, input } from '@angular/core';

/**
 * Read-only text of the Dort Finanace terms. Shared by the "Terms & Conditions" wizard step
 * (with the agree checkbox) and the footer link (text only).
 */
@Component({
    selector: 'app-terms-content',
    standalone: true,
    template: `
        <div class="termsContainer" [style.max-height]="maxHeight()" tabindex="0">
            <h3>Dort Finanace Terms of Service</h3>
            <p>
                Welcome to Dort Finanace, a financial operations platform. By proceeding, you agree to the
                following terms and conditions governing the use of our payroll, invoicing, and expense management
                platform.
            </p>
            <p>
                <strong>1. Financial &amp; Payroll Operations:</strong><br />
                The platform is intended for managing payroll runs, invoices, expenses, banking workflows, and company
                financial records. You are responsible for verifying payment amounts, tax deductions, and beneficiary
                details prior to approval.
            </p>
            <p>
                <strong>2. Data Privacy &amp; Compliance:</strong><br />
                You are responsible for ensuring that financial, banking, and employee compensation data you upload
                complies with applicable financial regulations and privacy laws. Dort Finanace securely stores your data
                and will not share it with unauthorized third parties.
            </p>
            <p>
                <strong>3. Account &amp; Authorization Security:</strong><br />
                You are responsible for safeguarding your credentials, multi-factor methods, and any financial actions
                authorized under your account. Dort Finanace is not liable for loss arising from unauthorized credential
                sharing.
            </p>
            <p>
                <strong>4. Intellectual Property:</strong><br />
                All rights, title, and interest in and to the Dort Finanace platform remain the exclusive property of Dort
                Finanace and its licensors.
            </p>
            <p>
                <strong>5. Termination:</strong><br />
                We may suspend or terminate access to the service immediately, without prior notice or liability, if
                these Terms are breached or if required for financial security compliance.
            </p>
            @if (showAgreementNote()) {
                <p class="note">
                    By checking the box below, you acknowledge that you have read, understood, and agree to be bound by
                    these terms.
                </p>
            }
        </div>
    `,
    styles: [
        `
            .termsContainer {
                overflow-y: auto;
                background: #f5f5f7;
                border: 1px solid rgba(0, 0, 0, 0.06);
                border-radius: 14px;
                padding: 18px 20px;
                font-size: 13.5px;
                line-height: 1.55;
                color: #6e6e73;
            }
            .termsContainer:focus {
                outline: none;
            }
            h3 {
                margin: 0 0 10px;
                font-size: 15px;
                font-weight: 600;
                letter-spacing: -0.015em;
                color: #1d1d1f;
            }
            p {
                margin: 0 0 12px;
            }
            strong {
                color: #1d1d1f;
                font-weight: 600;
            }
            .note {
                margin-bottom: 0;
            }
        `,
    ],
})
export class TermsContentComponent {
    /** wizard step shows a short scrolling box; the read-only view can pass its own height */
    readonly maxHeight = input<string>('300px');
    /** the "By checking the box below ..." closing line only makes sense next to the checkbox */
    readonly showAgreementNote = input<boolean>(true);
}
