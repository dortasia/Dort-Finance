import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/**
 * Port of old_hrms middleware, branch "!user && !isPublicAuthRoute": an unauthenticated visitor of a
 * protected route is sent to /login.
 */
export const AuthGuard: CanActivateFn | CanActivateChildFn = (route, state) => {
    const router = inject(Router);
    const authService = inject(AuthService);

    return authService.me().pipe(
        map((res) => {
            if (res.success) {
                return true;
            }
            if (res.code === 'SESSION_REVOKED') {
                // Session was revoked remotely by another device (xentra_device_session_id check)
                authService.clearSession();
                return router.createUrlTree(['/login'], {
                    queryParams: { error: 'session_revoked' },
                });
            }
            authService.clearSession();
            return router.createUrlTree(['/login']);
        }),
        catchError(() => {
            authService.clearSession();
            return of(router.createUrlTree(['/login']));
        })
    );
};
