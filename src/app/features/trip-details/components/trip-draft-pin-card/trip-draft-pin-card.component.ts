import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {TranslationKey} from '../../../../core/i18n/en';
import {ActivityCategory, TripStop} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {
  DerivedDaySchedule,
  DerivedTripSchedule,
  findNearestStop,
  formatDurationMinutes,
} from '../../../../core/utils/trip-schedule.utils';

export interface DraftPinState {
  lat: number;
  lng: number;
  name: string;
  placeName?: string;
  countryCode?: string;
  countryName?: string;
  suggestedCategory?: ActivityCategory;
  isResolving?: boolean;
}

interface CategoryOption {
  readonly id: ActivityCategory;
  readonly icon: string;
  readonly labelKey: TranslationKey;
  readonly activeClass: string;
}

const DEFAULT_INITIAL_DAYS = 2;
const MIN_STOP_DAYS = 0;
const MAX_STOP_DAYS = 31;
const NEAREST_STOP_MAX_KM = 80;
const DURATION_PRESETS = [30, 60, 90, 120, 180] as const;

const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    id: 'sight',
    icon: 'photo_camera',
    labelKey: 'activityCat.sight',
    activeClass:
      'border-[#d95d39]/40 bg-[#d95d39]/12 text-[#b84323] dark:border-[#f28564]/50 dark:bg-[#e06a46]/20 dark:text-[#f28564]',
  },
  {
    id: 'food',
    icon: 'restaurant',
    labelKey: 'activityCat.food',
    activeClass:
      'border-amber-600/40 bg-amber-500/12 text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/18 dark:text-amber-300',
  },
  {
    id: 'lodging',
    icon: 'hotel',
    labelKey: 'activityCat.lodging',
    activeClass:
      'border-indigo-600/40 bg-indigo-500/12 text-indigo-800 dark:border-indigo-400/50 dark:bg-indigo-400/18 dark:text-indigo-300',
  },
  {
    id: 'transit',
    icon: 'directions_transit',
    labelKey: 'activityCat.transit',
    activeClass:
      'border-sky-600/40 bg-sky-500/12 text-sky-800 dark:border-sky-400/50 dark:bg-sky-400/18 dark:text-sky-300',
  },
  {
    id: 'activity',
    icon: 'local_activity',
    labelKey: 'activityCat.activity',
    activeClass:
      'border-teal-600/40 bg-teal-500/12 text-teal-800 dark:border-teal-400/50 dark:bg-teal-400/18 dark:text-teal-300',
  },
  {
    id: 'note',
    icon: 'sticky_note_2',
    labelKey: 'activityCat.note',
    activeClass:
      'border-slate-500/40 bg-slate-500/12 text-slate-800 dark:border-slate-400/45 dark:bg-slate-400/18 dark:text-slate-200',
  },
];

