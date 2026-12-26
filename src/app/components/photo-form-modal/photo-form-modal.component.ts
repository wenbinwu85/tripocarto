import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../services/i18n.service';
import {
  MediaStorageService,
  type PreparedPhotoBlob,
  formatByteSize,
} from '../../services/media-storage.service';
import {TripService} from '../../services/trip.service';

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

const httpUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  if (!value) return null;
  return HTTP_URL_RE.test(value) ? null : {invalidUrl: true};
};

@Component({
  selector: 'app-photo-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  host: {
    '(document:keydown.escape)': 'closeModal.emit()',
  },
  template: `
    <div
      class="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title"
    >
      <button
        type="button"
        [attr.aria-label]="i18n.t('common.closeModal')"
        (click)="closeModal.emit()"
        class="fixed inset-0 cursor-default border-0 bg-slate-950/35 backdrop-blur-md"
      ></button>

      <div
        class="hud-glass-elevated hud-sheet-enter sm:hud-enter relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none sm:max-w-md sm:rounded-[24px]"
      >
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <h2 id="photo-modal-title" class="font-serif text-lg font-semibold text-slate-900">
            {{ photoId() ? i18n.t('photoModal.editTitle') : i18n.t('photoModal.addTitle') }}
          </h2>
          <button
            type="button"
            (click)="closeModal.emit()"
            [attr.aria-label]="i18n.t('common.close')"
            class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600"
          >
            <mat-icon class="flex h-5 w-5 items-center justify-center text-xl">close</mat-icon>
          </button>
        </div>

        <!-- Mode Switcher -->
        <div class="grid grid-cols-2 gap-1 border-b border-slate-900/8 bg-white/45 p-2">
          <button
            type="button"
            (click)="setMode('upload')"
            class="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all"
            [class]="
              sourceMode() === 'upload'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            "
          >
            <mat-icon class="h-[15px] w-[15px] text-[15px]">upload</mat-icon>
            <span>{{ i18n.t('photoModal.tabUpload') }}</span>
          </button>
          <button
            type="button"
            (click)="setMode('url')"
            class="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all"
            [class]="
              sourceMode() === 'url'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            "
          >
            <mat-icon class="h-[15px] w-[15px] text-[15px]">link</mat-icon>
            <span>{{ i18n.t('photoModal.tabUrl') }}</span>
          </button>
        </div>

        <div class="hud-scrollbar overflow-y-auto p-6">
          <form
            id="photo-form"
            [formGroup]="photoForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            @if (sourceMode() === 'upload') {
              <div class="flex flex-col gap-2">
                <input
                  #fileInput
                  id="photoFileInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  class="hidden"
                  (change)="onFileInputChange($event)"
                />

                @if (activeUploadPreview(); as preview) {
                  <div class="relative overflow-hidden rounded-xl border border-slate-900/12 bg-slate-50">
                    <img
                      [src]="preview"
                      [alt]="i18n.t('photoModal.previewAlt')"
                      class="h-44 w-full object-cover"
                    />
                    <button
                      type="button"
                      (click)="fileInput.click()"
                      class="absolute right-2 bottom-2 flex cursor-pointer items-center gap-1 rounded-full bg-slate-900/80 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur transition-colors hover:bg-[#d95d39]"
                    >
                      <mat-icon class="h-[13px] w-[13px] text-[13px]">swap_horiz</mat-icon>
                      <span>{{ i18n.t('photoModal.replaceFile') }}</span>
                    </button>
                  </div>
                  @if (uploadSizeSummary(); as summary) {
                    <p class="flex items-center gap-1.5 font-mono text-[10.5px] font-medium text-emerald-700">
                      <mat-icon class="h-[13px] w-[13px] text-[13px]">offline_pin</mat-icon>
                      <span>{{ summary }}</span>
                    </p>
                  }
                } @else {
                  <button
                    type="button"
                    (click)="fileInput.click()"
                    (dragover)="onDragOver($event)"
                    (dragleave)="isDragging.set(false)"
                    (drop)="onDrop($event)"
                    class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors"
                    [class]="
                      isDragging()
                        ? 'border-[#d95d39] bg-[#d95d39]/8'
                        : 'border-slate-900/15 bg-white/75 hover:border-[#d95d39]/60 hover:bg-white'
                    "
                  >
                    @if (isCompressing()) {
                      <mat-icon class="h-7 w-7 animate-spin text-[28px] text-[#d95d39]">
                        refresh
                      </mat-icon>
                      <span class="text-xs font-medium text-slate-600">
                        {{ i18n.t('photoModal.compressing') }}
                      </span>
                    } @else {
                      <span class="flex h-10 w-10 items-center justify-center rounded-full bg-[#f3f0ea] text-[#d95d39]">
                        <mat-icon class="h-[22px] w-[22px] text-[22px]">add_a_photo</mat-icon>
                      </span>
                      <span class="text-sm font-semibold text-slate-800">
                        {{ i18n.t('photoModal.dropzoneTitle') }}
                      </span>
                      <span class="font-mono text-[10px] text-slate-500">
                        {{ i18n.t('photoModal.dropzoneHint') }}
                      </span>
                    }
                  </button>
                }

                @if (fileError()) {
                  <p class="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700">
                    {{ fileError() }}
                  </p>
                }
              </div>
            } @else {
              <div class="flex flex-col gap-1.5">
                <label for="photoUrl" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('photoModal.urlLabel') }}
                </label>
                <input
                  id="photoUrl"
                  type="url"
                  formControlName="url"
                  placeholder="https://..."
                  class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
                @if (
                  photoForm.controls.url.hasError('invalidUrl') &&
                  (photoForm.controls.url.touched || photoForm.controls.url.dirty)
                ) {
                  <p class="text-xs text-red-600">
                    {{ i18n.t('photoModal.invalidUrl') }}
                  </p>
                }
              </div>

              @if (previewUrl() && !previewFailed()) {
                <div class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img
                    [src]="previewUrl()"
                    [alt]="i18n.t('photoModal.previewAlt')"
                    class="h-40 w-full object-cover"
                    referrerpolicy="no-referrer"
                    (error)="previewFailed.set(true)"
                  />
                </div>
              } @else if (previewUrl() && previewFailed()) {
                <p class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  {{ i18n.t('photoModal.previewFailed') }}
                </p>
              }
            }

            <div class="flex flex-col gap-1.5">
              <label for="photoCaption" class="text-sm font-medium text-slate-700">
                {{ i18n.t('photoModal.captionLabel') }}
              </label>
              <input
                id="photoCaption"
                type="text"
                formControlName="caption"
                [placeholder]="i18n.t('photoModal.captionPlaceholder')"
                class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
              />
            </div>
          </form>
        </div>

        <div class="flex justify-end gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          <button
            type="button"
            (click)="closeModal.emit()"
            class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
          >
            {{ i18n.t('common.cancel') }}
          </button>
          <button
            type="submit"
            form="photo-form"
            [disabled]="!canSubmit()"
            class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
          >
            {{ photoId() ? i18n.t('common.saveChanges') : i18n.t('photoModal.addTitle') }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class PhotoFormModalComponent implements OnInit, OnDestroy {
  readonly tripId = input.required<string>();
  readonly photoId = input<string | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly mediaStorage = inject(MediaStorageService);
  readonly i18n = inject(I18nService);

  protected readonly sourceMode = signal<'upload' | 'url'>('upload');
  protected readonly previewUrl = signal('');
  protected readonly previewFailed = signal(false);

  protected readonly pendingBlob = signal<PreparedPhotoBlob | null>(null);
  protected readonly pendingPreviewUrl = signal('');
  protected readonly existingMediaId = signal<string | null>(null);
  protected readonly existingSizeBytes = signal<number | null>(null);
  protected readonly isCompressing = signal(false);
  protected readonly isDragging = signal(false);
  protected readonly fileError = signal('');
  protected readonly isSaving = signal(false);

  private readonly urlValue = signal('');

  readonly photoForm = this.fb.group({
    url: ['', [httpUrlValidator]],
    caption: ['', Validators.maxLength(100)],
  });

  protected readonly activeUploadPreview = computed(() => {
    const pending = this.pendingPreviewUrl();
    if (pending) return pending;
    const mediaId = this.existingMediaId();
    if (mediaId) {
      return this.mediaStorage.objectUrls()[mediaId] ?? '';
    }
    return '';
  });

  protected readonly uploadSizeSummary = computed(() => {
    const pending = this.pendingBlob();
    if (pending) {
      if (pending.sizeBytes < pending.originalSizeBytes) {
        return this.i18n.t('photoModal.compressedSummary', {
          original: formatByteSize(pending.originalSizeBytes),
          compressed: formatByteSize(pending.sizeBytes),
        });
      }
      return this.i18n.t('photoModal.fileSizeSummary', {
        size: formatByteSize(pending.sizeBytes),
      });
    }
    if (this.existingMediaId()) {
      const bytes = this.existingSizeBytes();
      return bytes
        ? this.i18n.t('photoModal.fileSizeSummary', {
            size: formatByteSize(bytes),
          })
        : this.i18n.t('photoModal.existingOffline');
    }
    return '';
  });

  protected readonly canSubmit = computed(() => {
    if (this.isCompressing() || this.isSaving()) return false;
    if (this.sourceMode() === 'upload') {
      return Boolean(this.pendingBlob() || this.existingMediaId());
    }
    const url = this.urlValue().trim();
    return HTTP_URL_RE.test(url);
  });

  constructor() {
    this.photoForm.controls.url.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(raw => {
        const trimmed = (raw ?? '').trim();
        this.urlValue.set(trimmed);
        this.previewFailed.set(false);
        this.previewUrl.set(HTTP_URL_RE.test(trimmed) ? trimmed : '');
      });
  }

  ngOnInit(): void {
    const id = this.photoId();
    if (!id) return;

    const trip = this.tripService.getTrip(this.tripId());
    const photo = trip?.photos.find(p => p.id === id);
    if (!photo) return;

    this.photoForm.patchValue({
      url: photo.url || '',
      caption: photo.caption || '',
    });

    if (photo.mediaId) {
      this.sourceMode.set('upload');
      this.existingMediaId.set(photo.mediaId);
      this.existingSizeBytes.set(photo.sizeBytes ?? null);
      void this.mediaStorage.ensureObjectUrl(photo.mediaId);
    } else if (photo.url) {
      this.sourceMode.set('url');
    }
  }

  ngOnDestroy(): void {
    this.revokePendingPreview();
  }

  protected setMode(mode: 'upload' | 'url'): void {
    this.sourceMode.set(mode);
    this.fileError.set('');
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.handleSelectedFile(file);
    }
  }

  protected onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void this.handleSelectedFile(file);
    }
  }

  protected async handleSelectedFile(file: File): Promise<void> {
    this.fileError.set('');
    const validationError = this.mediaStorage.validatePhotoFile(file);
    if (validationError === 'invalidType') {
      this.fileError.set(this.i18n.t('photoModal.invalidType'));
      return;
    }
    if (validationError === 'tooLarge') {
      this.fileError.set(this.i18n.t('photoModal.fileTooLarge'));
      return;
    }

    this.isCompressing.set(true);
    try {
      const prepared = await this.mediaStorage.preparePhotoBlob(file);
      this.revokePendingPreview();
      this.pendingBlob.set(prepared);
      if (typeof URL.createObjectURL === 'function') {
        this.pendingPreviewUrl.set(URL.createObjectURL(prepared.blob));
      }
    } finally {
      this.isCompressing.set(false);
    }
  }

  async onSubmit(): Promise<void> {
    if (!this.canSubmit()) return;

    const tripId = this.tripId();
    const id = this.photoId();
    const caption = (this.photoForm.value.caption ?? '').trim() || undefined;

    this.isSaving.set(true);
    try {
      if (this.sourceMode() === 'upload') {
        const pending = this.pendingBlob();
        if (pending) {
          const saved = await this.mediaStorage.saveBlob(pending.blob, {
            mimeType: pending.mimeType,
            fileName: pending.fileName,
          });
          if (id) {
            this.tripService.updateTripPhoto(tripId, id, {
              url: undefined,
              mediaId: saved.mediaId,
              mimeType: saved.mimeType,
              sizeBytes: saved.sizeBytes,
              caption,
            });
          } else {
            this.tripService.addTripPhoto(tripId, {
              mediaId: saved.mediaId,
              mimeType: saved.mimeType,
              sizeBytes: saved.sizeBytes,
              caption,
            });
          }
        } else if (id && this.existingMediaId()) {
          this.tripService.updateTripPhoto(tripId, id, {caption});
        }
      } else {
        const url = (this.photoForm.value.url ?? '').trim();
        if (!HTTP_URL_RE.test(url)) return;
        if (id) {
          this.tripService.updateTripPhoto(tripId, id, {
            url,
            mediaId: undefined,
            mimeType: undefined,
            sizeBytes: undefined,
            caption,
          });
        } else {
          this.tripService.addTripPhoto(tripId, {url, caption});
        }
      }
      this.closeModal.emit();
    } finally {
      this.isSaving.set(false);
    }
  }

  private revokePendingPreview(): void {
    const url = this.pendingPreviewUrl();
    if (url && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
    this.pendingPreviewUrl.set('');
  }
}
