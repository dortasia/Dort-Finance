import { Component, ElementRef, OnInit, QueryList, ViewChildren, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { SetupAccountService } from '../setup-account.service';

interface SocialNetwork {
    id: string;
    label: string;
    logoSrc: string;
    width: number;
    height: number;
}

/** is the pasted URL a profile link of that network? (old: checkLink) */
function checkLink(url: string, networkId: string): boolean {
    if (!url) {
        return false;
    }
    try {
        let checkUrl = url;
        if (!checkUrl.startsWith('http://') && !checkUrl.startsWith('https://')) {
            checkUrl = 'https://' + checkUrl;
        }
        const host = new URL(checkUrl).hostname;
        switch (networkId) {
            case 'instagram':
                return host.includes('instagram.com');
            case 'facebook':
                return host.includes('facebook.com');
            case 'youtube':
                return host.includes('youtube.com') || host.includes('youtu.be');
            case 'linkedin':
                return host.includes('linkedin.com');
            case 'x':
                return host.includes('twitter.com') || host.includes('x.com');
            default:
                return true;
        }
    } catch {
        return false;
    }
}

const SOCIAL_NETWORKS: SocialNetwork[] = [
    { id: 'instagram', label: 'Instagram', logoSrc: '/third_party_logo/Instagram_logo_2016.svg', width: 28, height: 28 },
    { id: 'facebook', label: 'Facebook', logoSrc: '/third_party_logo/2023_Facebook_icon.svg', width: 28, height: 28 },
    { id: 'youtube', label: 'Youtube', logoSrc: '/third_party_logo/YouTube_full-color_icon_(2024).svg', width: 32, height: 22 },
    { id: 'linkedin', label: 'Linkedin', logoSrc: '/third_party_logo/LinkedIn_icon.svg', width: 28, height: 28 },
    { id: 'x', label: 'X (formerly Twitter)', logoSrc: '/third_party_logo/X_(formerly_Twitter)_logo_late_2025.svg', width: 24, height: 24 },
];

const DRAFT_STORAGE_KEY = 'xentra_draft_social_media';

/** Port of old_hrms setup-account/social-media/SocialMediaClient.tsx (step 4 - Social Media). */
@Component({
    selector: 'app-setup-social-media',
    standalone: true,
    imports: [FormsModule, ButtonComponent, IconComponent],
    templateUrl: './social-media.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupSocialMediaComponent implements OnInit {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);

    @ViewChildren('socialInput') inputs!: QueryList<ElementRef<HTMLInputElement>>;

    readonly networks = SOCIAL_NETWORKS;

    socialData: Record<string, string> = {};
    editingId: string | null = null;
    isPending = false;
    error: string | null = null;

    ngOnInit(): void {
        this._setup.getState().subscribe((state) => {
            // saved links first (profile_url, with url as fallback) ...
            const saved: Record<string, string> = {};
            for (const link of state?.socialLinks ?? []) {
                if (link.platform) {
                    saved[link.platform] = link.profile_url || link.url || '';
                }
            }
            // ... an unsent draft of this tab wins over them
            this.socialData = this._readDraft() ?? saved;
        });
    }

    private _readDraft(): Record<string, string> | null {
        try {
            const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
            const draft = raw ? JSON.parse(raw) : null;
            return draft && typeof draft === 'object' && Object.keys(draft).length > 0 ? draft : null;
        } catch {
            return null;
        }
    }

    private _saveDraft(): void {
        try {
            sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(this.socialData));
        } catch (err) {
            console.error('Failed to save social media draft:', err);
        }
    }

    value(id: string): string {
        return this.socialData[id] || '';
    }

    hasValue(id: string): boolean {
        return this.value(id).trim().length > 0;
    }

    isValid(id: string): boolean {
        return this.hasValue(id) ? checkLink(this.value(id), id) : false;
    }

    hasError(id: string): boolean {
        return this.hasValue(id) && !this.isValid(id) && this.editingId !== id;
    }

    onInput(id: string, v: string): void {
        this.socialData = { ...this.socialData, [id]: v };
        this._saveDraft();
    }

    startEditing(id: string, index: number): void {
        if (this.editingId === id) {
            return;
        }
        this.editingId = id;
        // focus after the input became interactive (old: useEffect on editingId)
        setTimeout(() => this.inputs.get(index)?.nativeElement.focus());
    }

    onKey(e: KeyboardEvent): void {
        if (e.key === 'Enter' || e.key === 'Escape') {
            this.editingId = null;
        }
    }

    go(path: string): void {
        void this._router.navigateByUrl(path);
    }

    next(): void {
        this.error = null;
        this.isPending = true;
        const links = Object.entries(this.socialData)
            .filter(([, url]) => url.trim() !== '')
            .map(([platform, url]) => ({ platform, profile_url: url }));

        this._setup.saveSocialLinks(links).subscribe((res) => {
            this.isPending = false;
            if (res.error) {
                this.error = res.error;
                return;
            }
            // clear the draft on successful submission
            sessionStorage.removeItem(DRAFT_STORAGE_KEY);
            this.go('/setup-account/upload-profile-pic');
        });
    }
}
