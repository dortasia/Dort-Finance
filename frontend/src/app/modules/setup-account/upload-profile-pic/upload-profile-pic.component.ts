import { Component, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FileService } from 'app/core/files/file.service';
import { ButtonComponent } from 'app/shared/ui/button/button.component';
import { IconComponent } from 'app/shared/ui/icon/icon.component';
import { ImageCropperComponent } from 'app/shared/ui/image-cropper/image-cropper.component';
import { firstValueFrom } from 'rxjs';
import { SetupAccountService } from '../setup-account.service';

type PictureType = 'companyLogo' | 'userProfile';

const DRAFT_KEY = 'draft_profile_pics';

/** Port of old_hrms setup-account/upload-profile-pic/UploadProfilePicClient.tsx (step 5 - Upload Profile Pic). */
@Component({
    selector: 'app-setup-upload-profile-pic',
    standalone: true,
    imports: [ButtonComponent, IconComponent, ImageCropperComponent],
    templateUrl: './upload-profile-pic.component.html',
    styleUrls: ['../setup.styles.scss'],
    host: { style: 'display: contents' },
})
export class SetupUploadProfilePicComponent implements OnInit {
    private readonly _router = inject(Router);
    private readonly _setup = inject(SetupAccountService);
    private readonly _files = inject(FileService);

    @ViewChild('logoInput') logoInput?: ElementRef<HTMLInputElement>;
    @ViewChild('profileInput') profileInput?: ElementRef<HTMLInputElement>;
    @ViewChild('cropper') cropper?: ImageCropperComponent;

    isPending = false;

    companyLogo: string | null = null;
    rawCompanyLogo: string | null = null;
    userProfile: string | null = null;
    rawUserProfile: string | null = null;

    isDraggingLogo = false;
    isDraggingProfile = false;

    cropModalOpen = false;
    currentImage: string | null = null;
    currentType: PictureType | null = null;

    ngOnInit(): void {
        this._setup.getState().subscribe((state) => {
            // old page: no session / company yet -> back to step 1
            if (!state || !state.session?.['user_id'] || !state.company?.id) {
                // the pictures belong to the company created in step 1: say why instead of bouncing silently
                void this._router.navigate(['/setup-account'], { queryParams: { notice: 'company-required' } });
                return;
            }
            this.companyLogo = (state.company.logo_url as string | null) || null;
            this.userProfile = (state.profile?.avatar_url as string | null) || null;
            this._applyDraft();
        });
    }

    /** unsaved pictures of this tab survive a visit to another step */
    private _applyDraft(): void {
        try {
            const saved = sessionStorage.getItem(DRAFT_KEY);
            if (saved) {
                const parsed = JSON.parse(saved) as { companyLogo?: string; userProfile?: string };
                if (parsed.companyLogo) {
                    this.companyLogo = parsed.companyLogo;
                }
                if (parsed.userProfile) {
                    this.userProfile = parsed.userProfile;
                }
            }
        } catch (e) {
            console.error('Failed to parse draft_profile_pics', e);
        }
    }

