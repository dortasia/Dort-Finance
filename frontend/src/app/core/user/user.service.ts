import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { User } from './user.types';

/** Holds the signed-in user (replaces per-request supabase.auth.getUser()). */
@Injectable({ providedIn: 'root' })
export class UserService {
    private _user = new BehaviorSubject<User | null>(null);

    get user$(): Observable<User | null> {
        return this._user.asObservable();
    }

    get user(): User | null {
        return this._user.value;
    }

    set user(value: User | null) {
        this._user.next(value);
    }

    /** Merge a partial update (e.g. after saving the personal-details step). */
    patch(partial: Partial<User>): void {
        if (this._user.value) {
            this._user.next({ ...this._user.value, ...partial });
        }
    }
}
