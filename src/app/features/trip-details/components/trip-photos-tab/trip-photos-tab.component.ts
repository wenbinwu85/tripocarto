import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {Trip, TripPhoto} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {MediaStorageService} from '../../../../core/services/media-storage.service';
import {TripService} from '../../../../core/services/trip.service';

@Component({
  selector: 'app-trip-photos-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="mb-4 flex items-center justify-between">
      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">photo_library</mat-icon>
        {{ i18n.t('photos.heading') }}
      </h2>
      <button
        type="button"
        (click)="addPhoto.emit()"
        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
      >
        {{ i18n.t('photos.addPhoto') }}
      </button>
    </div>

    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      @for (photo of trip().photos; track photo.id) {
        <div class="group relative aspect-square overflow-hidden rounded-2xl border border-slate-900/8 bg-slate-100 shadow-sm">
          <button
            type="button"
            (click)="previewPhoto.emit(photo)"
            class="block h-full w-full cursor-pointer border-0 bg-transparent p-0"
            [attr.aria-label]="
              i18n.t('details.previewPhotoAria', {
                caption: photo.caption || i18n.t('details.tripPhotoAlt'),
              })
            "
          >
            @if (getPhotoSrc(photo); as src) {
              <img
                [src]="src"
                [alt]="photo.caption || i18n.t('details.tripPhotoAlt')"
                class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                referrerpolicy="no-referrer"
              />
            } @else {
              <div class="flex h-full w-full items-center justify-center bg-[#f3f0ea] text-slate-400">
                <mat-icon class="animate-spin text-xl">refresh</mat-icon>
              </div>
            }
          </button>
          @if (photo.mediaId) {
            <span class="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-0.5 rounded-full bg-slate-900/75 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-white backdrop-blur">
              <mat-icon class="h-[10px] w-[10px] text-[10px]">offline_pin</mat-icon>
              <span>{{ i18n.t('photos.offlineBadge') }}</span>
            </span>
          }
          @if (photo.caption) {
            <div class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent p-2.5 opacity-100 transition-opacity group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
              <p class="truncate text-xs font-medium text-white">
                {{ photo.caption }}
              </p>
            </div>
          }
          <div class="absolute top-2 right-2 flex gap-1.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
            <button
              type="button"
              (click)="editPhoto.emit(photo.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-sm backdrop-blur hover:bg-white active:scale-95 lg:h-8 lg:w-8"
              [attr.aria-label]="i18n.t('photos.editPhotoAria')"
            >
              <mat-icon class="block h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">edit</mat-icon>
            </button>
            <button
              type="button"
              (click)="removePhoto(photo.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/90 text-red-600 shadow-sm backdrop-blur hover:bg-white active:scale-95 lg:h-8 lg:w-8"
              [attr.aria-label]="i18n.t('photos.removePhotoAria')"
            >
              <mat-icon class="block h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">delete</mat-icon>
            </button>
          </div>
        </div>
      } @empty {
        <div class="col-span-full rounded-2xl border border-dashed border-slate-900/15 bg-white/50 py-10 text-center text-slate-500">
          <mat-icon class="mb-2 text-3xl opacity-50">add_a_photo</mat-icon>
          <p class="text-xs">{{ i18n.t('photos.noPhotos') }}</p>
        </div>
      }
    </div>
  `,
})
export class TripPhotosTabComponent {
  readonly trip = input.required<Trip>();
  readonly addPhoto = output<void>();
  readonly editPhoto = output<string>();
  readonly previewPhoto = output<TripPhoto>();

  private readonly mediaStorage = inject(MediaStorageService);
  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  protected getPhotoSrc(photo: TripPhoto): string {
    if (photo.mediaId) {
      return this.mediaStorage.objectUrls()[photo.mediaId] ?? '';
    }
    return photo.url ?? '';
  }

  protected removePhoto(photoId: string): void {
    this.tripService.removeTripPhoto(this.trip().id, photoId);
  }
}
