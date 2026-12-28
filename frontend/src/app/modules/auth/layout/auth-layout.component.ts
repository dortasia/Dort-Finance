import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** old_hrms src/app/(auth)/layout.tsx: centred card that wraps every auth page. */
@Component({
    selector: 'app-auth-layout',
    standalone: true,
    imports: [RouterOutlet],
    template: `
        <div class="authContainer">
            <div class="authCard"><router-outlet /></div>
        </div>
    `,
    styleUrls: ['../auth.styles.scss'],
})
export class AuthLayoutComponent {}
