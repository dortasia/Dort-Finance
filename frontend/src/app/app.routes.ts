import { Route } from '@angular/router';
import { AuthGuard } from 'app/core/auth/guards/auth.guard';
import { DashboardGuard, SetupGuard } from 'app/core/auth/guards/onboarding.guard';

export const appRoutes: Route[] = [
    { path: '', pathMatch: 'full', redirectTo: 'login' },

    // Authentication routes (login, create-new-account, verify-otp, forgot-password, mfa-challenge, etc.)
    { path: '', loadChildren: () => import('app/modules/auth/auth.routes') },

    // Onboarding wizard (signed in, not yet onboarded)
    {
        path: 'setup-account',
        canActivate: [AuthGuard, SetupGuard],
        canActivateChild: [AuthGuard, SetupGuard],
        loadChildren: () => import('app/modules/setup-account/setup-account.routes'),
    },

    // Protected Paynote workspace (signed in, onboarded)
    {
        path: 'dashboard',
        canActivate: [AuthGuard, DashboardGuard],
        loadComponent: () => import('app/modules/dashboard/dashboard.component').then((m) => m.DashboardComponent),
    },

    { path: '**', redirectTo: 'login' },
];
