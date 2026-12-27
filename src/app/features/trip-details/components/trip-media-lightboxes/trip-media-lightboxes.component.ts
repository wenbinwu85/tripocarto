import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {DomSanitizer, type SafeResourceUrl} from '@angular/platform-browser';
import {MatIconModule} from '@angular/material/icon';
import {TripDocument, TripPhoto} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {
  MediaStorageService,
  formatByteSize,
} from '../../../../core/services/media-storage.service';
import {triggerAnchorDownload} from '../../../../core/utils/download.utils';

@Component({
  selector: 'app-trip-media-lightboxes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
  template: `
    @if (previewPhoto(); as photo) {
      <div
        class="no-print fixed inset-0 z-[110] flex items-center justify-center p-6"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.t('details.photoPreviewAria')"
      >
        <button
          type="button"
          [attr.aria-label]="i18n.t('details.closePhotoPreviewAria')"
          (click)="closePhoto.emit()"
          class="fixed inset-0 cursor-default border-0 bg-slate-950/75 backdrop-blur-md"
        ></button>
        <div class="hud-enter relative z-10 flex max-h-[90dvh] max-w-4xl flex-col overflow-hidden rounded-[24px] border border-white/20 bg-slate-950/60 shadow-2xl">
          @if (getPhotoSrc(photo); as src) {
            <img
              [src]="src"
              [alt]="photo.caption || i18n.t('details.tripPhotoAlt')"
              class="max-h-[80dvh] w-auto object-contain"
              referrerpolicy="no-referrer"
            />
          }
          <div class="flex items-center justify-between gap-4 bg-slate-950/80 px-5 py-3 text-white">
            <p class="truncate text-sm font-medium">
              {{ photo.caption || tripName() }}
            </p>
            <button
              type="button"
              (click)="closePhoto.emit()"
              class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              [attr.aria-label]="i18n.t('details.closePreviewAria')"
            >
              <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
            </button>
          </div>
        </div>
      </div>
    }

    @if (previewDoc(); as doc) {
      <div
        class="no-print fixed inset-0 z-[115] flex items-center justify-center p-4 sm:p-6"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="i18n.t('docs.previewModalAria')"
      >
        <button
          type="button"
          [attr.aria-label]="i18n.t('details.closePreviewAria')"
          (click)="closeDoc.emit()"
          class="fixed inset-0 cursor-default border-0 bg-slate-950/75 backdrop-blur-md"
        ></button>
        <div class="hud-enter relative z-10 flex h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-white/15 bg-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
          <div class="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/80 px-5 py-3 text-white">
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ doc.title }}</p>
              <p class="truncate font-mono text-[10px] text-slate-400">
                {{ doc.fileName || i18n.getDocumentTypeLabel(doc.type) }}
                @if (doc.sizeBytes; as sz) {
                  · {{ formatMediaSize(sz) }}
                }
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              @if (previewDocBlobUrl(); as rawBlobUrl) {
                <a
                  [href]="rawBlobUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="hidden items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:inline-flex"
                >
                  <mat-icon class="h-[14px] w-[14px] text-[14px]">open_in_new</mat-icon>
                  <span>{{ i18n.t('docs.openInNewTab') }}</span>
                </a>
                <button
                  type="button"
                  (click)="downloadDocumentAttachment(doc)"
                  class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#d95d39] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#b84323]"
                >
                  <mat-icon class="h-[14px] w-[14px] text-[14px]">download</mat-icon>
                  <span>{{ i18n.t('docs.downloadAttachment') }}</span>
                </button>
              }
              <button
                type="button"
                (click)="closeDoc.emit()"
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                [attr.aria-label]="i18n.t('details.closePreviewAria')"
              >
                <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
              </button>
            </div>
          </div>

          <div class="flex flex-1 items-center justify-center overflow-auto bg-slate-900 p-2 dark:bg-slate-900 dark:text-white">
            @if (isLoadingDocPreview()) {
              <mat-icon class="animate-spin text-3xl text-slate-400">refresh</mat-icon>
            } @else if (previewDocBlobUrl(); as rawBlobUrl) {
              @if (doc.mimeType?.startsWith('image/')) {
                <img
                  [src]="rawBlobUrl"
                  [alt]="doc.title"
                  class="max-h-full max-w-full rounded-lg object-contain"
                />
              } @else if (previewDocSafeUrl(); as safeUrl) {
                <iframe
                  [src]="safeUrl"
                  [title]="doc.fileName || doc.title"
                  class="h-full w-full rounded-lg border-0 bg-white"
                ></iframe>
              }
            } @else {
              <p class="px-6 text-center text-sm text-slate-300">
                {{ i18n.t('docs.attachmentUnavailable') }}
              </p>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class TripMediaLightboxesComponent {
  readonly tripName = input.required<string>();
  readonly previewPhoto = input<TripPhoto | null>(null);
  readonly previewDoc = input<TripDocument | null>(null);

  readonly closePhoto = output<void>();
  readonly closeDoc = output<void>();

  private readonly mediaStorage = inject(MediaStorageService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);

  readonly previewDocBlobUrl = signal<string | null>(null);
  readonly previewDocSafeUrl = signal<SafeResourceUrl | null>(null);
  readonly isLoadingDocPreview = signal(false);

  constructor() {
    effect(onCleanup => {
      const doc = this.previewDoc();
      this.previewDocBlobUrl.set(null);
      this.previewDocSafeUrl.set(null);
      if (!doc?.mediaId || !this.isBrowser) {
        this.isLoadingDocPreview.set(false);
        return;
      }

      let cancelled = false;
      this.isLoadingDocPreview.set(true);
      void this.mediaStorage
        .ensureObjectUrl(doc.mediaId)
        .then(blobUrl => {
          if (cancelled) return;
          if (blobUrl && blobUrl.startsWith('blob:')) {
            this.previewDocBlobUrl.set(blobUrl);
            this.previewDocSafeUrl.set(
              this.sanitizer.bypassSecurityTrustResourceUrl(blobUrl),
            );
          }
        })
        .finally(() => {
          if (!cancelled) {
            this.isLoadingDocPreview.set(false);
          }
        });

      onCleanup(() => {
        cancelled = true;
      });
    });
  }

  protected onEscape(): void {
    if (this.previewDoc()) {
      this.closeDoc.emit();
      return;
    }
    if (this.previewPhoto()) {
      this.closePhoto.emit();
    }
  }

  protected getPhotoSrc(photo: TripPhoto): string {
    if (photo.mediaId) {
      return this.mediaStorage.objectUrls()[photo.mediaId] ?? '';
    }
    return photo.url ?? '';
  }

  protected formatMediaSize(bytes: number): string {
    return formatByteSize(bytes);
  }

  protected async downloadDocumentAttachment(doc: TripDocument): Promise<void> {
    if (!doc.mediaId) return;
    const blobUrl = await this.mediaStorage.ensureObjectUrl(doc.mediaId);
    if (!blobUrl || !blobUrl.startsWith('blob:')) return;
    triggerAnchorDownload(blobUrl, doc.fileName || doc.title);
  }
}
