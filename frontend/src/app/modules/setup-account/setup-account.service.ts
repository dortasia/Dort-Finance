import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from 'app/core/auth/auth.service';
import { serverLocations } from 'app/core/auth/serverLocations';
import { ApiResult } from 'app/core/user/user.types';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** old_hrms setup-account/actions.ts -> OnboardingState (rows keep their database column names). */
export interface OnboardingState {
    session: Record<string, unknown> | null;
    profile: {
        id?: string;
        first_name?: string | null;
        last_name?: string | null;
        full_name?: string | null;
        designation?: string | null;
        nationality?: string | null;
        mobile?: string | null;
        date_of_birth?: string | null;
        avatar_url?: string | null;
        [key: string]: unknown;
    } | null;
    company: {
        id?: string;
        name?: string | null;
        legal_name?: string | null;
        sector?: string | null;
        mobile?: string | null;
        founded_date?: string | null;
        employee_count?: number | string | null;
        logo_url?: string | null;
        [key: string]: unknown;
    } | null;
    socialLinks: Array<{ id?: string; company_id?: string; platform: string; profile_url: string; url?: string }>;
    user_metadata?: Record<string, unknown>;
}

interface StateResponse extends ApiResult {
    session?: OnboardingState['session'];
    profile?: OnboardingState['profile'];
    company?: OnboardingState['company'];
    socialLinks?: OnboardingState['socialLinks'];
    userMetadata?: Record<string, unknown>;
}

/** Only the message the old actions returned: { error?: string }. */
export interface StepResult {
    error?: string;
}

/**
 * The six steps of the setup-account wizard (old_hrms src/app/(app)/setup-account/actions.ts) against hrms-service.
 * Every method answers like the old server action: no error = success, otherwise the message to show.
 */
@Injectable({ providedIn: 'root' })
export class SetupAccountService {
    private readonly _http = inject(HttpClient);
    private readonly _server = inject(serverLocations);
    private readonly _auth = inject(AuthService);
    private readonly _router = inject(Router);

    /**
     * "Back to Login" from the wizard. /login is guest-only (NoAuthGuard sends a signed-in user straight back to the
     * wizard), so the session is signed out first. Progress is stored on the server and resumes at the next sign-in.
     */
    backToLogin(): void {
        this._auth.signOut().subscribe(() => void this._router.navigateByUrl('/login'));
    }

    private readonly _base = `${this._server.apiServerAddress}api/v1/hrms/onboarding`;

    /** old: getOnboardingState() */
    getState(): Observable<OnboardingState | null> {
        return this._http.get<StateResponse>(`${this._base}/state`).pipe(
            map((res) =>
                res.success
                    ? {
                          session: res.session ?? null,
                          profile: res.profile ?? null,
                          company: res.company ?? null,
                          socialLinks: res.socialLinks ?? [],
                          user_metadata: res.userMetadata ?? {},
                      }
                    : null
            ),
            catchError(() => of(null))
        );
    }

    /** Step 1 - completeOnboarding(): start_company_onboarding */
    completeOnboarding(v: {
        companyName: string;
        legalName: string;
        sector: string;
        mobile: string;
        foundedDate: string | null;
    }): Observable<StepResult> {
        if (!v.companyName || !v.legalName || !v.sector || !v.mobile) {
            return of({ error: 'Company Name, Legal Name, Sector, and Mobile are required.' });
        }
        return this._post('company', {
            name: v.companyName,
            legalName: v.legalName,
            sector: v.sector,
            mobile: v.mobile,
            foundedDate: v.foundedDate,
        }, 'An unexpected error occurred during company setup.');
    }

    /** Step 2 - savePersonalDetails() */
    savePersonalDetails(v: {
        firstName: string;
        lastName: string | null;
        designation: string | null;
        nationality: string | null;
        mobile: string | null;
        dateOfBirth: string | null;
    }): Observable<StepResult> {
        if (!v.firstName) {
            return of({ error: 'First name is required.' });
        }
        return this._post('personal-details', v, 'An unexpected error occurred saving personal details.');
    }

    /** Step 3 - saveCompanyEmployees(): the first number of "10-25" / "25-50" / "50-100" / a typed count */
    saveCompanyEmployees(employeeCount: number | string): Observable<StepResult> {
        let count = 0;
        if (typeof employeeCount === 'number') {
            count = employeeCount;
        } else {
            const match = (employeeCount || '0').match(/\d+/);
            count = match ? parseInt(match[0], 10) : 0;
        }
        if (count < 0) {
            return of({ error: 'Employee count must be a positive number.' });
        }
        return this._post('employees', { employeeCount: count }, 'An unexpected error occurred saving employee count.');
    }

    /** Step 4 - saveSocialLinks() */
    saveSocialLinks(links: Array<{ platform: string; profile_url: string }>): Observable<StepResult> {
        return this._post('social-links', { links }, 'An unexpected error occurred saving social links.');
    }

    /** Step 5 - saveProfilePictures() */
    saveProfilePictures(companyLogoUrl: string | null, userProfileUrl: string | null): Observable<StepResult> {
        return this._post(
            'profile-pictures',
            { companyLogoUrl, userAvatarUrl: userProfileUrl },
            'An unexpected error occurred.'
        );
    }

    /** Step 5 -> 6 - advanceToTerms() */
    advanceToTerms(): Observable<StepResult> {
        return this._post('advance-to-terms', {}, 'An unexpected error occurred.');
    }

    /** Step 6 - completeOnboardingSetup(): accepts the terms and finishes onboarding atomically */
    completeOnboardingSetup(): Observable<StepResult & { success?: boolean }> {
        return this._post('complete', {}, 'An unexpected error occurred completing onboarding.').pipe(
            map((r) => (r.error ? r : { success: true }))
        );
    }

    private _post(path: string, body: unknown, fallback: string): Observable<StepResult> {
        return this._http.post<ApiResult>(`${this._base}/${path}`, body).pipe(
            map((res) => (res.success ? {} : { error: res.message || res.error || fallback })),
            catchError(() => of({ error: fallback }))
        );
    }
}
