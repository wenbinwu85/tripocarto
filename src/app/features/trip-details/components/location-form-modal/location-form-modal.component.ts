import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  tap,
} from 'rxjs';
import {GeoPoint} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {nonEmptyTrimmedValidator} from '../../../../core/utils/form-validators';
import {ModalShellComponent} from '../../../../shared/components/modal-shell/modal-shell.component';

@Component({
  selector: 'app-location-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="stopId() ? i18n.t('locationModal.editStopTitle') : i18n.t('locationModal.addStopTitle')"
      titleId="location-modal-title"
      (closeModal)="closeModal.emit()"
    >
      <form
        id="location-form"
        [formGroup]="stopForm"
        (ngSubmit)="onSubmit()"
        class="flex flex-col gap-4"
      >
        <div class="relative flex flex-col gap-1.5">
          <label for="placeSearch" class="text-sm font-medium text-slate-700">
            {{ i18n.t('locationModal.searchLabel') }}
          </label>
          <div class="relative">
            <mat-icon
              class="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-[18px] text-slate-400"
            >
              search
            </mat-icon>
            <input
              id="placeSearch"
              type="text"
              [value]="searchQuery()"
              (input)="onSearchInput($event)"
              [placeholder]="i18n.t('locationModal.searchPlaceholder')"
              class="w-full rounded-xl border border-slate-900/15 bg-white py-2 pr-9 pl-9 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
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
              class="absolute top-full right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-900/12 bg-white shadow-lg"
            >
              @for (result of searchResults(); track result.displayName + result.lat + result.lng) {
                <button
                  type="button"
                  (click)="selectPlace(result)"
                  class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-[#f3f0ea]"
                >
                  <span class="truncate font-medium text-slate-800">
                    {{ result.displayName }}
                  </span>
                  <span class="shrink-0 font-mono text-[10.5px] text-slate-400">
                    {{ result.lat.toFixed(2) }}, {{ result.lng.toFixed(2) }}
                  </span>
                </button>
              }
            </div>
          }
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="locName" class="text-sm font-medium text-slate-700">
            {{ i18n.t('locationModal.stopNameLabel') }}
          </label>
          <input
            id="locName"
            type="text"
            formControlName="name"
            [placeholder]="i18n.t('locationModal.namePlaceholder')"
            class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          />
        </div>

        <!-- Optional Hotel / Base Camp (stay) -->
        <div class="relative flex flex-col gap-1.5">
          <label for="staySearch" class="text-sm font-medium text-slate-700">
            {{ i18n.t('locationModal.hotelLabel') }}
          </label>

          @if (selectedStay(); as stay) {
            <div class="flex items-center justify-between gap-2 rounded-xl border border-slate-900/12 bg-[#f3f0ea]/70 px-3 py-2">
              <div class="flex min-w-0 items-center gap-2">
                <mat-icon class="h-[18px] w-[18px] shrink-0 text-[18px] text-[#d95d39]">hotel</mat-icon>
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium text-slate-900">{{ stay.name }}</p>
                  @if (stay.address) {
                    <p class="truncate text-[11px] text-slate-500">{{ stay.address }}</p>
                  }
                </div>
              </div>
              <button
                type="button"
                (click)="clearStay()"
                [attr.aria-label]="i18n.t('stay.clearHotel')"
                class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/8 hover:text-slate-800 sm:h-8 sm:w-8"
              >
                <mat-icon class="h-[16px] w-[16px] text-[16px]">close</mat-icon>
              </button>
            </div>
          }

          <div class="relative">
            <mat-icon
              class="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-[18px] text-slate-400"
            >
              hotel
            </mat-icon>
            <input
              id="staySearch"
              type="text"
              [value]="staySearchQuery()"
              (input)="onStaySearchInput($event)"
              [placeholder]="i18n.t('stay.hotelPlaceholder')"
              class="w-full rounded-xl border border-slate-900/15 bg-white py-2 pr-9 pl-9 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            />
            @if (isSearchingStay()) {
              <mat-icon
                class="absolute top-1/2 right-3 h-[16px] w-[16px] -translate-y-1/2 animate-spin text-[16px] text-slate-400"
              >
                refresh
              </mat-icon>
            }
          </div>

          @if (staySearchResults().length > 0) {
            <div
              class="absolute top-full right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-900/12 bg-white shadow-lg"
            >
              @for (result of staySearchResults(); track result.displayName + result.lat + result.lng) {
                <button
                  type="button"
                  (click)="selectStay(result)"
                  class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-[#f3f0ea]"
                >
                  <span class="truncate font-medium text-slate-800">
                    {{ result.displayName }}
                  </span>
                  <span class="shrink-0 font-mono text-[10.5px] text-slate-400">
                    {{ result.lat.toFixed(2) }}, {{ result.lng.toFixed(2) }}
                  </span>
                </button>
              }
            </div>
          }
        </div>

        <!-- Read-only coordinate pill + collapsible advanced coordinates -->
        <div class="flex flex-col gap-2">
          <div class="inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-900/10 bg-[#f3f0ea]/70 px-2.5 py-1 font-mono text-[11px] text-slate-600">
            <mat-icon class="h-[14px] w-[14px] text-[14px] text-slate-400">pin_drop</mat-icon>
            <span>{{ coordsSummary() || i18n.t('locationModal.coordsEmpty') }}</span>
          </div>

          <details class="rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-3.5 py-2.5">
            <summary class="flex min-h-10 cursor-pointer select-none items-center text-xs font-semibold text-slate-700 hover:text-slate-950 sm:min-h-8">
              {{ i18n.t('locationModal.coordsAdvanced') }}
            </summary>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <div class="flex flex-col gap-1.5">
                <label for="locLat" class="text-xs font-medium text-slate-700">
                  {{ i18n.t('locationModal.latLabel') }}
                </label>
                <input
                  id="locLat"
                  type="number"
                  formControlName="lat"
                  step="any"
                  placeholder="41.8902"
                  class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="locLng" class="text-xs font-medium text-slate-700">
                  {{ i18n.t('locationModal.lngLabel') }}
                </label>
                <input
                  id="locLng"
                  type="number"
                  formControlName="lng"
                  step="any"
                  placeholder="12.4922"
                  class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
              </div>
            </div>
          </details>
        </div>

        <p class="text-xs italic text-slate-500">
          {{ i18n.t('locationModal.stopTip') }}
        </p>
      </form>

      <ng-container modalFooter>
        <button
          type="button"
          (click)="closeModal.emit()"
          class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
        >
          {{ i18n.t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="location-form"
          [disabled]="stopForm.invalid"
          class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
        >
          {{ stopId() ? i18n.t('common.saveChanges') : i18n.t('locationModal.addButton') }}
        </button>
      </ng-container>
    </app-modal-shell>
  `,
})
export class LocationFormModalComponent implements OnInit {
  readonly tripId = input.required<string>();
  readonly stopId = input<string | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);
  private readonly search$ = new Subject<string>();
  private readonly staySearch$ = new Subject<string>();

  protected readonly searchQuery = signal('');
  protected readonly searchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);

  protected readonly selectedStay = signal<GeoPoint | undefined>(undefined);
  protected readonly staySearchQuery = signal('');
  protected readonly staySearchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingStay = signal(false);

  private readonly selectedCountryCode = signal<string | undefined>(undefined);
  private readonly selectedCountryName = signal<string | undefined>(undefined);
  private lastPickedName = '';
  private readonly latValue = signal<number | null>(null);
  private readonly lngValue = signal<number | null>(null);

  protected readonly coordsSummary = computed<string | null>(() => {
    const lat = this.latValue();
    const lng = this.lngValue();
    if (
      lat === null ||
      lng === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      return null;
    }
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  });

  readonly stopForm = this.fb.group({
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
    this.stopForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(val => {
      const nextLat =
        val.lat === null || val.lat === undefined ? null : Number(val.lat);
      const nextLng =
        val.lng === null || val.lng === undefined ? null : Number(val.lng);
      this.latValue.set(
        nextLat !== null && Number.isFinite(nextLat) ? nextLat : null,
      );
      this.lngValue.set(
        nextLng !== null && Number.isFinite(nextLng) ? nextLng : null,
      );
      const currentName = (val.name ?? '').trim();
      if (this.lastPickedName && currentName !== this.lastPickedName) {
        this.selectedCountryCode.set(undefined);
        this.selectedCountryName.set(undefined);
        this.lastPickedName = '';
      }
    });

    this.search$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(query => this.isSearching.set(query.trim().length >= 2)),
        switchMap(query => this.geocodingService.searchAll(query)),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.searchResults.set(results);
        this.isSearching.set(false);
      });

    this.staySearch$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(query => this.isSearchingStay.set(query.trim().length >= 2)),
        switchMap(query => {
          const lat = this.latValue();
          const lng = this.lngValue();
          const bias =
            lat !== null &&
            lng !== null &&
            Number.isFinite(lat) &&
            Number.isFinite(lng)
              ? {lat, lng}
              : undefined;
          return this.geocodingService.searchVenues(query, bias);
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.staySearchResults.set(results);
        this.isSearchingStay.set(false);
      });
  }

  ngOnInit(): void {
    const targetStopId = this.stopId();
    if (!targetStopId) return;

    const trip = this.tripService.getTrip(this.tripId());
    const stop = trip?.stops.find(s => s.id === targetStopId);
    if (!stop) return;

    this.selectedCountryCode.set(stop.countryCode);
    this.selectedCountryName.set(stop.countryName);
    this.selectedStay.set(stop.stay ? {...stop.stay} : undefined);
    this.lastPickedName = stop.name.trim();
    this.stopForm.patchValue({
      name: stop.name,
      lat: stop.lat,
      lng: stop.lng,
    });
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
    this.lastPickedName = result.displayName.trim();
    this.selectedCountryCode.set(result.countryCode);
    this.selectedCountryName.set(result.country);
    this.stopForm.patchValue({
      name: result.displayName,
      lat: result.lat,
      lng: result.lng,
    });
    this.searchQuery.set(result.displayName);
    this.searchResults.set([]);
  }

  protected onStaySearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.staySearchQuery.set(value);
    if (value.trim().length < 2) {
      this.staySearchResults.set([]);
      this.isSearchingStay.set(false);
    }
    this.staySearch$.next(value);
  }

  protected selectStay(result: GeocodingResult): void {
    this.selectedStay.set({
      name: result.name,
      lat: result.lat,
      lng: result.lng,
      address:
        result.displayName !== result.name ? result.displayName : undefined,
    });
    this.staySearchQuery.set('');
    this.staySearchResults.set([]);
  }

  protected clearStay(): void {
    this.selectedStay.set(undefined);
  }

  onSubmit(): void {
    if (this.stopForm.invalid) return;

    const formValue = this.stopForm.value;
    const trimmedName = (formValue.name ?? '').trim();
    const lat = Number(formValue.lat);
    const lng = Number(formValue.lng);
    const targetStopId = this.stopId();

    if (targetStopId) {
      this.tripService.updateStop(this.tripId(), targetStopId, {
        name: trimmedName,
        lat,
        lng,
        countryCode: this.selectedCountryCode() ?? '',
        countryName: this.selectedCountryName() ?? '',
        stay: this.selectedStay(),
      });
    } else {
      this.tripService.addStop(this.tripId(), {
        name: trimmedName,
        lat,
        lng,
        countryCode: this.selectedCountryCode(),
        countryName: this.selectedCountryName(),
        stay: this.selectedStay(),
      });
    }
    this.closeModal.emit();
  }
}
