import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { serverLocations } from 'app/core/auth/serverLocations';
import { ApiResult } from 'app/core/user/user.types';
import { Observable } from 'rxjs';

export interface UploadResult extends ApiResult {
    path?: string;
    /** Public URL of the stored image (hrms-service /files/public/**). */
    url?: string;
}

export type UploadScope = 'company-logo' | 'user-avatar' | 'employee-avatar';

/** the screens whose exports are kept on the server (the folder under the storage root) */
export type ExportScreen = 'report_issue' | 'departments';

/** biggest picture and biggest other file or export, as the server enforces them */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/**
 * Image upload (replaces supabase.storage.from('public_assets').upload + getPublicUrl).
 * The server decides the storage path from the signed-in user; the client only chooses the scope.
 */
@Injectable({ providedIn: 'root' })
export class FileService {
    private readonly _http = inject(HttpClient);
    private readonly _server = inject(serverLocations);

    private readonly _uploadUrl = `${this._server.apiServerAddress}api/v1/hrms/files/upload`;

    upload(scope: UploadScope, file: Blob, filename: string): Observable<UploadResult> {
        const body = new FormData();
        body.set('scope', scope);
        body.set('file', file, filename);
        return this._http.post<UploadResult>(this._uploadUrl, body);
    }

    /**
     * Keeps a copy of a file the browser has just exported on the server: C:/root/xentra_people/<screen>/<company>/exports/<time>_<name>.
     * The download itself does not wait for it and a failure here never stops it.
     */
    keepExport(screen: ExportScreen, content: Blob, filename: string): void {
        const body = new FormData();
        body.set('screen', screen);
        body.set('file', content, filename);
        this._http.post<UploadResult>(`${this._server.apiServerAddress}api/v1/hrms/files/exports`, body).subscribe({ error: () => undefined });
    }
}
