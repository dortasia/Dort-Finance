import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/**
 * Guest-only pages (/login, /create-new-account, ...). A signed-in user is redirected by onboarding
 * state, exactly like old_hrms' middleware:
 *   not onboarded -> /setup-account,   onboarded -> /dashboard
 * Pages used *during* a sign-in (verify-otp, forgot-password, mfa-challenge, confirm-password) do not
 * use this guard.
 */
export const NoAuthGuard: CanActivateFn | CanActivateChildFn = () => {
    const router = inject(Router);
    const authService = inject(AuthService);

    if (!authService.accessToken) {
        return of(true);
    }
    return authService.me().pipe(
        map((res) => {
            if (!res.success || !res.user) {
                return true;
            }
            return router.createUrlTree([res.user.onboarded ? '/dashboard' : '/setup-account']);
        }),
        catchError(() => of(true))
    );
};
