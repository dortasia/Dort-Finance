import {
    HttpErrorResponse,
    HttpEvent,
    HttpHandlerFn,
    HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { serverLocations } from 'app/core/auth/serverLocations';
import { BehaviorSubject, Observable, throwError } from 'rxjs';
import { catchError, filter, switchMap, take } from 'rxjs/operators';

// Single in-flight refresh shared by every request that gets a 401 at the same moment.
let isRefreshing = false;
const refreshed$ = new BehaviorSubject<string | null>(null);

/** Public endpoints that must never get a Bearer header / refresh handling. */
const PUBLIC_SUFFIXES = [
    '/authentication/login',
    '/authentication/signup',
    '/authentication/otp/send',
    '/authentication/otp/verify',
    '/authentication/refresh-token',
    '/authentication/mfa-methods',
    // the phone of Xentra People Mobile proves itself with its device token, not with a user token
    '/authentication/mobile/',
];

/**
 * Auth interceptor (same role as gfs_ui's): adds the Bearer token to gateway calls and, on a 401,
 * refreshes the token pair once and retries the request.
 */
export const authInterceptor = (
    req: HttpRequest<unknown>,
    next: HttpHandlerFn
): Observable<HttpEvent<unknown>> => {
    const authService = inject(AuthService);
    const router = inject(Router);
    const server = inject(serverLocations);

    const isApiCall = req.url.startsWith(server.apiServerAddress);
    const isPublic = PUBLIC_SUFFIXES.some((s) => req.url.includes(s));
    if (!isApiCall || isPublic) {
        return next(req);
    }

    const withToken = (token: string) =>
        req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

    const token = authService.accessToken;
    const request = token ? withToken(token) : req;

    return next(request).pipe(
        catchError((error: HttpErrorResponse) => {
            if (error.status !== 401 || !authService.refreshToken) {
                return throwError(() => error);
            }

            if (!isRefreshing) {
                isRefreshing = true;
                refreshed$.next(null);
                return authService.refreshTokenFunc().pipe(
                    switchMap((tokens) => {
                        isRefreshing = false;
                        refreshed$.next(tokens.accessToken);
                        return next(withToken(tokens.accessToken));
                    }),
                    catchError((refreshError) => {
                        isRefreshing = false;
                        authService.clearSession();
                        router.navigate(['/login']);
                        return throwError(() => refreshError);
                    })
                );
            }

            // Another request is already refreshing: wait for it, then retry with the new token.
            return refreshed$.pipe(
                filter((t): t is string => t !== null),
                take(1),
                switchMap((t) => next(withToken(t)))
            );
        })
    );
};
