import { Routes } from '@angular/router';
import { NoAuthGuard } from 'app/core/auth/guards/noAuth.guard';
import { AuthLayoutComponent } from './layout/auth-layout.component';

/**
 * old_hrms route group "(auth)". Guards mirror src/middleware.ts:
 *  - login / create-new-account / try-different-method : guests only (signed-in users are redirected by onboarding state)
 *  - verify-otp / forgot-password / mfa-challenge / confirm-password : reachable while a sign-in is in progress
 */
export default [
    {
        path: '',
        component: AuthLayoutComponent,
        children: [
            { path: 'login', canActivate: [NoAuthGuard], loadComponent: () => import('./login/login.component').then((m) => m.LoginComponent) },
            { path: 'create-new-account', canActivate: [NoAuthGuard], loadComponent: () => import('./create-new-account/create-new-account.component').then((m) => m.CreateNewAccountComponent) },
            // old routes /create-account and /signup re-exported create-new-account
            { path: 'create-account', redirectTo: 'create-new-account', pathMatch: 'full' },
            { path: 'signup', redirectTo: 'create-new-account', pathMatch: 'full' },
            { path: 'verify-otp', loadComponent: () => import('./verify-otp/verify-otp.component').then((m) => m.VerifyOtpComponent) },

            // --- not migrated yet (account recovery & MFA feature area) -------------------------------
            { path: 'forgot-password', loadComponent: () => import('./forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
            {
                path: 'try-different-method',
                canActivate: [NoAuthGuard],
                loadComponent: () => import('./try-different-method/try-different-method.component').then((m) => m.TryDifferentMethodComponent),
            },
            { path: 'mfa-challenge', loadComponent: () => import('./mfa-challenge/mfa-challenge.component').then((m) => m.MfaChallengeComponent) },
            { path: 'confirm-password', loadComponent: () => import('./confirm-password/confirm-password.component').then((m) => m.ConfirmPasswordComponent) },
        ],
    },
] as Routes;
