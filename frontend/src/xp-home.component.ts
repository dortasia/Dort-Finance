import { Component, computed, inject, signal } from '@angular/core';
import { UserService } from 'app/core/user/user.service';
import { SetupAccountService } from 'app/modules/setup-account/setup-account.service';

@Component({
    selector: 'app-xp-home',
    templateUrl: './xp-home.component.html',
    styleUrl: './xp-home.scss',
})
export class XpHomeComponent {
    private readonly userService = inject(UserService);
    private readonly setup = inject(SetupAccountService);

    readonly userName = signal('Dort Finance');
    readonly userRole = signal('Finance Workspace');
    readonly userAvatarUrl = signal<string | null>(null);
    readonly userInitials = computed(() => {
        const parts = this.userName().trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return 'DF';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    });

    constructor() {
        const currentUser = this.userService.user;
        if (currentUser?.fullName) this.userName.set(currentUser.fullName);
        if (currentUser?.designation) this.userRole.set(currentUser.designation);
        if (currentUser?.avatarUrl) this.userAvatarUrl.set(currentUser.avatarUrl);

        this.setup.getState().subscribe((state) => {
            const p = state?.profile;
            if (p?.full_name) this.userName.set(p.full_name);
            if (p?.designation) this.userRole.set(p.designation);
            if (p?.avatar_url) this.userAvatarUrl.set(p.avatar_url);
        });
    }
    readonly payments = [
        { label: 'Worker equipment', amount: '2,059', icon: 'equipment' },
        { label: 'Employee Salary', amount: '24,200', icon: 'salary' },
        { label: 'Electricity Bill', amount: '549', icon: 'electricity' },
        { label: 'Domain Cost', amount: '25.00', icon: 'domain' },
        { label: 'Office Rent', amount: '7,059', icon: 'rent' },
        { label: 'Worker equipment', amount: '2,000', icon: 'equipment-repeat' },
    ];

    readonly employees = [
        { name: 'Julie', initials: 'JE', photo: '' },
        { name: 'Jacks', initials: 'JS', photo: '' },
        { name: 'Adam', initials: '', photo: 'adam' },
        { name: 'John Do..', initials: '', photo: 'john' },
        { name: 'Mathew', initials: 'MW', photo: '' },
        { name: 'William', initials: '', photo: 'william' },
        { name: 'Sadie', initials: 'SE', photo: '' },
        { name: 'Emilie', initials: '', photo: 'emilie' },
        { name: 'Cathrine', initials: 'C', photo: '' },
    ];

    readonly search = signal('');
    readonly transactions = [
        { title: 'Payroll Completed', detail: 'Cycle of March 2026', amount: '-24,200', icon: 'payroll-icon' },
        { title: 'Paid incentive', detail: 'Employee Payments', amount: '+220', icon: 'incentive-photo' },
    ];
    readonly visibleTransactions = computed(() => {
        const query = this.search().trim().toLowerCase();
        return this.transactions.filter(({ title, detail, amount }) =>
            `${title} ${detail} ${amount} SGD DBS 27 April 2023`.toLowerCase().includes(query),
        );
    });
}
