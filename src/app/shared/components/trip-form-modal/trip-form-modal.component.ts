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
import {
  DEFAULT_CURRENCY,
  PackingPresetId,
  SUPPORTED_CURRENCIES,
  Trip,
  TripStop,
} from '../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../core/services/geocoding.service';
import {I18nService} from '../../../core/services/i18n.service';
import {TripService} from '../../../core/services/trip.service';
import {
  calculateTripDurationDays,
  getDaysUntil,
  shiftDateString,
} from '../../../core/utils/date.utils';
import {
  createDateRangeValidator,
  nonEmptyTrimmedValidator,
} from '../../../core/utils/form-validators';
import {TRIP_COLOR_SWATCHES} from '../../../core/utils/trip-presets';
import {generateId} from '../../../core/utils/trip-reviver.utils';
import {deriveTripSchedule} from '../../../core/utils/trip-schedule.utils';
import {ModalShellComponent} from '../modal-shell/modal-shell.component';

export interface InitialStopDraft {
  name: string;
  lat: number;
  lng: number;
  countryCode?: string;
  countryName?: string;
  daysCount: number;
}

const DEFAULT_INITIAL_STOP_DAYS = 2;
const MAX_STOP_DAYS = 31;

function redistributeStopDays(
  stops: InitialStopDraft[],
  targetDays: number,
): InitialStopDraft[] {
  const count = stops.length;
  if (count === 0) return stops;
  const base = Math.max(1, Math.floor(targetDays / count));
  const remainder = targetDays >= count ? targetDays - base * count : 0;
  return stops.map((stop, idx) => ({
    ...stop,
    daysCount: Math.min(MAX_STOP_DAYS, base + (idx < remainder ? 1 : 0)),
  }));
}

