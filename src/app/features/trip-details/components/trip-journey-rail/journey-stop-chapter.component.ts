import {isPlatformBrowser} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {MatIconModule} from '@angular/material/icon';
import {
  NEVER,
  Subject,
  catchError,
  distinctUntilChanged,
  map,
  merge,
  of,
  switchMap,
  tap,
  timer,
} from 'rxjs';
import {
  ActivityCategory,
  ActivityContainer,
  DEFAULT_CURRENCY,
  Expense,
  GeoPoint,
  ItineraryActivity,
  TransportMode,
  Trip,
  TripStop,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {haversineDistanceKm} from '../../../../core/utils/geo.utils';
import {sanitizeHexColor} from '../../../../core/utils/sanitize.utils';
import {
  DerivedDaySchedule,
  DerivedStopSchedule,
  formatDurationMinutes,
} from '../../../../core/utils/trip-schedule.utils';
import {JourneyDayCardComponent} from './journey-day-card.component';
import {
  CapturedPinEvent,
  LegPairRef,
  MAX_STOP_DAYS,
  MIN_STOP_DAYS,
  OpenLegRequest,
  OpenQuickAddRequest,
  PinTargetRequest,
  TRANSPORT_MODE_OPTIONS,
  formatGeocodingSubtitle,
  getCategoryOption,
  getTransportIcon,
  onlyActivityDragPredicate,
} from './journey-rail.models';

let nextHotelDropdownId = 0;
let nextIdeaDropdownId = 0;

@Component({
  selector: 'app-journey-stop-chapter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DragDropModule, JourneyDayCardComponent],
  host: {
    class: 'block',
    '(document:click)': 'onDocumentClick($event)',
  },
  templateUrl: './journey-stop-chapter.component.html',
})
export class JourneyStopChapterComponent {
  readonly trip = input.required<Trip>();
  readonly stopSchedule = input.required<DerivedStopSchedule>();
  readonly allDays = input<DerivedDaySchedule[]>([]);
  readonly prevStop = input<TripStop | null>(null);
  readonly isExpanded = input<boolean>(true);
  readonly isHighlighted = input<boolean>(false);
  readonly activeDayId = input<string | null>(null);
  readonly highlightedActivityId = input<string | null>(null);
  readonly capturedPin = input<CapturedPinEvent | null>(null);
  readonly openQuickAddRequest = input<OpenQuickAddRequest | null>(null);
  readonly openLegRequest = input<OpenLegRequest | null>(null);

  readonly toggleExpand = output<void>();
  readonly focusStop = output<TripStop>();
  readonly focusCoordinate = output<{lat: number; lng: number; zoom?: number}>();
  readonly editStopDetails = output<string>();
  readonly activeDayIdChange = output<string | null>();
  readonly editLeg = output<LegPairRef>();
  readonly requestMapPin = output<PinTargetRequest>();
  readonly openDocument = output<string>();
  readonly openExpense = output<string>();
  readonly activityDropped = output<CdkDragDrop<ActivityContainer>>();
  readonly capturedPinConsumed = output<number>();
  readonly quickAddConsumed = output<number>();
  readonly legRequestConsumed = output<number>();

  readonly i18n = inject(I18nService);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly hotelContainer =
    viewChild<ElementRef<HTMLElement>>('hotelContainer');
  private readonly hotelInput =
    viewChild<ElementRef<HTMLInputElement>>('hotelInput');
  private readonly ideaContainer =
    viewChild<ElementRef<HTMLElement>>('ideaContainer');
  private readonly ideaInput =
    viewChild<ElementRef<HTMLInputElement>>('ideaInput');

  protected readonly minStopDays = MIN_STOP_DAYS;
  protected readonly maxStopDays = MAX_STOP_DAYS;
  protected readonly transportModes = TRANSPORT_MODE_OPTIONS;
  protected readonly onlyActivityDrag = onlyActivityDragPredicate;
  protected readonly hotelDropdownId = `journey-hotel-listbox-${nextHotelDropdownId++}`;
  protected readonly ideaDropdownId = `journey-idea-listbox-${nextIdeaDropdownId++}`;

  // Inline RouteLeg Editor state
  protected readonly isLegEditorOpen = signal(false);
  protected readonly legMode = signal<TransportMode | null>(null);
  protected readonly legDepartureTime = signal('');
  protected readonly legDurationMinutes = signal('');
  protected readonly legCarrier = signal('');
  protected readonly legNotes = signal('');
  protected readonly legDocumentId = signal('');
  protected readonly legExpenseId = signal('');

  // Inline Hotel / Base Camp Search state
  protected readonly isEditingHotel = signal(false);
  protected readonly hotelQuery = signal('');
  protected readonly hotelResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingHotel = signal(false);
  protected readonly isHotelDropdownOpen = signal(false);

  // Collapsible Ideas tray & inline Idea Quick-Add state
  private readonly ideasUserToggled = signal<boolean | null>(null);
  protected readonly isIdeasOpen = computed<boolean>(
    () =>
      this.ideasUserToggled() ?? this.stopSchedule().stop.ideas.length > 0,
  );
  protected readonly isAddingIdea = signal(false);
  protected readonly ideaTitle = signal('');
  protected readonly ideaCategory = signal<ActivityCategory>('sight');
  protected readonly ideaPlace = signal<GeoPoint | null>(null);
  protected readonly ideaResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingIdea = signal(false);
  protected readonly isIdeaDropdownOpen = signal(false);

  private readonly hotelSearch$ = new Subject<string>();
  private readonly cancelHotelSearch$ = new Subject<void>();
  private readonly ideaSearch$ = new Subject<string>();
  private readonly cancelIdeaSearch$ = new Subject<void>();
  private lastIdeaSearchQuery = '';
  private lastCapturedSeq = -1;
  private lastLegRequestSeq = -1;

  protected readonly tripColor = computed(() =>
    sanitizeHexColor(this.trip().color),
  );

  protected readonly ideasContainer = computed<ActivityContainer>(() => ({
    kind: 'ideas',
    stopId: this.stopSchedule().stop.id,
  }));

  protected readonly stopActivityCount = computed(() =>
    this.stopSchedule().stop.days.reduce(
      (sum, day) => sum + day.activities.length,
      0,
    ),
  );

  protected readonly stopSubtitle = computed<string>(() => {
    const stop = this.stopSchedule().stop;
    const actCount = this.stopActivityCount();
    const parts: string[] = [];
    if (stop.countryName?.trim()) {
      parts.push(stop.countryName.trim());
    }
    parts.push(
      actCount === 1
        ? this.i18n.t('map.activityCountOne')
        : this.i18n.t('map.activitiesCount', {count: actCount}),
    );
    if (stop.ideas.length > 0) {
      parts.push(
        stop.ideas.length === 1
          ? this.i18n.t('map.ideaCountOne')
          : this.i18n.t('map.ideasCount', {count: stop.ideas.length}),
      );
    }
    return parts.join(' · ');
  });

  protected readonly staySpanLabel = computed<string>(() => {
    const sched = this.stopSchedule();
    if (sched.isPassThrough) {
      const passLabel = this.i18n.t('journey.passThrough');
      return sched.arrivalDate
        ? `${passLabel} · ${this.i18n.formatMonthDay(sched.arrivalDate)}`
        : passLabel;
    }

    const parts: string[] = [];
    if (sched.arrivalDate && sched.departureDate) {
      const startLabel = this.i18n.formatMonthDay(sched.arrivalDate);
      const endLabel = this.i18n.formatMonthDay(sched.departureDate);
      parts.push(
        sched.arrivalDate === sched.departureDate
          ? startLabel
          : `${startLabel}–${endLabel}`,
      );
      if (sched.nights > 0) {
        parts.push(this.i18n.t('journey.nightsShort', {count: sched.nights}));
      } else if (sched.dayCount > 0) {
        parts.push(this.i18n.formatDaysCount(sched.dayCount));
      }
    } else if (sched.dayCount > 0) {
      parts.push(this.i18n.formatDaysCount(sched.dayCount));
    }
    return parts.join(' · ');
  });

  protected readonly legDistanceKm = computed<number>(() => {
    const prev = this.prevStop();
    if (!prev) return 0;
    return haversineDistanceKm(prev, this.stopSchedule().stop);
  });

  protected readonly incomingLegSummary = computed<string | null>(() => {
    const leg = this.stopSchedule().incomingLeg;
    const distKm = this.legDistanceKm();
    const parts: string[] = [];
    if (leg?.carrier) {
      parts.push(leg.carrier);
    } else if (leg?.mode) {
      parts.push(this.i18n.getTransportModeLabel(leg.mode));
    }
    if (leg?.departureTime) {
      parts.push(leg.departureTime);
    }
    if (leg?.durationMinutes && leg.durationMinutes > 0) {
      parts.push(formatDurationMinutes(leg.durationMinutes, this.i18n.isZh()));
    }
    if (distKm > 0 && parts.length > 0) {
      parts.push(this.i18n.formatDistance(distKm));
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  });

  protected readonly stopAnchor = computed<{lat: number; lng: number}>(() => {
    const anchor = this.stopSchedule().anchorCoord;
    return {lat: anchor.lat, lng: anchor.lng};
  });

  protected readonly hasLinkableItems = computed<boolean>(
    () =>
      this.trip().documents.length > 0 ||
      this.trip().budget.expenses.length > 0,
  );

  constructor() {
    // Inline Hotel Photon search with cancellation hygiene
    merge(
      this.hotelSearch$.pipe(map(raw => raw.trim())),
      this.cancelHotelSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearchingHotel.set(valid);
          if (q !== null && !valid) {
            this.isHotelDropdownOpen.set(false);
          }
        }),
        switchMap(q => {
          if (q === null || q.length < 2) {
            return NEVER;
          }
          const stop = this.stopSchedule().stop;
          return this.geocodingService
            .searchVenues(q, {lat: stop.lat, lng: stop.lng})
            .pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        if (!this.isEditingHotel() || this.hotelQuery().trim().length < 2) {
          this.isSearchingHotel.set(false);
          this.isHotelDropdownOpen.set(false);
          return;
        }
        this.hotelResults.set(results);
        this.isSearchingHotel.set(false);
        this.isHotelDropdownOpen.set(results.length > 0);
      });

    // Inline Idea Photon search with cancellation hygiene
    merge(
      this.ideaSearch$.pipe(map(raw => raw.trim())),
      this.cancelIdeaSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearchingIdea.set(valid);
          if (q !== null && !valid) {
            this.isIdeaDropdownOpen.set(false);
          }
        }),
        switchMap(q => {
          if (q === null || q.length < 2) {
            return NEVER;
          }
          this.lastIdeaSearchQuery = q;
          return this.geocodingService
            .searchVenues(q, this.stopAnchor())
            .pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        if (!this.isAddingIdea() || this.ideaTitle().trim().length < 2) {
          this.isSearchingIdea.set(false);
          this.isIdeaDropdownOpen.set(false);
          return;
        }
        this.ideaResults.set(results);
        this.isSearchingIdea.set(false);
        this.isIdeaDropdownOpen.set(results.length > 0);
      });

    // Handle external requests to open this stop's incoming RouteLeg Editor
    effect(() => {
      const req = this.openLegRequest();
      const prev = this.prevStop();
      const stop = this.stopSchedule().stop;
      if (
        !req ||
        !prev ||
        req.fromStopId !== prev.id ||
        req.toStopId !== stop.id ||
        req.seq === this.lastLegRequestSeq
      ) {
        return;
      }
      this.lastLegRequestSeq = req.seq;
      untracked(() => {
        this.openLegEditor();
        this.legRequestConsumed.emit(req.seq);
      });
    });

    // Handle captured map pin for this stop's hotel
    effect(() => {
      const event = this.capturedPin();
      const stop = this.stopSchedule().stop;
      if (
        !event ||
        event.target.kind !== 'hotel' ||
        event.target.stopId !== stop.id ||
        event.seq === this.lastCapturedSeq
      ) {
        return;
      }
      this.lastCapturedSeq = event.seq;
      untracked(() => {
        this.tripService.updateStop(this.trip().id, stop.id, {
          stay: {
            name: event.place.name,
            lat: event.place.lat,
            lng: event.place.lng,
          },
        });
        this.closeHotelEditor();
        this.capturedPinConsumed.emit(event.seq);
      });
    });
  }

  protected getLegIcon(mode?: TransportMode): string {
    return getTransportIcon(mode);
  }

  protected getCategoryMeta(category: ActivityCategory) {
    return getCategoryOption(category);
  }

  protected formatDuration(minutes?: number): string | null {
    if (!minutes || minutes <= 0) return null;
    return formatDurationMinutes(minutes, this.i18n.isZh());
  }

  protected formatSubtitle(result: GeocodingResult): string {
    return formatGeocodingSubtitle(result);
  }

  protected formatExpenseOption(exp: Expense): string {
    const amount = this.i18n.formatCurrency(
      exp.amount,
      exp.currency || this.trip().budget.currency || DEFAULT_CURRENCY,
      true,
    );
    return exp.description ? `${exp.description} · ${amount}` : amount;
  }

  protected formatDayMoveOption(day: DerivedDaySchedule): string {
    const parts = [this.i18n.t('journey.dayNumber', {day: day.dayNumber})];
    if (day.date) {
      parts.push(this.i18n.formatMonthDay(day.date));
    }
    if (day.stop && day.stop.id !== this.stopSchedule().stop.id) {
      parts.push(day.stop.name);
    }
    return parts.join(' · ');
  }

  // --- Stop Actions ---
  protected stepDayCount(delta: number): void {
    const stop = this.stopSchedule().stop;
    const next = Math.min(
      MAX_STOP_DAYS,
      Math.max(MIN_STOP_DAYS, stop.days.length + delta),
    );
    if (next !== stop.days.length) {
      this.tripService.setStopDayCount(this.trip().id, stop.id, next);
    }
  }

  protected onAddDay(): void {
    this.tripService.addDayToStop(this.trip().id, this.stopSchedule().stop.id);
  }

  protected onRemoveStop(): void {
    this.tripService.removeStop(this.trip().id, this.stopSchedule().stop.id);
  }

  // --- RouteLeg Inline Editor ---
  protected toggleLegEditor(): void {
    if (this.isLegEditorOpen()) {
      this.isLegEditorOpen.set(false);
      return;
    }
    this.openLegEditor();
  }

  protected openLegEditor(): void {
    const leg = this.stopSchedule().incomingLeg;
    this.legMode.set(leg?.mode ?? null);
    this.legDepartureTime.set(leg?.departureTime ?? '');
    this.legDurationMinutes.set(
      leg?.durationMinutes ? String(leg.durationMinutes) : '',
    );
    this.legCarrier.set(leg?.carrier ?? '');
    this.legNotes.set(leg?.notes ?? '');
    this.legDocumentId.set(leg?.documentId ?? '');
    this.legExpenseId.set(leg?.expenseId ?? '');
    this.isLegEditorOpen.set(true);
  }

  protected cancelLegEditor(): void {
    this.isLegEditorOpen.set(false);
  }

  protected selectLegMode(mode: TransportMode | null): void {
    this.legMode.set(mode);
  }

  protected onLegDepartureInput(event: Event): void {
    this.legDepartureTime.set((event.target as HTMLInputElement).value);
  }

  protected onLegDurationInput(event: Event): void {
    this.legDurationMinutes.set((event.target as HTMLInputElement).value);
  }

  protected onLegCarrierInput(event: Event): void {
    this.legCarrier.set((event.target as HTMLInputElement).value);
  }

  protected onLegNotesInput(event: Event): void {
    this.legNotes.set((event.target as HTMLInputElement).value);
  }

  protected onLegDocChange(event: Event): void {
    this.legDocumentId.set((event.target as HTMLSelectElement).value);
  }

  protected onLegExpenseChange(event: Event): void {
    this.legExpenseId.set((event.target as HTMLSelectElement).value);
  }

  protected saveLeg(): void {
    const prev = this.prevStop();
    if (!prev) return;
    const rawDuration = this.legDurationMinutes().trim();
    const parsedDuration = rawDuration ? Number(rawDuration) : NaN;
    const durationMinutes =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? Math.round(parsedDuration)
        : undefined;

    this.tripService.upsertRouteLeg(
      this.trip().id,
      prev.id,
      this.stopSchedule().stop.id,
      {
        mode: this.legMode() ?? undefined,
        departureTime: this.legDepartureTime().trim() || undefined,
        durationMinutes,
        carrier: this.legCarrier().trim() || undefined,
        notes: this.legNotes().trim() || undefined,
        documentId: this.legDocumentId().trim() || undefined,
        expenseId: this.legExpenseId().trim() || undefined,
      },
    );
    this.isLegEditorOpen.set(false);
  }

  // --- Hotel / Base Camp ---
  protected onFocusHotel(): void {
    const stay = this.stopSchedule().stop.stay;
    if (!stay) return;
    this.focusCoordinate.emit({lat: stay.lat, lng: stay.lng, zoom: 15});
  }

  protected openHotelEditor(): void {
    this.cancelPendingHotelSearch();
    this.hotelQuery.set('');
    this.hotelResults.set([]);
    this.isEditingHotel.set(true);
    if (this.isBrowser) {
      afterNextRender(
        () => {
          this.hotelInput()?.nativeElement.focus();
        },
        {injector: this.injector},
      );
    }
  }

  protected closeHotelEditor(): void {
    this.cancelPendingHotelSearch();
    this.isEditingHotel.set(false);
    this.hotelQuery.set('');
    this.hotelResults.set([]);
  }

  protected onHotelQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.hotelQuery.set(value);
    if (value.trim().length < 2) {
      this.hotelResults.set([]);
      this.cancelPendingHotelSearch();
      return;
    }
    this.hotelSearch$.next(value);
  }

  protected onHotelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.closeHotelEditor();
    }
  }

  protected selectHotelResult(result: GeocodingResult): void {
    this.tripService.updateStop(this.trip().id, this.stopSchedule().stop.id, {
      stay: {
        name: result.name,
        lat: result.lat,
        lng: result.lng,
        address: result.displayName,
      },
    });
    this.closeHotelEditor();
  }

  protected clearHotel(): void {
    this.tripService.updateStop(this.trip().id, this.stopSchedule().stop.id, {
      stay: undefined,
    });
    this.closeHotelEditor();
  }

  protected onPinHotelOnMap(): void {
    this.cancelPendingHotelSearch();
    this.requestMapPin.emit({
      kind: 'hotel',
      stopId: this.stopSchedule().stop.id,
    });
  }

  // --- Ideas Tray ---
  protected toggleIdeas(): void {
    this.ideasUserToggled.set(!this.isIdeasOpen());
  }

  protected openIdeaQuickAdd(): void {
    this.ideasUserToggled.set(true);
    this.cancelPendingIdeaSearch();
    this.ideaTitle.set('');
    this.ideaCategory.set('sight');
    this.ideaPlace.set(null);
    this.ideaResults.set([]);
    this.lastIdeaSearchQuery = '';
    this.isAddingIdea.set(true);
    if (this.isBrowser) {
      afterNextRender(
        () => {
          this.ideaInput()?.nativeElement.focus();
        },
        {injector: this.injector},
      );
    }
  }

  protected closeIdeaQuickAdd(): void {
    this.cancelPendingIdeaSearch();
    this.isAddingIdea.set(false);
    this.ideaTitle.set('');
    this.ideaPlace.set(null);
    this.ideaResults.set([]);
    this.lastIdeaSearchQuery = '';
  }

  protected onIdeaInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.ideaTitle.set(value);
    if (value.trim().length < 2) {
      this.ideaResults.set([]);
      this.cancelPendingIdeaSearch();
      return;
    }
    this.ideaSearch$.next(value);
  }

  protected onIdeaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.saveIdea();
      return;
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (this.isIdeaDropdownOpen()) {
        this.cancelPendingIdeaSearch();
        return;
      }
      this.closeIdeaQuickAdd();
    }
  }

  protected selectIdeaVenue(result: GeocodingResult): void {
    this.ideaPlace.set({
      name: result.name,
      lat: result.lat,
      lng: result.lng,
      address: result.displayName,
    });
    const current = this.ideaTitle().trim();
    if (!current || current === this.lastIdeaSearchQuery) {
      this.ideaTitle.set(result.name);
    }
    if (result.suggestedCategory) {
      this.ideaCategory.set(result.suggestedCategory);
    }
    this.ideaResults.set([]);
    this.cancelPendingIdeaSearch();
  }

  protected clearIdeaVenue(): void {
    this.ideaPlace.set(null);
  }

  protected saveIdea(): void {
    const title = this.ideaTitle().trim();
    if (!title) return;
    this.tripService.addActivity(this.trip().id, this.ideasContainer(), {
      title,
      category: this.ideaCategory(),
      place: this.ideaPlace() ?? undefined,
    });
    this.closeIdeaQuickAdd();
  }

  protected onDropIdea(event: CdkDragDrop<ActivityContainer>): void {
    this.activityDropped.emit(event);
  }

  protected scheduleIdeaToDay(index: number, event: Event): void {
    const selectEl = event.target as HTMLSelectElement;
    const targetDayId = selectEl.value;
    if (!targetDayId) return;
    const targetDay = this.allDays().find(d => d.dayId === targetDayId);
    if (!targetDay) return;

    this.tripService.moveActivity(
      this.trip().id,
      this.ideasContainer(),
      {kind: 'day', dayId: targetDayId},
      index,
      targetDay.day.activities.length,
    );
    selectEl.value = '';
  }

  protected onFocusIdeaVenue(idea: ItineraryActivity): void {
    if (!idea.place) return;
    this.focusCoordinate.emit({
      lat: idea.place.lat,
      lng: idea.place.lng,
      zoom: 14,
    });
  }

  protected removeIdea(ideaId: string): void {
    this.tripService.removeActivity(
      this.trip().id,
      this.ideasContainer(),
      ideaId,
    );
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Node)) return;

    const hotelEl = this.hotelContainer()?.nativeElement;
    if (
      hotelEl &&
      !hotelEl.contains(target) &&
      (this.isHotelDropdownOpen() || this.isSearchingHotel())
    ) {
      this.cancelPendingHotelSearch();
    }

    const ideaEl = this.ideaContainer()?.nativeElement;
    if (
      ideaEl &&
      !ideaEl.contains(target) &&
      (this.isIdeaDropdownOpen() || this.isSearchingIdea())
    ) {
      this.cancelPendingIdeaSearch();
    }
  }

  private cancelPendingHotelSearch(): void {
    this.isSearchingHotel.set(false);
    this.isHotelDropdownOpen.set(false);
    this.cancelHotelSearch$.next();
  }

  private cancelPendingIdeaSearch(): void {
    this.isSearchingIdea.set(false);
    this.isIdeaDropdownOpen.set(false);
    this.cancelIdeaSearch$.next();
  }
}