    private _saveDraft(): void {
        try {
            sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ companyLogo: this.companyLogo, userProfile: this.userProfile }));
        } catch (e) {
            // data URLs of big photos can exceed the storage quota - the picture itself is still kept in memory
            console.error('Failed to save draft_profile_pics', e);
        }
    }

    @HostListener('window:keydown', ['$event'])
    onKeyDown(e: KeyboardEvent): void {
        if (e.key === 'Escape' && this.cropModalOpen) {
            this.cropModalOpen = false;
        }
    }

    private _isAccepted(file: File | undefined | null): file is File {
        return !!file && (file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/jpg');
    }

    private _take(file: File, type: PictureType): void {
        const url = URL.createObjectURL(file);
        if (type === 'companyLogo') {
            this.rawCompanyLogo = url;
        } else {
            this.rawUserProfile = url;
        }
        this.openCropModal(url, type);
    }

    openCropModal(url: string, type: PictureType): void {
        this.currentImage = url;
        this.currentType = type;
        this.cropModalOpen = true;
    }

    onBoxClick(type: PictureType): void {
        if (type === 'companyLogo') {
            if (this.companyLogo) {
                this.openCropModal(this.rawCompanyLogo || this.companyLogo, 'companyLogo');
            } else {
                this.logoInput?.nativeElement.click();
            }
        } else if (this.userProfile) {
            this.openCropModal(this.rawUserProfile || this.userProfile, 'userProfile');
        } else {
            this.profileInput?.nativeElement.click();
        }
    }

    onFileChange(e: Event, type: PictureType): void {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        if (this._isAccepted(file)) {
            this._take(file, type);
        }
        // reset so choosing the same file again fires change
        input.value = '';
    }

    onDragOver(e: DragEvent, type: PictureType): void {
        e.preventDefault();
        if (type === 'companyLogo') {
            this.isDraggingLogo = true;
        } else {
            this.isDraggingProfile = true;
        }
    }

    onDragLeave(type: PictureType): void {
        if (type === 'companyLogo') {
            this.isDraggingLogo = false;
        } else {
            this.isDraggingProfile = false;
        }
    }

    onDrop(e: DragEvent, type: PictureType): void {
        e.preventDefault();
        this.onDragLeave(type);
        const file = e.dataTransfer?.files?.[0];
        if (this._isAccepted(file)) {
            this._take(file, type);
        }
    }

    onOverlayClick(e: MouseEvent): void {
        if (e.target === e.currentTarget) {
            this.cropModalOpen = false;
        }
    }

    changeImage(): void {
        if (this.currentType === 'companyLogo') {
            this.logoInput?.nativeElement.click();
        } else {
            this.profileInput?.nativeElement.click();
        }
    }

    async confirmCrop(): Promise<void> {
        try {
            if (!this.currentImage || !this.cropper) {
                return;
            }
            const cropped = await this.cropper.cropToDataUrl();
            if (cropped) {
                if (this.currentType === 'companyLogo') {
                    this.companyLogo = cropped;
                } else {
                    this.userProfile = cropped;
                }
                this._saveDraft();
            }
            this.cropModalOpen = false;
        } catch (e) {
            console.error(e);
        }
    }

    back(): void {
        void this._router.navigateByUrl('/setup-account/social-media');
    }

    /** upload a picked image (data URL) and return its public URL; null when the upload failed */
    private async _upload(scope: 'company-logo' | 'user-avatar', dataUrl: string, name: string): Promise<string | null> {
        try {
            const blob = await (await fetch(dataUrl)).blob();
            const res = await firstValueFrom(this._files.upload(scope, blob, name));
            return res.success && res.url ? res.url : null;
        } catch (error) {
            console.error('Upload error:', error);
            return null;
        }
    }

    async next(): Promise<void> {
        this.isPending = true;
        try {
            let finalCompanyLogoUrl: string | null = null;
            let finalUserProfileUrl: string | null = null;

            if (this.companyLogo && this.companyLogo.startsWith('data:')) {
                const url = await this._upload('company-logo', this.companyLogo, `${Date.now()}_logo.jpg`);
                if (url) {
                    finalCompanyLogoUrl = url;
                }
            } else if (this.companyLogo) {
                finalCompanyLogoUrl = this.companyLogo; // already a URL
            }

            if (this.userProfile && this.userProfile.startsWith('data:')) {
                const url = await this._upload('user-avatar', this.userProfile, `${Date.now()}_profile.jpg`);
                if (url) {
                    finalUserProfileUrl = url;
                }
            } else if (this.userProfile) {
                finalUserProfileUrl = this.userProfile;
            }

            await firstValueFrom(this._setup.saveProfilePictures(finalCompanyLogoUrl, finalUserProfileUrl));
            // rely on the saved URLs when coming back
            sessionStorage.removeItem(DRAFT_KEY);
        } catch (err) {
            console.error('Failed to upload images:', err);
        }

        await firstValueFrom(this._setup.advanceToTerms());
        this.isPending = false;
        void this._router.navigateByUrl('/setup-account/terms');
    }
}
