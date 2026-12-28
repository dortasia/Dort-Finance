import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SetupAccountService } from 'app/modules/setup-account/setup-account.service';
import { LegalDialogsComponent } from 'app/shared/components/legal-dialogs/legal-dialogs.component';
import { XpHomeComponent } from '../../../xp-home.component';

export type CategoryId = 'banks' | 'expenses' | 'invoices' | 'payroll' | 'people' | 'projects' | 'assets' | 'analytics';

interface SidebarCategory {
    readonly id: CategoryId;
    readonly label: string;
    readonly subtitle: string;
    readonly emptyTitle: string;
    readonly emptyMessage: string;
}

const SIDEBAR_CATEGORIES: readonly SidebarCategory[] = [
    {
        id: 'banks',
        label: 'Banks',
        subtitle: 'Review connected bank accounts and settlement balances.',
        emptyTitle: 'Banks workspace',
        emptyMessage: 'No bank accounts linked yet in this draft workspace.',
    },
    {
        id: 'expenses',
        label: 'Expenses',
        subtitle: 'Track team spending, reimbursements, and vendor bills.',
        emptyTitle: 'Expenses workspace',
        emptyMessage: 'No expense records connected yet in this draft workspace.',
    },
    {
        id: 'invoices',
        label: 'Invoices',
        subtitle: 'Track customer invoices and outstanding payments.',
        emptyTitle: 'Invoices workspace',
        emptyMessage: 'No invoice records connected yet in this draft workspace.',
    },
    {
        id: 'payroll',
        label: 'Payroll',
        subtitle: 'Draft workspace with sample data.',
        emptyTitle: 'Recent runs',
        emptyMessage: 'No payroll runs yet.',
    },
    {
        id: 'people',
        label: 'People',
        subtitle: 'Manage team directory, compensation, and onboarding.',
        emptyTitle: 'People workspace',
        emptyMessage: 'No people profiles connected yet in this draft workspace.',
    },
    {
        id: 'projects',
        label: 'Projects',
        subtitle: 'Track active client projects, budgets, and billing milestones.',
        emptyTitle: 'Projects workspace',
        emptyMessage: 'No project records connected yet in this draft workspace.',
    },
    {
        id: 'assets',
        label: 'Assets',
        subtitle: 'Monitor company hardware, licenses, and assigned equipment.',
        emptyTitle: 'Assets workspace',
        emptyMessage: 'No asset records connected yet in this draft workspace.',
    },
    {
        id: 'analytics',
        label: 'Analytics',
        subtitle: 'Explore spend trends, payroll totals, and operational insights.',
        emptyTitle: 'Analytics workspace',
        emptyMessage: 'No analytics reports generated yet in this draft workspace.',
    },
];

interface PayrollRun {
    id: string;
    period: string;
    team: string;
    employees: number;
    status: 'Draft' | 'In review';
}

@Component({
    selector: 'app-dashboard',
    standalone: true,
    imports: [XpHomeComponent, RouterLink, LegalDialogsComponent],
    host: { '(window:hashchange)': 'syncCategory()' },
    templateUrl: './dashboard.component.html',
    styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
    private readonly http = inject(HttpClient);
    private readonly setup = inject(SetupAccountService);
    readonly categories = SIDEBAR_CATEGORIES;
    readonly currentCategory = signal<SidebarCategory | undefined>(undefined);
    readonly activeCategory = computed(() => this.currentCategory()?.id);
    readonly runs = signal<PayrollRun[]>([]);
    readonly loading = signal(false);
    readonly failed = signal(false);
    readonly sidebarCollapsed = signal(false);
    readonly showIntro = signal(false);
    readonly springPop = signal(false);
    readonly supportOpen = signal(false);
    readonly companyName = signal('Dort Finance');
    readonly companySector = signal('Finance Workspace');
    readonly companyLogoUrl = signal<string | null>(null);
    readonly employees = computed(() => this.runs().reduce((total, run) => total + run.employees, 0));
    readonly inReview = computed(() => this.runs().filter((run) => run.status === 'In review').length);

    constructor() {
        this.syncCategory();
        this.refresh();
        this.setup.getState().subscribe((state) => {
            if (state?.company?.name) {
                this.companyName.set(state.company.name);
            }
            if (state?.company?.sector) {
                this.companySector.set(state.company.sector);
            }
            if (state?.company?.logo_url) {
                this.companyLogoUrl.set(state.company.logo_url);
            }
        });
    }

    ngOnInit(): void {
        const key = 'paynote_dashboard_intro_seen';
        try {
            if (!sessionStorage.getItem(key)) {
                sessionStorage.setItem(key, '1');
                this.showIntro.set(true);
                setTimeout(() => {
                    this.showIntro.set(false);
                    this.springPop.set(true);
                }, 650);
            }
        } catch {
            /* storage unavailable */
        }
    }

    syncCategory(): void {
        const categoryId = window.location.hash.slice(1);
        this.currentCategory.set(this.categories.find((category) => category.id === categoryId));
    }

    selectCategory(categoryId: CategoryId): void {
        window.location.hash = categoryId;
        this.syncCategory();
    }

    goHome(event: Event): void {
        event.preventDefault();
        if (window.location.hash) {
            window.history.replaceState(null, '', '/dashboard');
        }
        this.syncCategory();
    }

    refresh(): void {
        if (this.loading()) return;
        this.loading.set(true);
        this.failed.set(false);
        this.http.get<{ runs: PayrollRun[] }>('/api/payroll-runs').subscribe({
            next: ({ runs }) => {
                this.runs.set(runs);
                this.loading.set(false);
            },
            error: () => {
                this.failed.set(true);
                this.loading.set(false);
            },
        });
    }
}
