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
import {TransportMode} from '../../models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../services/geocoding.service';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';
import {calculateNights, parseLocalDate} from '../../utils/date.utils';

const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

const stayRangeValidator: ValidatorFn = (
  group: AbstractControl,
): ValidationErrors | null => {
  const arrivalRaw = group.get('arrivalDate')?.value as
    | string
    | null
    | undefined;
  const departureRaw = group.get('departureDate')?.value as
    | string
    | null
    | undefined;
  if (!arrivalRaw || !departureRaw) return null;
  const arrival = parseLocalDate(arrivalRaw);
  const departure = parseLocalDate(departureRaw);
  if (!arrival || !departure) return null;
  return departure.getTime() < arrival.getTime()
    ? {stayRangeInvalid: true}
    : null;
};

@Component({
  selector: 'app-location-form-modal',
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
      aria-labelledby="location-modal-title"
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
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <h2 id="location-modal-title" class="font-serif text-lg font-semibold text-slate-900">
            {{ locationId() ? i18n.t('locationModal.editTitle') : i18n.t('locationModal.addTitle') }}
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

        <!-- Body -->
        <div class="custom-scrollbar overflow-y-auto p-6">
          <form
            id="location-form"
            [formGroup]="locationForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            <!-- Place Search -->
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
              <label for="locName" class="text-sm font-medium text-slate-700">
                {{ i18n.t('locationModal.nameLabel') }}
              </label>
              <input
                id="locName"
                type="text"
                formControlName="name"
                [placeholder]="i18n.t('locationModal.namePlaceholder')"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div class="flex flex-col gap-1.5">
                <label for="locLat" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('locationModal.latLabel') }}
                </label>
                <input
                  id="locLat"
                  type="number"
                  formControlName="lat"
                  step="any"
                  placeholder="41.8902"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="locLng" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('locationModal.lngLabel') }}
                </label>
                <input
                  id="locLng"
                  type="number"
                  formControlName="lng"
                  step="any"
                  placeholder="12.4922"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div class="flex flex-col gap-1.5">
                <label for="locArrival" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('locationModal.arrivalDate') }}
                </label>
                <input
                  id="locArrival"
                  type="date"
                  formControlName="arrivalDate"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center justify-between gap-2">
                  <label for="locDeparture" class="text-sm font-medium text-slate-700">
                    {{ i18n.t('locationModal.departureDate') }}
                  </label>
                  @if (nightsCount(); as nights) {
                    <span class="rounded-full bg-[#f3f0ea] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">
                      {{ i18n.formatNightsCount(nights) }}
                    </span>
                  }
                </div>
                <input
                  id="locDeparture"
                  type="date"
                  formControlName="departureDate"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            @if (locationForm.hasError('stayRangeInvalid')) {
              <p class="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700">
                {{ i18n.t('locationModal.stayRangeInvalid') }}
              </p>
            }

            <div class="flex flex-col gap-1.5">
              <label for="locTransport" class="text-sm font-medium text-slate-700">
                {{ i18n.t('locationModal.transportMode') }}
              </label>
              <select
                id="locTransport"
                formControlName="transportMode"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{{ i18n.t('transport.none') }}</option>
                <option value="flight">{{ i18n.t('transport.flight') }}</option>
                <option value="train">{{ i18n.t('transport.train') }}</option>
                <option value="drive">{{ i18n.t('transport.drive') }}</option>
                <option value="ferry">{{ i18n.t('transport.ferry') }}</option>
                <option value="walk">{{ i18n.t('transport.walk') }}</option>
              </select>
            </div>

            <p class="text-xs italic text-slate-500">
              {{ i18n.t('locationModal.tip') }}
            </p>
          </form>
        </div>

        <!-- Footer -->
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
            form="location-form"
            [disabled]="locationForm.invalid"
            class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
          >
            {{ locationId() ? i18n.t('common.saveChanges') : i18n.t('locationModal.addButton') }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .custom-scrollbar::-webkit-scrollbar {
        width: 6px;
      }
      .custom-scrollbar::-webkit-scrollbar-track {
        background: transparent;
      }
      .custom-scrollbar::-webkit-scrollbar-thumb {
        background-color: #cbd5e1;
        border-radius: 20px;
      }
    `,
  ],
})
export class LocationFormModalComponent implements OnInit {
  readonly tripId = input.required<string>();
  readonly locationId = input<string | null>(null);
  readonly currentOrder = input<number>(0);
  readonly initialLat = input<number | null>(null);
  readonly initialLng = input<number | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);
  private readonly search$ = new Subject<string>();

  protected readonly searchQuery = signal('');
  protected readonly searchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);
  private readonly selectedCountryCode = signal<string | undefined>(undefined);
  private readonly selectedCountryName = signal<string | undefined>(undefined);
  private lastPickedName = '';
  private readonly arrivalDateValue = signal('');
  private readonly departureDateValue = signal('');

  protected readonly nightsCount = computed(() =>
    calculateNights(this.arrivalDateValue(), this.departureDateValue()),
  );

  readonly locationForm = this.fb.group(
    {
      name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(100)]],
      lat: [
        null as number | null,
        [Validators.required, Validators.min(-90), Validators.max(90)],
      ],
      lng: [
        null as number | null,
        [Validators.required, Validators.min(-180), Validators.max(180)],
      ],
      arrivalDate: [''],
      departureDate: [''],
      transportMode: ['' as '' | TransportMode],
    },
    {validators: stayRangeValidator},
  );

  constructor() {
    this.locationForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(val => {
      this.arrivalDateValue.set(val.arrivalDate || '');
      this.departureDateValue.set(val.departureDate || '');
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
        switchMap(query => this.geocodingService.searchPlaces(query)),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.searchResults.set(results);
        this.isSearching.set(false);
      });
  }

  ngOnInit(): void {
    const locId = this.locationId();
    if (locId) {
      const trip = this.tripService.getTrip(this.tripId());
      const loc = trip?.locations.find(l => l.id === locId);
      if (loc) {
        this.selectedCountryCode.set(loc.countryCode);
        this.selectedCountryName.set(loc.countryName);
        this.lastPickedName = loc.name.trim();
        this.locationForm.patchValue({
          name: loc.name,
          lat: loc.lat,
          lng: loc.lng,
          arrivalDate: loc.arrivalDate || '',
          departureDate: loc.departureDate || '',
          transportMode: loc.transportMode || '',
        });
        return;
      }
    }

    const lat = this.initialLat();
    const lng = this.initialLng();
    if (lat !== null && lng !== null) {
      this.locationForm.patchValue({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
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
    this.lastPickedName = result.displayName.trim();
    this.selectedCountryCode.set(result.countryCode);
    this.selectedCountryName.set(result.country);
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

    const formValue = this.locationForm.value;
    const trimmedName = (formValue.name ?? '').trim();
    const lat = Number(formValue.lat);
    const lng = Number(formValue.lng);
    const arrivalDate = formValue.arrivalDate?.trim() || undefined;
    const departureDate = formValue.departureDate?.trim() || undefined;
    const transportMode =
      (formValue.transportMode as '' | TransportMode | null | undefined) ||
      undefined;
    const locId = this.locationId();

    if (locId) {
      this.tripService.updateLocation(this.tripId(), locId, {
        name: trimmedName,
        lat,
        lng,
        countryCode: this.selectedCountryCode() ?? '',
        countryName: this.selectedCountryName() ?? '',
        arrivalDate: arrivalDate ?? '',
        departureDate: departureDate ?? '',
        transportMode,
      });
    } else {
      this.tripService.addLocation(this.tripId(), {
        name: trimmedName,
        lat,
        lng,
        order: this.currentOrder(),
        countryCode: this.selectedCountryCode(),
        countryName: this.selectedCountryName(),
        arrivalDate,
        departureDate,
        transportMode,
      });
    }
    this.closeModal.emit();
  }
}
