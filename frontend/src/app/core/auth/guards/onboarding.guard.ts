import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { map } from 'rxjs/operators';

/**
 * Setup routes (/setup-account/**): a user who already finished onboarding is sent to /dashboard
 * (old_hrms middleware: "isOnboarded && (isSetupRoute || isPublicAuthRoute) -> /dashboard").
 */
export const SetupGuard: CanActivateFn | CanActivateChildFn = () => {
    const router = inject(Router);
    return inject(AuthService)
        .me()
        .pipe(map((res) => (res.user?.onboarded ? router.createUrlTree(['/dashboard']) : true)));
};

/**
 * App routes (/dashboard/**):
 *  1. not onboarded            -> /setup-account
 *  2. second factor pending    -> /mfa-challenge   (old: xentra_mfa_verified cookie / AAL2 check)
 */
export const DashboardGuard: CanActivateFn | CanActivateChildFn = () => {
    const router = inject(Router);
    return inject(AuthService)
        .me()
        .pipe(
            map((res) => {
                if (!res.user?.onboarded) {
                    return router.createUrlTree(['/setup-account']);
                }
                if (res.mfaRequired) {
                    return router.createUrlTree(['/mfa-challenge']);
                }
                return true;
            })
        );
};
