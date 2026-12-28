import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { serverLocations } from 'app/core/auth/serverLocations';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

/** old: UserSessionData + isCurrent (the page marked the current device itself) */
export interface SessionInfo {
    id: string;
    isCurrent: boolean;
    browser: string;
    os: string;
    deviceType: 'desktop' | 'mobile' | 'tablet';
    ipAddress: string;
    location: string;
    lastActive: string;
    createdAt?: string;
}

export type SecurityLogCategory = 'all' | 'login' | 'password' | 'email' | '2fa';

/** old: UnifiedSecurityLog */
export interface UnifiedSecurityLog {
    id: string;
    category: 'login' | 'password' | 'email' | '2fa';
    title: string;
    description: string;
    ipAddress?: string;
    location?: string;
    browser?: string;
    os?: string;
    deviceType?: 'desktop' | 'mobile' | 'tablet';
    createdAt: string;
    status: 'success' | 'warning' | 'info';
    eventType: string;
}

export interface SessionsResult {
    success: boolean;
    message?: string;
    currentSessionId: string;
    sessions: SessionInfo[];
    /** sessions that matched the date range, before the row limit */
    total?: number;
    /** other active sessions of the account (ignoring the range): what "Log Out All Other Sessions" ends */
    totalOthers?: number;
}

/** Optional narrowing of the session list: "from" inclusive, "to" exclusive (ISO instants, on the shown last-active time), and a row limit. */
export interface SessionSyncOptions {
    from?: string;
    to?: string;
    limit?: number;
}

/** One tab of the Security Logs page: its newest events (at most `limit`) in the optional date range (ISO instants, from inclusive, to exclusive). */
export interface SecurityLogsOptions {
    from?: string;
    to?: string;
    category?: SecurityLogCategory;
    limit?: number;
}

export interface SecurityLogsResult {
    success: boolean;
    message?: string;
    logs: UnifiedSecurityLog[];
    /** events each tab holds in the range, before the limit */
    counts?: Record<SecurityLogCategory, number>;
    /** events the asked tab holds in the range, before the limit */
    total?: number;
}

/** Login sessions / active devices / security logs (old: sessions/actions.ts, logs/actions.ts) on the jwtauth service. */
@Injectable({ providedIn: 'root' })
export class SessionsService {
    private readonly _http = inject(HttpClient);
    private readonly _base = `${inject(serverLocations).apiServerAddress}api/v1/auth/resource`;

    /** old: syncAndGetActiveSessionsAction */
    syncAndList(location?: string, options: SessionSyncOptions = {}): Observable<SessionsResult> {
        return this._http.post<SessionsResult>(`${this._base}/sessions/sync`, { location, ...options }).pipe(
            catchError((err) =>
                of({ success: false, message: err?.error?.message, currentSessionId: '', sessions: [] } as SessionsResult),
            ),
        );
    }

    /** old: revokeSessionAction */
    revoke(sessionId: string): Observable<{ success: boolean; message?: string }> {
        return this._http
            .delete<{ success: boolean; message?: string }>(`${this._base}/sessions/${encodeURIComponent(sessionId)}`)
            .pipe(catchError(() => of({ success: false, message: 'Failed to revoke session' })));
    }

    /** old: revokeAllOtherSessionsAction */
    revokeOthers(): Observable<{ success: boolean; message?: string }> {
        return this._http
            .post<{ success: boolean; message?: string }>(`${this._base}/sessions/revoke-others`, {})
            .pipe(catchError(() => of({ success: false, message: 'Failed to revoke other sessions' })));
    }

    /** old: getUnifiedSecurityLogsAction */
    unifiedLogs(options: SecurityLogsOptions = {}): Observable<SecurityLogsResult> {
        let params = new HttpParams();
        if (options.from) {
            params = params.set('from', options.from);
        }
        if (options.to) {
            params = params.set('to', options.to);
        }
        if (options.category) {
            params = params.set('category', options.category);
        }
        if (options.limit) {
            params = params.set('limit', options.limit);
        }
        return this._http
            .get<SecurityLogsResult>(`${this._base}/security-logs/unified`, { params })
            .pipe(catchError((err) => of({ success: false, message: err?.error?.message as string | undefined, logs: [] } as SecurityLogsResult)));
    }
}