@Component({
  selector: 'app-trip-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, ModalShellComponent],
  templateUrl: './trip-form-modal.component.html',
})
export class TripFormModalComponent implements OnInit {
  readonly tripId = input<string | null>(null);
  readonly closeModal = output<void>();
  readonly tripCreated = output<Trip>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);
  private readonly stopSearch$ = new Subject<string>();

  protected readonly colorSwatches = TRIP_COLOR_SWATCHES;
  protected readonly supportedCurrencies = SUPPORTED_CURRENCIES;
  protected readonly packingPresetIds: PackingPresetId[] = [
    'none',
    'city',
    'beach',
    'international',
  ];

  readonly wizardStep = signal<1 | 2>(1);
  readonly initialStops = signal<InitialStopDraft[]>([]);
  readonly packingPreset = signal<PackingPresetId>('none');

  protected readonly editingTripTotalDays = signal(0);
  protected readonly editingTripTotalNights = signal(0);
  private hasCustomDaySplit = false;

  protected readonly stopSearchQuery = signal('');
  protected readonly stopSearchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingStops = signal(false);

  protected readonly nameLength = signal(0);
  protected readonly statusValue = signal<'planned' | 'past'>('planned');
  protected readonly colorValue = signal('#2563eb');
  protected readonly startDateValue = signal('');
  protected readonly endDateValue = signal('');
  protected readonly budgetCurrencyValue = signal<string>(DEFAULT_CURRENCY);

  readonly tripForm = this.fb.group(
    {
      name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(50)]],
      description: ['', Validators.maxLength(200)],
      status: ['planned' as 'planned' | 'past', Validators.required],
      startDate: [''],
      endDate: [''],
      color: ['#2563eb'],
      budgetTotal: [null as number | null, [Validators.min(0)]],
      budgetCurrency: [DEFAULT_CURRENCY as string],
    },
    {validators: createDateRangeValidator('startDate', 'endDate', 'dateRangeInvalid')},
  );

  protected readonly durationDays = computed(() =>
    calculateTripDurationDays(this.startDateValue(), this.endDateValue()),
  );

  protected readonly derivedEndDate = computed(() => {
    const total = this.editingTripTotalDays();
    const start = this.startDateValue();
    return total > 0 && start ? shiftDateString(start, total - 1) : undefined;
  });

  protected readonly totalAllocatedDays = computed(() =>
    this.initialStops().reduce((sum, stop) => sum + stop.daysCount, 0),
  );

  protected readonly suggestSwitchToPast = computed(() => {
    if (this.statusValue() !== 'planned') return false;
    const end =
      this.editingTripTotalDays() > 0
        ? this.derivedEndDate()
        : this.endDateValue();
    if (!end) return false;
    const days = getDaysUntil(end);
    return days !== null && days < 0;
  });

  constructor() {
    this.tripForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(val => {
      this.nameLength.set((val.name ?? '').length);
      this.statusValue.set(val.status === 'past' ? 'past' : 'planned');
      this.colorValue.set(val.color || '#2563eb');
      this.startDateValue.set(val.startDate || '');
      this.endDateValue.set(val.endDate || '');
      this.budgetCurrencyValue.set(val.budgetCurrency || DEFAULT_CURRENCY);
    });

    this.stopSearch$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(query => this.isSearchingStops.set(query.trim().length >= 2)),
        switchMap(query => this.geocodingService.searchAll(query)),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.stopSearchResults.set(results);
        this.isSearchingStops.set(false);
      });
  }

  ngOnInit(): void {
    const id = this.tripId();
    if (!id) return;

    const trip = this.tripService.getTrip(id);
    if (!trip) return;

    const schedule = deriveTripSchedule(trip);
    this.editingTripTotalDays.set(schedule.totalDays);
    this.editingTripTotalNights.set(schedule.totalNights);

    this.tripForm.patchValue({
      name: trip.name,
      description: trip.description || '',
      status: trip.status,
      startDate: trip.startDate || '',
      // Clear endDate when editing a trip with StopDays so shifting startDate forward never triggers stale dateRangeInvalid errors.
      endDate: schedule.totalDays > 0 ? '' : trip.endDate || '',
      color: trip.color || '#2563eb',
      budgetTotal:
        trip.budget && trip.budget.total > 0 ? trip.budget.total : null,
      budgetCurrency: trip.budget?.currency || DEFAULT_CURRENCY,
    });
  }

  protected setStatus(status: 'planned' | 'past'): void {
    this.tripForm.controls.status.setValue(status);
  }

  protected setColor(hex: string): void {
    this.tripForm.controls.color.setValue(hex);
  }

  protected goToStep2(): void {
    if (!this.tripForm.valid) return;
    const targetDays = this.durationDays();
    if (
      !this.hasCustomDaySplit &&
      targetDays !== null &&
      targetDays > 0 &&
      this.initialStops().length > 0
    ) {
      this.initialStops.update(stops => redistributeStopDays(stops, targetDays));
    }
    this.wizardStep.set(2);
  }

  protected onStopSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.stopSearchQuery.set(value);
    if (value.trim().length < 2) {
      this.stopSearchResults.set([]);
      this.isSearchingStops.set(false);
    }
    this.stopSearch$.next(value);
  }

  protected addInitialStop(result: GeocodingResult): void {
    const targetDays = this.durationDays();
    this.initialStops.update(stops => {
      const currentSum = stops.reduce((sum, s) => sum + s.daysCount, 0);
      const fallbackDays =
        targetDays !== null && targetDays > 0
          ? Math.min(MAX_STOP_DAYS, Math.max(1, targetDays - currentSum))
          : DEFAULT_INITIAL_STOP_DAYS;
      const next: InitialStopDraft[] = [
        ...stops,
        {
          name: result.displayName,
          lat: result.lat,
          lng: result.lng,
          countryCode: result.countryCode,
          countryName: result.country,
          daysCount: fallbackDays,
        },
      ];
      if (!this.hasCustomDaySplit && targetDays !== null && targetDays > 0) {
        return redistributeStopDays(next, targetDays);
      }
      return next;
    });
    this.stopSearchQuery.set('');
    this.stopSearchResults.set([]);
  }

  protected removeInitialStop(index: number): void {
    const targetDays = this.durationDays();
    this.initialStops.update(stops => {
      const next = stops.filter((_, i) => i !== index);
      if (
        !this.hasCustomDaySplit &&
        targetDays !== null &&
        targetDays > 0 &&
        next.length > 0
      ) {
        return redistributeStopDays(next, targetDays);
      }
      return next;
    });
  }

  protected stepInitialStopDays(index: number, delta: number): void {
    this.hasCustomDaySplit = true;
    this.initialStops.update(stops =>
      stops.map((stop, idx) =>
        idx === index
          ? {
              ...stop,
              daysCount: Math.min(
                MAX_STOP_DAYS,
                Math.max(1, stop.daysCount + delta),
              ),
            }
          : stop,
      ),
    );
  }

  onSubmit(): void {
    if (this.tripForm.invalid) return;

    const formValue = this.tripForm.value;
    const trimmedName = (formValue.name ?? '').trim();
    const trimmedDesc = (formValue.description ?? '').trim();
    const rawBudget = formValue.budgetTotal;
    const safeBudget =
      rawBudget !== null &&
      rawBudget !== undefined &&
      Number.isFinite(Number(rawBudget))
        ? Math.max(0, Number(rawBudget))
        : 0;
    const safeCurrency =
      (formValue.budgetCurrency ?? DEFAULT_CURRENCY).trim().toUpperCase() ||
      DEFAULT_CURRENCY;
    const startDate = formValue.startDate || undefined;
    const id = this.tripId();

    if (id) {
      const existingTrip = this.tripService.getTrip(id);
      if (existingTrip) {
        const totalDays = this.editingTripTotalDays();
        const endDate =
          totalDays > 0
            ? startDate
              ? shiftDateString(startDate, totalDays - 1)
              : undefined
            : formValue.endDate || undefined;
        const updatedTrip: Trip = {
          ...existingTrip,
          name: trimmedName,
          description: trimmedDesc,
          status: formValue.status === 'past' ? 'past' : 'planned',
          startDate,
          endDate,
          color: formValue.color || '#2563eb',
          budget: {
            total: safeBudget,
            currency: safeCurrency,
            travelers: existingTrip.budget?.travelers ?? 1,
            expenses: existingTrip.budget?.expenses ?? [],
          },
        };
        this.tripService.updateTrip(updatedTrip);
      }
      this.closeModal.emit();
      return;
    }

    const stops: TripStop[] = this.initialStops().map(stop => ({
      id: generateId(),
      name: stop.name,
      lat: stop.lat,
      lng: stop.lng,
      countryCode: stop.countryCode?.trim().toUpperCase() || undefined,
      countryName: stop.countryName?.trim() || undefined,
      days: Array.from({length: stop.daysCount}, () => ({
        id: generateId(),
        activities: [],
      })),
      ideas: [],
    }));
    const allocatedDays = stops.reduce((sum, s) => sum + s.days.length, 0);
    const endDate =
      allocatedDays > 0
        ? startDate
          ? shiftDateString(startDate, allocatedDays - 1)
          : undefined
        : formValue.endDate || undefined;

    const created = this.tripService.addTrip({
      name: trimmedName,
      description: trimmedDesc,
      status: formValue.status === 'past' ? 'past' : 'planned',
      startDate,
      endDate,
      color: formValue.color || '#2563eb',
      stops,
      legs: [],
      notes: '',
      links: [],
      photos: [],
      budget: {
        total: safeBudget,
        currency: safeCurrency,
        travelers: 1,
        expenses: [],
      },
    });

    const presetId = this.packingPreset();
    if (presetId !== 'none') {
      this.tripService.addPackingItemsBulk(
        created.id,
        this.i18n.getPackingPresetItems(presetId),
      );
    }

    this.tripService.showToast(
      this.i18n.t('toast.createdTrip', {name: created.name}),
    );
    this.tripCreated.emit(this.tripService.getTrip(created.id) ?? created);
    this.closeModal.emit();
  }
}
