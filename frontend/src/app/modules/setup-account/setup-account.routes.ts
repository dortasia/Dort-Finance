import { Routes } from '@angular/router';
import { SetupLayoutComponent } from './layout/setup-layout.component';

/**
 * old_hrms (app)/setup-account/** - onboarding wizard. Order of the steps (backend: onboarding_sessions.current_step):
 *   '' (company details) -> personal-details -> employees -> social-media -> upload-profile-pic -> terms
 * The frame (step list, card, footer) is the layout; each step is a lazy component.
 */
export default [
    {
        path: '',
        component: SetupLayoutComponent,
        children: [
            {
                path: '',
                pathMatch: 'full',
               
                loadComponent: () => import('./company/company.component').then((m) => m.SetupCompanyComponent),
            },
            {
                path: 'personal-details',
                loadComponent: () =>
                    import('./personal-details/personal-details.component').then((m) => m.SetupPersonalDetailsComponent),
            },
            {
                path: 'employees',
                loadComponent: () => import('./employees/employees.component').then((m) => m.SetupEmployeesComponent),
            },
            {
                path: 'social-media',
                loadComponent: () => import('./social-media/social-media.component').then((m) => m.SetupSocialMediaComponent),
            },
            {
                path: 'upload-profile-pic',
                loadComponent: () =>
                    import('./upload-profile-pic/upload-profile-pic.component').then((m) => m.SetupUploadProfilePicComponent),
            },
            {
                path: 'terms',
                loadComponent: () => import('./terms/terms.component').then((m) => m.SetupTermsComponent),
            },
        ],
    },
] as Routes;
