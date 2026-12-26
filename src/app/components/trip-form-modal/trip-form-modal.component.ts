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
import {differenceInCalendarDays} from 'date-fns';
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  tap,
} from 'rxjs';
import {
  DEFAULT_CURRENCY,
  Location,
  PackingPresetId,
  SUPPORTED_CURRENCIES,
  Trip,
} from '../../models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../services/geocoding.service';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';
import {
  calculateTripDurationDays,
  generateDateRangeStrings,
  getDaysUntil,
  parseLocalDate,
} from '../../utils/date.utils';
import {TRIP_COLOR_SWATCHES} from '../../utils/trip-presets';

const dateRangeValidator: ValidatorFn = (
  group: AbstractControl,
): ValidationErrors | null => {
  const startRaw = group.get('startDate')?.value as string | null | undefined;
  const endRaw = group.get('endDate')?.value as string | null | undefined;
  if (!startRaw || !endRaw) return null;
  const start = parseLocalDate(startRaw);
  const end = parseLocalDate(endRaw);
  if (!start || !end) return null;
  return end.getTime() < start.getTime() ? {dateRangeInvalid: true} : null;
};

const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

@Component({
  selector: 'app-trip-form-modal',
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
      aria-labelledby="trip-modal-title"
    >
      <button
        type="button"
        [attr.aria-label]="i18n.t('common.closeModal')"
        (click)="closeModal.emit()"
        class="fixed inset-0 cursor-default border-0 bg-slate-950/35 backdrop-blur-md"
      ></button>

      <div
        class="hud-glass-elevated hud-sheet-enter sm:hud-enter relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none sm:max-w-lg sm:rounded-[24px]"
      >
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <div>
            <h2 id="trip-modal-title" class="font-serif text-lg font-semibold text-slate-900">
              {{ tripId() ? i18n.t('tripModal.editTitle') : i18n.t('tripModal.createTitle') }}
            </h2>
            @if (!tripId()) {
              <p class="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                {{ i18n.t('tripModal.stepOf', {step: wizardStep()}) }}
              </p>
            }
          </div>
          <button
            type="button"
            (click)="closeModal.emit()"
            [attr.aria-label]="i18n.t('common.close')"
            class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700"
          >
            <mat-icon class="flex h-5 w-5 items-center justify-center text-xl">close</mat-icon>
          </button>
        </div>

        <!-- Step Pills (Create Mode Only) -->
        @if (!tripId()) {
          <div class="grid grid-cols-2 gap-1 border-b border-slate-900/8 bg-white/45 p-2">
            <button
              type="button"
              (click)="wizardStep.set(1)"
              class="min-h-10 cursor-pointer rounded-xl py-2 text-xs font-semibold transition-all"
              [class]="
                wizardStep() === 1
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              "
            >
              {{ i18n.t('tripModal.step1') }}
            </button>
            <button
              type="button"
              [disabled]="tripForm.invalid"
              (click)="goToStep2()"
              class="min-h-10 cursor-pointer rounded-xl py-2 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45"
              [class]="
                wizardStep() === 2
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              "
            >
              {{ i18n.t('tripModal.step2') }}
            </button>
          </div>
        }

        <!-- Body -->
        <div class="hud-scrollbar overflow-y-auto p-6">
          <form
            id="trip-form"
            [formGroup]="tripForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            @if (wizardStep() === 1 || tripId()) {
              <!-- Name + Character Count -->
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center justify-between">
                  <label for="tripName" class="text-sm font-medium text-slate-700">
                    {{ i18n.t('tripModal.nameLabel') }}
                  </label>
                  <span class="font-mono text-[10px] text-slate-400">
                    {{ nameLength() }}/50
                  </span>
                </div>
                <input
                  id="tripName"
                  type="text"
                  formControlName="name"
                  [placeholder]="i18n.t('tripModal.namePlaceholder')"
                  class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
              </div>

              <!-- Description -->
              <div class="flex flex-col gap-1.5">
                <label for="tripDesc" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('tripModal.descLabel') }}
                </label>
                <textarea
                  id="tripDesc"
                  formControlName="description"
                  rows="2"
                  [placeholder]="i18n.t('tripModal.descPlaceholder')"
                  class="w-full resize-none rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                ></textarea>
              </div>

              <!-- Status Segmented Toggle & Budget -->
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-1.5">
                  <span class="text-sm font-medium text-slate-700">
                    {{ i18n.t('tripModal.statusLabel') }}
                  </span>
                  <div class="grid grid-cols-2 gap-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/80 p-1">
                    <button
                      type="button"
                      (click)="setStatus('planned')"
                      class="min-h-10 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all"
                      [class]="
                        statusValue() === 'planned'
                          ? 'bg-[#d95d39] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      "
                    >
                      {{ i18n.t('common.planned') }}
                    </button>
                    <button
                      type="button"
                      (click)="setStatus('past')"
                      class="min-h-10 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all"
                      [class]="
                        statusValue() === 'past'
                          ? 'bg-slate-800 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      "
                    >
                      {{ i18n.t('common.past') }}
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <label for="tripBudget" class="text-sm font-medium text-slate-700">
                    {{ i18n.t('tripModal.budgetLabel') }}
                  </label>
                  <div class="flex gap-1.5">
                    <div class="relative flex-1">
                      <span class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-xs text-slate-400">
                        {{ i18n.getCurrencySymbol(budgetCurrencyValue()) }}
                      </span>
                      <input
                        id="tripBudget"
                        type="number"
                        min="0"
                        step="any"
                        formControlName="budgetTotal"
                        [placeholder]="i18n.t('common.optional')"
                        class="w-full rounded-xl border border-slate-900/15 bg-white py-2 pr-2.5 pl-7 font-mono text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                      />
                    </div>
                    <select
                      id="tripBudgetCurrency"
                      formControlName="budgetCurrency"
                      [attr.aria-label]="i18n.t('tripModal.currencyLabel')"
                      class="w-20 shrink-0 rounded-xl border border-slate-900/15 bg-white px-2 py-2 font-mono text-xs font-semibold text-slate-700 focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                    >
                      @for (code of supportedCurrencies; track code) {
                        <option [value]="code">{{ code }}</option>
                      }
                    </select>
                  </div>
                </div>
              </div>

              <!-- Curated Color Swatches -->
              <div class="flex flex-col gap-1.5">
                <span class="text-sm font-medium text-slate-700">
                  {{ i18n.t('tripModal.colorLabel') }}
                </span>
                <div class="flex flex-wrap items-center gap-2">
                  @for (swatch of colorSwatches; track swatch.hex) {
                    <button
                      type="button"
                      (click)="setColor(swatch.hex)"
                      class="h-7 w-7 cursor-pointer rounded-full border-2 transition-transform hover:scale-110"
                      [style.backgroundColor]="swatch.hex"
                      [class]="
                        colorValue().toLowerCase() === swatch.hex.toLowerCase()
                          ? 'scale-110 border-slate-900 ring-2 ring-slate-900/20'
                          : 'border-white shadow-sm'
                      "
                      [title]="i18n.getColorSwatchLabel(swatch.hex)"
                      [attr.aria-label]="
                        i18n.t('tripModal.selectColorAria', {
                          label: i18n.getColorSwatchLabel(swatch.hex),
                        })
                      "
                      [attr.aria-pressed]="
                        colorValue().toLowerCase() === swatch.hex.toLowerCase()
                      "
                    ></button>
                  }
                  <label
                    class="flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/12 bg-white px-2.5 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-900/25"
                    [title]="i18n.t('tripModal.customColorTitle')"
                  >
                    <input
                      id="tripColor"
                      type="color"
                      formControlName="color"
                      class="h-4 w-4 cursor-pointer rounded border-0 p-0"
                    />
                    <span class="font-mono text-[10px] uppercase">{{ colorValue() }}</span>
                  </label>
                </div>
              </div>

              <!-- Dates + Live Duration Pill -->
              <div class="grid grid-cols-2 gap-4">
                <div class="flex flex-col gap-1.5">
                  <label for="tripStart" class="text-sm font-medium text-slate-700">
                    {{ i18n.t('tripModal.startDateLabel') }}
                  </label>
                  <input
                    id="tripStart"
                    type="date"
                    formControlName="startDate"
                    class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                  />
                </div>
                <div class="flex flex-col gap-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <label for="tripEnd" class="text-sm font-medium text-slate-700">
                      {{ i18n.t('tripModal.endDateLabel') }}
                    </label>
                    @if (durationDays(); as days) {
                      <span class="rounded-full bg-[#f3f0ea] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">
                        {{ i18n.formatDaysCount(days) }}
                      </span>
                    }
                  </div>
                  <input
                    id="tripEnd"
                    type="date"
                    formControlName="endDate"
                    class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                  />
                </div>
              </div>

              @if (tripForm.hasError('dateRangeInvalid')) {
                <p class="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700">
                  {{ i18n.t('tripModal.dateRangeInvalid') }}
                </p>
              }

              @if (suggestSwitchToPast()) {
                <div class="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-900">
                  <span>{{ i18n.t('tripModal.datesAlreadyPassed') }}</span>
                  <button
                    type="button"
                    (click)="setStatus('past')"
                    class="shrink-0 cursor-pointer rounded-full bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#d95d39]"
                  >
                    {{ i18n.t('tripModal.switchToPast') }}
                  </button>
                </div>
              }

              @if (tripId() && startDateDeltaDays() !== 0 && shiftableScheduleCount() > 0) {
                <label class="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#d95d39]/25 bg-[#d95d39]/8 px-3 py-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    [checked]="shiftScheduleWithDates()"
                    (change)="toggleShiftSchedule($event)"
                    class="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-[#d95d39]"
                  />
                  <span>
                    {{
                      i18n.t('tripModal.shiftScheduleLabel', {
                        count: shiftableScheduleCount(),
                        delta: i18n.formatDayDelta(startDateDeltaDays()),
                      })
                    }}
                  </span>
                </label>
              }
            } @else {
              <!-- Step 2: Initial Stops & Setup -->
              <div class="relative flex flex-col gap-1.5">
                <label for="wizardStopSearch" class="text-sm font-medium text-slate-700">
                  {{ i18n.t('tripModal.initialStopsLabel') }}
                </label>
                <div class="relative">
                  <mat-icon
                    class="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-[18px] text-slate-400"
                  >
                    search
                  </mat-icon>
                  <input
                    id="wizardStopSearch"
                    type="text"
                    [value]="stopSearchQuery()"
                    (input)="onStopSearchInput($event)"
                    [placeholder]="i18n.t('tripModal.stopSearchPlaceholder')"
                    class="w-full rounded-xl border border-slate-900/15 bg-white py-2 pr-9 pl-9 text-sm transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                  />
                  @if (isSearchingStops()) {
                    <mat-icon
                      class="absolute top-1/2 right-3 h-[16px] w-[16px] -translate-y-1/2 animate-spin text-[16px] text-slate-400"
                    >
                      refresh
                    </mat-icon>
                  }
                </div>

                @if (stopSearchResults().length > 0) {
                  <div
                    class="absolute top-full right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-900/12 bg-white shadow-lg"
                  >
                    @for (result of stopSearchResults(); track result.displayName + result.lat + result.lng) {
                      <button
                        type="button"
                        (click)="addInitialStop(result)"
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

              @if (initialStops().length > 0) {
                <div class="flex flex-wrap gap-2">
                  @for (stop of initialStops(); track stop.name + stop.lat + stop.lng; let idx = $index) {
                    <div class="inline-flex items-center gap-1.5 rounded-full border border-slate-900/10 bg-white py-1 pr-1.5 pl-2 text-xs font-medium text-slate-800 shadow-sm">
                      <span
                        class="flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9.5px] font-semibold text-white"
                        [style.backgroundColor]="colorValue()"
                      >
                        {{ idx + 1 }}
                      </span>
                      <span class="max-w-[160px] truncate">{{ stop.name }}</span>
                      <button
                        type="button"
                        (click)="removeInitialStop(idx)"
                        class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-900/8 hover:text-slate-800"
                        [attr.aria-label]="i18n.t('tripModal.removeStopAria', {name: stop.name})"
                      >
                        <mat-icon class="h-[14px] w-[14px] text-[14px]">close</mat-icon>
                      </button>
                    </div>
                  }
                </div>
              } @else {
                <p class="rounded-xl border border-dashed border-slate-900/12 bg-white/50 px-3 py-2.5 text-xs italic text-slate-500">
                  {{ i18n.t('tripModal.noStopsHint') }}
                </p>
              }

              <!-- Auto-Generate Itinerary Days -->
              @if (generatedDateRange().length > 0) {
                <label class="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-900/10 bg-white/80 p-3.5 transition-colors hover:bg-white">
                  <div class="flex items-center gap-3">
                    <input
                      type="checkbox"
                      [checked]="autoGenerateDays()"
                      (change)="toggleAutoGenerateDays($event)"
                      class="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-[#d95d39]"
                    />
                    <div>
                      <p class="text-sm font-semibold text-slate-900">
                        {{
                          i18n.t('tripModal.createItineraryDays', {
                            count: i18n.formatDaysCount(generatedDateRange().length),
                          })
                        }}
                      </p>
                      <p class="font-mono text-[10.5px] text-slate-500">
                        {{ startDateValue() }} → {{ endDateValue() }}
                      </p>
                    </div>
                  </div>
                  <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">event_note</mat-icon>
                </label>
              }

              <!-- Starter Packing List Preset -->
              <div class="flex flex-col gap-2">
                <span class="text-sm font-medium text-slate-700">
                  {{ i18n.t('tripModal.starterPackingLabel') }}
                </span>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  @for (optId of packingPresetIds; track optId) {
                    <button
                      type="button"
                      (click)="packingPreset.set(optId)"
                      class="min-h-11 cursor-pointer rounded-xl border px-2.5 py-2.5 text-xs font-semibold transition-all"
                      [class]="
                        packingPreset() === optId
                          ? 'border-slate-900 bg-slate-900 text-[#fcfbf8] shadow-sm'
                          : 'border-slate-900/10 bg-white/80 text-slate-600 hover:border-slate-900/20 hover:text-slate-900'
                      "
                    >
                      {{ i18n.getPackingPresetLabel(optId) }}
                    </button>
                  }
                </div>
              </div>
            }
          </form>
        </div>

        <!-- Footer -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          @if (!tripId() && wizardStep() === 2) {
            <button
              type="button"
              (click)="wizardStep.set(1)"
              class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
            >
              {{ i18n.t('common.back') }}
            </button>
          } @else {
            <button
              type="button"
              (click)="closeModal.emit()"
              class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
            >
              {{ i18n.t('common.cancel') }}
            </button>
          }

          <div class="flex items-center gap-2">
            @if (!tripId() && wizardStep() === 1) {
              <button
                type="button"
                (click)="goToStep2()"
                [disabled]="tripForm.invalid"
                class="min-h-11 cursor-pointer rounded-full border border-slate-900/15 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-900/30 hover:bg-[#f3f0ea] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
              >
                {{ i18n.t('tripModal.nextRoute') }}
              </button>
            }
            <button
              type="submit"
              form="trip-form"
              [disabled]="tripForm.invalid"
              class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
            >
              {{ tripId() ? i18n.t('common.saveChanges') : i18n.t('tripModal.createTrip') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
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
  readonly initialStops = signal<Omit<Location, 'id' | 'order'>[]>([]);
  readonly autoGenerateDays = signal(true);
  readonly shiftScheduleWithDates = signal(true);
  readonly packingPreset = signal<PackingPresetId>('none');

  private readonly originalStartDate = signal('');
  private readonly shiftableCount = signal(0);

  protected readonly stopSearchQuery = signal('');
  protected readonly stopSearchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingStops = signal(false);

  // Reactive snapshots for template signals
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
    {validators: dateRangeValidator},
  );

  protected readonly durationDays = computed(() =>
    calculateTripDurationDays(this.startDateValue(), this.endDateValue()),
  );

  protected readonly generatedDateRange = computed(() =>
    generateDateRangeStrings(this.startDateValue(), this.endDateValue()),
  );

  protected readonly shiftableScheduleCount = computed(() =>
    this.shiftableCount(),
  );

  protected readonly startDateDeltaDays = computed(() => {
    if (!this.tripId()) return 0;
    const orig = parseLocalDate(this.originalStartDate());
    const next = parseLocalDate(this.startDateValue());
    if (!orig || !next) return 0;
    return differenceInCalendarDays(next, orig);
  });

  protected readonly suggestSwitchToPast = computed(() => {
    if (this.statusValue() !== 'planned') return false;
    const end = this.endDateValue();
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
        switchMap(query => this.geocodingService.searchPlaces(query)),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.stopSearchResults.set(results);
        this.isSearchingStops.set(false);
      });
  }

  ngOnInit(): void {
    const id = this.tripId();
    if (id) {
      const trip = this.tripService.getTrip(id);
      if (trip) {
        this.originalStartDate.set(trip.startDate || '');
        const itinCount = trip.itinerary?.length ?? 0;
        const datedStops = trip.locations.filter(
          loc => Boolean(loc.arrivalDate) || Boolean(loc.departureDate),
        ).length;
        this.shiftableCount.set(itinCount + datedStops);
        this.tripForm.patchValue({
          name: trip.name,
          description: trip.description || '',
          status: trip.status,
          startDate: trip.startDate || '',
          endDate: trip.endDate || '',
          color: trip.color || '#2563eb',
          budgetTotal:
            trip.budget && trip.budget.total > 0 ? trip.budget.total : null,
          budgetCurrency: trip.budget?.currency || DEFAULT_CURRENCY,
        });
      }
    }
  }

  protected setStatus(status: 'planned' | 'past'): void {
    this.tripForm.controls.status.setValue(status);
  }

  protected setColor(hex: string): void {
    this.tripForm.controls.color.setValue(hex);
  }

  protected goToStep2(): void {
    if (this.tripForm.valid) {
      this.wizardStep.set(2);
    }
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
    this.initialStops.update(stops => [
      ...stops,
      {
        name: result.displayName,
        lat: result.lat,
        lng: result.lng,
        countryCode: result.countryCode,
        countryName: result.country,
      },
    ]);
    this.stopSearchQuery.set('');
    this.stopSearchResults.set([]);
  }

  protected removeInitialStop(index: number): void {
    this.initialStops.update(stops => stops.filter((_, i) => i !== index));
  }

  protected toggleAutoGenerateDays(event: Event): void {
    this.autoGenerateDays.set((event.target as HTMLInputElement).checked);
  }

  protected toggleShiftSchedule(event: Event): void {
    this.shiftScheduleWithDates.set((event.target as HTMLInputElement).checked);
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
    const id = this.tripId();

    if (id) {
      const existingTrip = this.tripService.getTrip(id);
      if (existingTrip) {
        const updatedTrip: Trip = {
          ...existingTrip,
          name: trimmedName,
          description: trimmedDesc,
          status: formValue.status === 'past' ? 'past' : 'planned',
          startDate: formValue.startDate || undefined,
          endDate: formValue.endDate || undefined,
          color: formValue.color || '#2563eb',
          budget: {
            total: safeBudget,
            currency: safeCurrency,
            travelers: existingTrip.budget?.travelers ?? 1,
            expenses: existingTrip.budget?.expenses ?? [],
          },
        };
        const delta = this.startDateDeltaDays();
        if (
          this.shiftScheduleWithDates() &&
          delta !== 0 &&
          this.shiftableScheduleCount() > 0
        ) {
          this.tripService.updateTripWithScheduleShift(updatedTrip, delta);
        } else {
          this.tripService.updateTrip(updatedTrip);
        }
      }
      this.closeModal.emit();
      return;
    }

    const created = this.tripService.addTrip({
      name: trimmedName,
      description: trimmedDesc,
      status: formValue.status === 'past' ? 'past' : 'planned',
      startDate: formValue.startDate || undefined,
      endDate: formValue.endDate || undefined,
      color: formValue.color || '#2563eb',
      locations: [],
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

    this.initialStops().forEach((stop, index) => {
      this.tripService.addLocation(created.id, {
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
        order: index,
        countryCode: stop.countryCode,
        countryName: stop.countryName,
      });
    });

    if (this.autoGenerateDays() && this.generatedDateRange().length > 0) {
      this.tripService.generateItineraryDaysFromDates(created.id);
    }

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
