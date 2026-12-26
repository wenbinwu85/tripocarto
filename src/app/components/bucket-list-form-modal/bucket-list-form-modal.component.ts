import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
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
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  tap,
} from 'rxjs';
import {
  GeocodingResult,
  GeocodingService,
} from '../../services/geocoding.service';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';
import {BucketListItem} from '../../models/trip.model';

const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

@Component({
  selector: 'app-bucket-list-form-modal',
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
      aria-labelledby="bucket-item-modal-title"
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
          <h2 id="bucket-item-modal-title" class="font-serif text-lg font-semibold text-slate-900">
            {{ item() ? i18n.t('bucketItemModal.editTitle') : i18n.t('bucketItemModal.addTitle') }}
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

        <div class="custom-scrollbar overflow-y-auto p-6">
          <form
            id="bucket-item-form"
            [formGroup]="locationForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            <!-- Place Search -->
            <div class="relative flex flex-col gap-1.5">
              <label for="bucketPlaceSearch" class="text-sm font-medium text-slate-700">
                {{ i18n.t('locationModal.searchLabel') }}
              </label>
              <div class="relative">
                <mat-icon
                  class="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-[18px] text-slate-400"
                >
                  search
                </mat-icon>
                <input
                  id="bucketPlaceSearch"
                  type="text"
                  [value]="searchQuery()"
                  (input)="onSearchInput($event)"
                  [placeholder]="i18n.t('bucketItemModal.searchPlaceholder')"
                  class="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-9 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                @if (isSearching()) {
                  <mat-icon
                    class="absolute top-1/2 right-3 h-[16px] w-[16px] -translate-y-1/2 animate-spin text-[16px] text-slate-400"
                  >
                    refresh
                  </mat-icon>
                }
              </div>

              @if (searchResults().length > 0) {
                <div
                  class="absolute top-full right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg"
                >
                  @for (result of searchResults(); track result.displayName + result.lat + result.lng) {
                    <button
                      type="button"
                      (click)="selectPlace(result)"
                      class="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-blue-50"
                    >
                      <span class="truncate font-medium text-slate-800">
                        {{ result.displayName }}
                      </span>
                      <span class="shrink-0 text-[11px] text-slate-400">
                        {{ result.lat.toFixed(2) }}, {{ result.lng.toFixed(2) }}
                      </span>
                    </button>
                  }
                </div>
              }
            </div>

            <div class="flex flex-col gap-1.5">
              <label for="bucketLocName" class="text-sm font-medium text-slate-700">
                {{ i18n.t('locationModal.nameLabel') }}
              </label>
              <input
                id="bucketLocName"
                type="text"
                formControlName="name"
                [placeholder]="i18n.t('bucketItemModal.namePlaceholder')"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div class="flex flex-col gap-1.5">
                <label for="bucketLat" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('locationModal.latLabel') }}
                </label>
                <input
                  id="bucketLat"
                  type="number"
                  step="any"
                  formControlName="lat"
                  placeholder="e.g., -13.1631"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="bucketLng" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('locationModal.lngLabel') }}
                </label>
                <input
                  id="bucketLng"
                  type="number"
                  step="any"
                  formControlName="lng"
                  placeholder="e.g., -72.5450"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <p class="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <mat-icon class="h-[14px] w-[14px] text-[14px]">info</mat-icon>
              {{ i18n.t('bucketItemModal.tip') }}
            </p>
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
            form="bucket-item-form"
            [disabled]="locationForm.invalid"
            class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
          >
            {{ item() ? i18n.t('common.saveChanges') : i18n.t('locationModal.addButton') }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class BucketListFormModalComponent implements OnInit {
  readonly listId = input.required<string>();
  readonly item = input<BucketListItem | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);
  private readonly search$ = new Subject<string>();

  protected readonly searchQuery = signal('');
  protected readonly searchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);

  readonly locationForm = this.fb.group({
    name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(100)]],
    lat: [
      null as number | null,
      [Validators.required, Validators.min(-90), Validators.max(90)],
    ],
    lng: [
      null as number | null,
      [Validators.required, Validators.min(-180), Validators.max(180)],
    ],
  });

  constructor() {
    this.search$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(query => this.isSearching.set(query.trim().length >= 2)),
        switchMap(query => this.geocodingService.searchPlaces(query)),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.searchResults.set(results);
        this.isSearching.set(false);
      });
  }

  ngOnInit(): void {
    const existing = this.item();
    if (existing) {
      this.locationForm.patchValue({
        name: existing.name,
        lat: existing.lat,
        lng: existing.lng,
      });
    }
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
    if (value.trim().length < 2) {
      this.searchResults.set([]);
      this.isSearching.set(false);
    }
    this.search$.next(value);
  }

  protected selectPlace(result: GeocodingResult): void {
    this.locationForm.patchValue({
      name: result.displayName,
      lat: result.lat,
      lng: result.lng,
    });
    this.searchQuery.set(result.displayName);
    this.searchResults.set([]);
  }

  onSubmit(): void {
    if (this.locationForm.invalid) return;

    const name = (this.locationForm.value.name ?? '').trim();
    const lat = Number(this.locationForm.value.lat);
    const lng = Number(this.locationForm.value.lng);
    const existing = this.item();

    if (existing) {
      this.tripService.updateBucketListItem(this.listId(), {
        ...existing,
        name,
        lat,
        lng,
      });
    } else {
      this.tripService.addBucketListItem(this.listId(), {
        name,
        lat,
        lng,
      });
    }
    this.closeModal.emit();
  }
}
