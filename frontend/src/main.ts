import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { authInterceptor } from 'app/core/auth/auth.interceptor';
import { appRoutes } from 'app/app.routes';
import { AppComponent } from './app.component';

bootstrapApplication(AppComponent, {
    providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideRouter(appRoutes, withComponentInputBinding()),
    ],
}).catch(console.error);