@Component({
  selector: 'app-trip-draft-pin-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    class: 'block w-full',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <div
      class="hud-glass-elevated hud-sheet-enter lg:hud-enter w-full rounded-2xl p-3.5 text-slate-900 sm:p-4"
    >
      <div
        aria-hidden="true"
        class="mx-auto mb-2.5 h-1 w-9 rounded-full bg-slate-900/15 lg:hidden"
      ></div>

      <!-- Header: editable name, read-only coords, dismiss -->
      <div class="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          class="mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#d95d39]/12 text-[#d95d39] dark:bg-[#e06a46]/20 dark:text-[#f28564]"
        >
          @if (draftPin().isResolving) {
            <mat-icon class="h-[15px] w-[15px] animate-spin text-[15px]">
              refresh
            </mat-icon>
          } @else {
            <span class="h-2.5 w-2.5 rounded-full bg-[#d95d39] dark:bg-[#e06a46]"></span>
          }
        </span>

        <div class="min-w-0 flex-1">
          <input
            type="text"
            autocomplete="off"
            [attr.aria-label]="i18n.t('draftPin.nameAria')"
            [placeholder]="
              draftPin().isResolving
                ? i18n.t('draftPin.resolvingPlace')
                : i18n.t('draftPin.pinnedSpot')
            "
            [value]="editableName()"
            (input)="onNameInput($event)"
            class="min-h-10 w-full rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-3 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          />
          <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 text-[11px] text-slate-500">
            <span class="font-mono tabular-nums">
              {{ formatCoords(draftPin().lat, draftPin().lng) }}
            </span>
            @if (draftPin().countryName; as country) {
              <span aria-hidden="true">·</span>
              <span class="truncate">{{ country }}</span>
            }
            @if (draftPin().isResolving) {
              <span aria-hidden="true">·</span>
              <span class="text-[#b84323]">
                {{ i18n.t('draftPin.resolvingPlace') }}
              </span>
            }
          </div>
        </div>

        <button
          type="button"
          (click)="dismiss.emit()"
          [attr.aria-label]="i18n.t('draftPin.dismissAria')"
          [attr.title]="i18n.t('draftPin.dismissAria')"
          class="flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/8 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/35"
        >
          <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
        </button>
      </div>

      <!-- Compact 6-category pill strip -->
      <div
        role="group"
        [attr.aria-label]="i18n.t('draftPin.categoryAria')"
        class="mt-3 flex flex-wrap gap-1.5"
      >
        @for (cat of categories; track cat.id) {
          <button
            type="button"
            (click)="selectCategory(cat.id)"
            [attr.aria-pressed]="selectedCategory() === cat.id"
            [class]="
              selectedCategory() === cat.id
                ? 'inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30 ' +
                  cat.activeClass
                : 'inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-slate-900/10 bg-white/70 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-[#f3f0ea]/70 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30'
            "
          >
            <mat-icon class="h-[15px] w-[15px] text-[15px]">{{ cat.icon }}</mat-icon>
            <span>{{ i18n.t(cat.labelKey) }}</span>
          </button>
        }
      </div>

      <!-- Contextual Hotel shortcut -->
      @if (showHotelShortcut()) {
        @if (effectiveStop(); as stop) {
          <button
            type="button"
            (click)="onSetStopHotel()"
            class="mt-3 flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-600/25 bg-indigo-50/90 px-3 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-100/90 focus:outline-none focus:ring-2 focus:ring-indigo-500/35 dark:border-indigo-400/35 dark:bg-indigo-500/18 dark:text-indigo-200 dark:hover:bg-indigo-500/28"
          >
            <mat-icon class="h-[16px] w-[16px] shrink-0 text-[16px]">hotel</mat-icon>
            <span class="truncate">
              {{ i18n.t('stay.setAsHotel', {stop: stop.name}) }}
            </span>
          </button>
        }
      }

      <!-- Action bar -->
      <div class="mt-3 flex flex-col gap-2 border-t border-slate-900/8 pt-3">
        <!-- Route Stop + days stepper -->
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="onAddStop()"
            class="inline-flex min-h-10 min-w-[8.5rem] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#d95d39] px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#c24c2a] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/45"
          >
            <mat-icon class="h-[16px] w-[16px] shrink-0 text-[16px]">
              add_location_alt
            </mat-icon>
            <span class="truncate">{{ i18n.t('draftPin.addStop') }}</span>
          </button>

          <div
            class="flex shrink-0 items-center rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50"
          >
            <button
              type="button"
              (click)="stepDays(-1)"
              [disabled]="initialDays() <= minStopDays"
              [attr.aria-label]="
                i18n.t('tripModal.decreaseStopDaysAria', {name: effectiveName()})
              "
              class="flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-l-xl text-slate-700 transition-colors hover:bg-slate-900/8 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <mat-icon class="h-[16px] w-[16px] text-[16px]">remove</mat-icon>
            </button>
            <span
              class="min-w-9 text-center font-mono text-xs font-semibold tabular-nums text-slate-800"
            >
              {{ i18n.t('journey.daysCount', {count: initialDays()}) }}
            </span>
            <button
              type="button"
              (click)="stepDays(1)"
              [disabled]="initialDays() >= maxStopDays"
              [attr.aria-label]="
                i18n.t('tripModal.increaseStopDaysAria', {name: effectiveName()})
              "
              class="flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-r-xl text-slate-700 transition-colors hover:bg-slate-900/8 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <mat-icon class="h-[16px] w-[16px] text-[16px]">add</mat-icon>
            </button>
          </div>
        </div>

        <!-- Ideas + stop picker (hidden when 0 stops) -->
        @if (stops().length > 0) {
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="onAddIdea()"
              class="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-900/10 bg-white/80 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-[#f3f0ea]/70 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30"
            >
              <mat-icon class="h-[16px] w-[16px] shrink-0 text-[16px] text-amber-600 dark:text-amber-400">
                lightbulb
              </mat-icon>
              <span>{{ i18n.t('draftPin.addToIdeas') }}</span>
            </button>

            <select
              [attr.aria-label]="i18n.t('draftPin.targetStopAria')"
              [value]="effectiveStopId() ?? ''"
              (change)="onStopSelectChange($event)"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-2.5 text-xs font-medium text-slate-800 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            >
              @for (stop of stops(); track stop.id; let idx = $index) {
                <option
                  [value]="stop.id"
                  [selected]="effectiveStopId() === stop.id"
                >
                  {{ idx + 1 }}. {{ stop.name }}
                </option>
              }
            </select>
          </div>
        }

        <!-- Activity + day select + optional time & duration -->
        <div class="flex flex-col gap-2">
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="onAddActivity()"
              class="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/35"
            >
              <mat-icon class="h-[16px] w-[16px] shrink-0 text-[16px]">
                event_note
              </mat-icon>
              <span>{{ i18n.t('draftPin.addToDay') }}</span>
            </button>

            <select
              [attr.aria-label]="i18n.t('draftPin.targetDayAria')"
              [value]="effectiveDayId() ?? ''"
              (change)="onDaySelectChange($event)"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-2.5 text-xs font-medium text-slate-800 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            >
              @if (schedule().allDays.length === 0) {
                <option value="" [selected]="true">
                  {{ i18n.t('draftPin.newDayOne') }}
                </option>
              } @else {
                @for (day of schedule().allDays; track day.dayId) {
                  <option
                    [value]="day.dayId"
                    [selected]="effectiveDayId() === day.dayId"
                  >
                    {{ formatDayOption(day) }}
                  </option>
                }
              }
            </select>
          </div>

          <div class="flex items-center gap-2">
            <input
              type="time"
              [attr.aria-label]="i18n.t('itinerary.activityTimeAria')"
              [value]="activityTime()"
              (input)="onTimeInput($event)"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-2.5 font-mono text-xs text-slate-800 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            />
            <select
              [attr.aria-label]="i18n.t('draftPin.durationAria')"
              [value]="durationMinutes() ?? ''"
              (change)="onDurationChange($event)"
              class="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-2.5 text-xs text-slate-800 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            >
              <option value="" [selected]="durationMinutes() === null">
                {{ i18n.t('draftPin.durationAria') }}
              </option>
              @for (mins of durationPresets; track mins) {
                <option
                  [value]="mins"
                  [selected]="durationMinutes() === mins"
                >
                  {{ formatDuration(mins) }}
                </option>
              }
            </select>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class TripDraftPinCardComponent {
  readonly draftPin = input.required<DraftPinState>();
  readonly schedule = input.required<DerivedTripSchedule>();
  readonly stops = input.required<TripStop[]>();
  readonly activeDayId = input<string | null>(null);

  readonly addStop = output<{
    name: string;
    lat: number;
    lng: number;
    countryCode?: string;
    countryName?: string;
    initialDays: number;
  }>();
  readonly addIdea = output<{
    stopId: string;
    title: string;
    category: ActivityCategory;
    place: {name: string; lat: number; lng: number};
  }>();
  readonly addActivity = output<{
    dayId: string | null;
    title: string;
    category: ActivityCategory;
    time?: string;
    durationMinutes?: number;
    place: {name: string; lat: number; lng: number};
  }>();
  readonly setStopHotel = output<{
    stopId: string;
    stay: {name: string; lat: number; lng: number};
  }>();
  readonly dismiss = output<void>();

  readonly i18n = inject(I18nService);

  protected readonly categories = CATEGORY_OPTIONS;
  protected readonly durationPresets = DURATION_PRESETS;
  protected readonly minStopDays = MIN_STOP_DAYS;
  protected readonly maxStopDays = MAX_STOP_DAYS;

  protected readonly editableName = signal('');
  protected readonly selectedCategory = signal<ActivityCategory>('sight');
  protected readonly initialDays = signal(DEFAULT_INITIAL_DAYS);
  protected readonly selectedStopId = signal<string | null>(null);
  protected readonly selectedDayId = signal<string | null>(null);
  protected readonly activityTime = signal('');
  protected readonly durationMinutes = signal<number | null>(null);

  private lastCoordsKey: string | null = null;
  private userEditedName = false;
  private userSelectedCategory = false;

  protected readonly nearestStop = computed<TripStop | null>(() => {
    const pin = this.draftPin();
    return findNearestStop(
      {lat: pin.lat, lng: pin.lng},
      this.stops(),
      NEAREST_STOP_MAX_KM,
    );
  });

  private readonly activeDayStop = computed<TripStop | null>(() => {
    const dayId = this.activeDayId();
    if (!dayId) return null;
    return this.schedule().dayById.get(dayId)?.stop ?? null;
  });

  protected readonly effectiveStop = computed<TripStop | null>(() => {
    const stops = this.stops();
    if (stops.length === 0) return null;

    const chosenId = this.selectedStopId();
    if (chosenId) {
      const match = stops.find(s => s.id === chosenId);
      if (match) return match;
    }

    const nearest = this.nearestStop();
    if (nearest) return nearest;

    const activeStop = this.activeDayStop();
    if (activeStop && stops.some(s => s.id === activeStop.id)) {
      return activeStop;
    }

    return stops[0];
  });

  protected readonly effectiveStopId = computed<string | null>(
    () => this.effectiveStop()?.id ?? null,
  );

  protected readonly effectiveDayId = computed<string | null>(() => {
    const sched = this.schedule();
    if (sched.allDays.length === 0) return null;

    const chosenDayId = this.selectedDayId();
    if (chosenDayId && sched.dayById.has(chosenDayId)) {
      return chosenDayId;
    }

    const activeId = this.activeDayId();
    if (activeId && sched.dayById.has(activeId)) {
      return activeId;
    }

    const nearest = this.nearestStop();
    if (nearest && nearest.days.length > 0) {
      const firstDayId = nearest.days[0].id;
      if (sched.dayById.has(firstDayId)) {
        return firstDayId;
      }
    }

    return sched.allDays[0].dayId;
  });

  protected readonly effectiveName = computed<string>(() => {
    const trimmed = this.editableName().trim();
    return trimmed || this.i18n.t('draftPin.pinnedSpot');
  });

  protected readonly showHotelShortcut = computed<boolean>(
    () =>
      this.selectedCategory() === 'lodging' &&
      this.stops().length > 0 &&
      this.effectiveStop() !== null,
  );

  constructor() {
    effect(() => {
      const pin = this.draftPin();
      // Track locale so untouched fallback text updates if user switches EN <-> zh-CN.
      this.i18n.locale();

      const coordsKey = `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
      const isNewPin = coordsKey !== this.lastCoordsKey;
      const trimmedPinName = pin.name.trim();

      untracked(() => {
        if (isNewPin) {
          this.lastCoordsKey = coordsKey;
          this.userEditedName = false;
          this.userSelectedCategory = false;
          this.initialDays.set(DEFAULT_INITIAL_DAYS);
          this.selectedStopId.set(null);
          this.selectedDayId.set(null);
          this.activityTime.set('');
          this.durationMinutes.set(null);
          this.selectedCategory.set(pin.suggestedCategory ?? 'sight');
        } else if (!this.userSelectedCategory && pin.suggestedCategory) {
          this.selectedCategory.set(pin.suggestedCategory);
        }

        if (!this.userEditedName) {
          if (trimmedPinName) {
            this.editableName.set(trimmedPinName);
          } else if (pin.isResolving) {
            this.editableName.set('');
          } else {
            this.editableName.set(this.i18n.t('draftPin.pinnedSpot'));
          }
        }
      });
    });
  }

  protected onNameInput(event: Event): void {
    this.userEditedName = true;
    this.editableName.set((event.target as HTMLInputElement).value);
  }

  protected selectCategory(category: ActivityCategory): void {
    this.userSelectedCategory = true;
    this.selectedCategory.set(category);
  }

  protected stepDays(delta: number): void {
    this.initialDays.update(current =>
      Math.min(MAX_STOP_DAYS, Math.max(MIN_STOP_DAYS, current + delta)),
    );
  }

  protected onStopSelectChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedStopId.set(value || null);
  }

  protected onDaySelectChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedDayId.set(value || null);
  }

  protected onTimeInput(event: Event): void {
    this.activityTime.set((event.target as HTMLInputElement).value);
  }

  protected onDurationChange(event: Event): void {
    const raw = (event.target as HTMLSelectElement).value;
    if (!raw) {
      this.durationMinutes.set(null);
      return;
    }
    const parsed = Number(raw);
    this.durationMinutes.set(
      Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null,
    );
  }

  protected onAddStop(): void {
    const pin = this.draftPin();
    this.addStop.emit({
      name: this.effectiveName(),
      lat: pin.lat,
      lng: pin.lng,
      ...(pin.countryCode ? {countryCode: pin.countryCode} : {}),
      ...(pin.countryName ? {countryName: pin.countryName} : {}),
      initialDays: this.initialDays(),
    });
  }

  protected onAddIdea(): void {
    const stopId = this.effectiveStopId();
    if (!stopId) return;
    const pin = this.draftPin();
    const title = this.effectiveName();
    this.addIdea.emit({
      stopId,
      title,
      category: this.selectedCategory(),
      place: {
        name: this.resolvePlaceName(pin, title),
        lat: pin.lat,
        lng: pin.lng,
      },
    });
  }

  protected onAddActivity(): void {
    const pin = this.draftPin();
    const title = this.effectiveName();
    const trimmedTime = this.activityTime().trim();
    const duration = this.durationMinutes();
    this.addActivity.emit({
      dayId: this.effectiveDayId(),
      title,
      category: this.selectedCategory(),
      ...(trimmedTime ? {time: trimmedTime} : {}),
      ...(duration !== null && duration > 0 ? {durationMinutes: duration} : {}),
      place: {
        name: this.resolvePlaceName(pin, title),
        lat: pin.lat,
        lng: pin.lng,
      },
    });
  }

  protected onSetStopHotel(): void {
    const stopId = this.effectiveStopId();
    if (!stopId) return;
    const pin = this.draftPin();
    this.setStopHotel.emit({
      stopId,
      stay: {
        name: this.effectiveName(),
        lat: pin.lat,
        lng: pin.lng,
      },
    });
  }

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    this.dismiss.emit();
  }

  protected formatCoords(lat: number, lng: number): string {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lngDir = lng >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
  }

  protected formatDayOption(day: DerivedDaySchedule): string {
    const parts: string[] = [
      this.i18n.t('journey.dayNumber', {day: day.dayNumber}),
    ];
    if (day.date) {
      parts.push(this.i18n.formatMonthDay(day.date));
    }
    if (day.stop?.name) {
      parts.push(day.stop.name);
    }
    return parts.join(' · ');
  }

  protected formatDuration(minutes: number): string {
    return formatDurationMinutes(minutes, this.i18n.isZh());
  }

  private resolvePlaceName(pin: DraftPinState, fallbackTitle: string): string {
    if (!this.userEditedName && pin.placeName?.trim()) {
      return pin.placeName.trim();
    }
    return fallbackTitle;
  }
}
