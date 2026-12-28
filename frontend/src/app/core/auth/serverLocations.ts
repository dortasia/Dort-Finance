import { Injectable } from '@angular/core';

/** Base URL for the Dort Finanace Node.js API (proxied via /api to http://127.0.0.1:8012 in dev). */
@Injectable({
    providedIn: 'root',
})
export class serverLocations {
    /** API base URL, always ends with "/". */
    readonly apiServerAddress = '/';
}
