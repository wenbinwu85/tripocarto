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
  Subscription,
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
  RouteLeg,
  Trip,
  TripDocument,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {RoutingService} from '../../../../core/services/routing.service';
import {TripService} from '../../../../core/services/trip.service';
import {haversineDistanceKm} from '../../../../core/utils/geo.utils';
import {sanitizeHexColor} from '../../../../core/utils/sanitize.utils';
import {
  DerivedDaySchedule,
  formatDurationMinutes,
  hasOutOfOrderTimedActivities,
} from '../../../../core/utils/trip-schedule.utils';
import {
  ACTIVITY_CATEGORY_OPTIONS,
  CapturedPinEvent,
  DURATION_PRESETS,
  LegPairRef,
  OpenQuickAddRequest,
  PinTargetRequest,
  estimateIntraDayHop,
  formatGeocodingSubtitle,
  getCategoryOption,
  getTransportIcon,
  isValidGeoPoint,
  onlyActivityDragPredicate,
} from './journey-rail.models';

export interface IntraDayHopDisplay {
  mode: 'walk' | 'drive';
  distanceKm: number;
  durationMinutes: number;
  source: 'estimate' | 'osrm';
}

interface HopSpec {
  key: string;
  toActivityId: string;
  from: GeoPoint;
  to: GeoPoint;
  mode: 'walk' | 'drive';
  distanceKm: number;
  estimatedMinutes: number;
}

let nextVenueDropdownId = 0;

@Component({
  selector: 'app-journey-day-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DragDropModule],
  host: {
    class: 'block',
    '(document:click)': 'onDocumentClick($event)',
  },
  templateUrl: './journey-day-card.component.html',
})
export class JourneyDayCardComponent {
  readonly trip = input.required<Trip>();
  readonly daySchedule = input.required<DerivedDaySchedule>();
  readonly isActiveDay = input<boolean>(false);
  readonly showStopBadge = input<boolean>(false);
  readonly highlightedActivityId = input<string | null>(null);
  readonly capturedPin = input<CapturedPinEvent | null>(null);
  readonly openQuickAddRequest = input<OpenQuickAddRequest | null>(null);
  readonly stopAnchorCoord = input<{lat: number; lng: number} | null>(null);

  readonly activeDayChange = output<string | null>();
  readonly jumpToStop = output<string>();
  readonly editLeg = output<LegPairRef>();
  readonly focusCoordinate = output<{lat: number; lng: number; zoom?: number}>();
  readonly requestMapPin = output<PinTargetRequest>();
  readonly openDocument = output<string>();
  readonly openExpense = output<string>();
  readonly activityDropped = output<CdkDragDrop<ActivityContainer>>();
  readonly capturedPinConsumed = output<number>();
  readonly quickAddConsumed = output<number>();

  readonly i18n = inject(I18nService);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly routingService = inject(RoutingService);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly subtitleInput =
    viewChild<ElementRef<HTMLInputElement>>('subtitleInput');
  private readonly activityInput =
    viewChild<ElementRef<HTMLInputElement>>('activityInput');
  private readonly formContainer =
    viewChild<ElementRef<HTMLElement>>('formContainer');

  protected readonly categories = ACTIVITY_CATEGORY_OPTIONS;
  protected readonly durationPresets = DURATION_PRESETS;
  protected readonly onlyActivityDrag = onlyActivityDragPredicate;
  protected readonly venueDropdownId = `journey-venue-listbox-${nextVenueDropdownId++}`;

  protected readonly isEditingSubtitle = signal(false);
  protected readonly subtitleDraft = signal('');
  protected readonly confirmingDeleteDay = signal(false);

  // Unified Quick-Add / Edit Activity Form state
  protected readonly formMode = signal<'add' | 'edit' | null>(null);
  protected readonly editingActivityId = signal<string | null>(null);
  protected readonly formTitle = signal('');
  protected readonly formCategory = signal<ActivityCategory>('activity');
  protected readonly formTime = signal('');
  protected readonly formDuration = signal<number | null>(null);
  protected readonly formNotes = signal('');
  protected readonly formPlace = signal<GeoPoint | null>(null);
  protected readonly formDocumentId = signal('');
  protected readonly formExpenseId = signal('');

  protected readonly venueResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingVenue = signal(false);
  protected readonly isVenueDropdownOpen = signal(false);

  protected readonly hopByTargetId = signal<Map<string, IntraDayHopDisplay>>(
    new Map(),
  );

  private readonly venueSearch$ = new Subject<string>();
  private readonly cancelVenueSearch$ = new Subject<void>();
  private lastVenueSearchQuery = '';
  private userSelectedCategory = false;
  private lastCapturedSeq = -1;
  private lastQuickAddSeq = -1;

  protected readonly dayContainer = computed<ActivityContainer>(() => ({
    kind: 'day',
    dayId: this.daySchedule().dayId,
  }));

  protected readonly tripColor = computed(() =>
    sanitizeHexColor(this.trip().color),
  );

  protected readonly dayDateLabel = computed<string | null>(() => {
    const date = this.daySchedule().date;
    if (!date) return null;
    const weekday = this.i18n.formatWeekdayShort(date);
    const monthDay = this.i18n.formatMonthDay(date);
    return `${weekday} ${monthDay}`.trim();
  });

  protected readonly plannedDurationLabel = computed<string | null>(() => {
    const mins = this.daySchedule().plannedMinutes;
    return mins > 0 ? formatDurationMinutes(mins, this.i18n.isZh()) : null;
  });

  protected readonly showSortButton = computed<boolean>(() =>
    hasOutOfOrderTimedActivities(this.daySchedule().day.activities),
  );

  protected readonly isUnassignedDay = computed<boolean>(
    () => this.daySchedule().stop === null,
  );

  protected readonly hasLinkableItems = computed<boolean>(
    () =>
      this.trip().documents.length > 0 ||
      this.trip().budget.expenses.length > 0,
  );

  protected readonly docById = computed<Map<string, TripDocument>>(() => {
    const map = new Map<string, TripDocument>();
    for (const doc of this.trip().documents) {
      map.set(doc.id, doc);
    }
    return map;
  });

  protected readonly expenseById = computed<Map<string, Expense>>(() => {
    const map = new Map<string, Expense>();
    for (const exp of this.trip().budget.expenses) {
      map.set(exp.id, exp);
    }
    return map;
  });

  protected readonly stopById = computed(() => {
    const map = new Map<string, {name: string; lat: number; lng: number}>();
    for (const stop of this.trip().stops) {
      map.set(stop.id, stop);
    }
    return map;
  });

  protected readonly effectiveBiasCoord = computed<{
    lat: number;
    lng: number;
  } | null>(() => {
    const explicit = this.stopAnchorCoord();
    if (explicit) return explicit;
    const stop = this.daySchedule().stop;
    if (!stop) return null;
    return stop.stay
      ? {lat: stop.stay.lat, lng: stop.stay.lng}
      : {lat: stop.lat, lng: stop.lng};
  });

  private readonly hopSpecs = computed<HopSpec[]>(() => {
    const activities = this.daySchedule().day.activities;
    const specs: HopSpec[] = [];
    let prev: (ItineraryActivity & {place: GeoPoint}) | null = null;

    for (const act of activities) {
      if (!isValidGeoPoint(act.place)) continue;
      if (prev) {
        const distKm = haversineDistanceKm(prev.place, act.place);
        const est = estimateIntraDayHop(distKm);
        if (est) {
          const key = `${prev.id}->${act.id}:${prev.place.lat.toFixed(4)},${prev.place.lng.toFixed(4)}->${act.place.lat.toFixed(4)},${act.place.lng.toFixed(4)}`;
          specs.push({
            key,
            toActivityId: act.id,
            from: prev.place,
            to: act.place,
            mode: est.mode,
            distanceKm: distKm,
            estimatedMinutes: est.durationMinutes,
          });
        }
      }
      prev = {
        ...act,
        place: act.place,
      };
    }

    return specs;
  });

  constructor() {
    merge(
      this.venueSearch$.pipe(map(raw => raw.trim())),
      this.cancelVenueSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearchingVenue.set(valid);
          if (q !== null && !valid) {
            this.isVenueDropdownOpen.set(false);
          }
        }),
        switchMap(q => {
          if (q === null || q.length < 2) {
            return NEVER;
          }
          this.lastVenueSearchQuery = q;
          return this.geocodingService
            .searchVenues(q, this.effectiveBiasCoord() ?? undefined)
            .pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        if (this.formMode() === null || this.formTitle().trim().length < 2) {
          this.isSearchingVenue.set(false);
          this.isVenueDropdownOpen.set(false);
          return;
        }
        this.venueResults.set(results);
        this.isSearchingVenue.set(false);
        this.isVenueDropdownOpen.set(results.length > 0);
      });

    // Compute instant Haversine/cached intra-day travel hops and upgrade active days via OSRM
    effect(onCleanup => {
      const specs = this.hopSpecs();
      const active = this.isActiveDay();

      if (specs.length === 0) {
        this.hopByTargetId.set(new Map());
        return;
      }

      const initial = new Map<string, IntraDayHopDisplay>();
      const subs: Subscription[] = [];

      for (const spec of specs) {
        const cached = this.isBrowser
          ? this.routingService.getCachedLegRoute(
              spec.from,
              spec.to,
              spec.mode,
            )
          : null;
        if (cached) {
          initial.set(spec.toActivityId, {
            mode: spec.mode,
            distanceKm: cached.distanceKm,
            durationMinutes:
              cached.durationMinutes > 0
                ? cached.durationMinutes
                : spec.estimatedMinutes,
            source: 'osrm',
          });
        } else {
          initial.set(spec.toActivityId, {
            mode: spec.mode,
            distanceKm: spec.distanceKm,
            durationMinutes: spec.estimatedMinutes,
            source: 'estimate',
          });
          if (this.isBrowser && active) {
            const sub = this.routingService
              .getLegRoute(spec.from, spec.to, spec.mode)
              .subscribe(route => {
                if (!route) return;
                this.hopByTargetId.update(prev => {
                  const next = new Map(prev);
                  next.set(spec.toActivityId, {
                    mode: spec.mode,
                    distanceKm: route.distanceKm,
                    durationMinutes:
                      route.durationMinutes > 0
                        ? route.durationMinutes
                        : spec.estimatedMinutes,
                    source: 'osrm',
                  });
                  return next;
                });
              });
            subs.push(sub);
          }
        }
      }

      this.hopByTargetId.set(initial);
      onCleanup(() => {
        for (const sub of subs) {
          sub.unsubscribe();
        }
      });
    });

    // Listen to openQuickAddRequest (Ruling R3)
    effect(() => {
      const req = this.openQuickAddRequest();
      const myDayId = this.daySchedule().dayId;
      if (!req || req.dayId !== myDayId || req.seq === this.lastQuickAddSeq) {
        return;
      }
      this.lastQuickAddSeq = req.seq;
      untracked(() => {
        this.openAddForm();
        this.quickAddConsumed.emit(req.seq);
      });
    });

    // Listen to capturedPin responses from map targeting mode
    effect(() => {
      const event = this.capturedPin();
      const myDayId = this.daySchedule().dayId;
      if (
        !event ||
        event.target.kind !== 'activity' ||
        event.target.dayId !== myDayId ||
        event.seq === this.lastCapturedSeq
      ) {
        return;
      }
      this.lastCapturedSeq = event.seq;
      untracked(() => {
        this.applyCapturedPin(event);
        this.capturedPinConsumed.emit(event.seq);
      });
    });
  }

  protected getCategoryMeta(category: ActivityCategory) {
    return getCategoryOption(category);
  }

  protected getLegIcon(mode?: RouteLeg['mode']): string {
    return getTransportIcon(mode);
  }

  protected formatDuration(minutes?: number): string | null {
    if (!minutes || minutes <= 0) return null;
    return formatDurationMinutes(minutes, this.i18n.isZh());
  }

  protected formatSubtitle(result: GeocodingResult): string {
    return formatGeocodingSubtitle(result);
  }

  protected formatExpenseChip(exp: Expense): string {
    const amount = this.i18n.formatCurrency(
      exp.amount,
      exp.currency || this.trip().budget.currency || DEFAULT_CURRENCY,
      true,
    );
    return exp.description ? `${exp.description} · ${amount}` : amount;
  }

  protected formatLegTitle(leg: RouteLeg): string {
    const fromName = this.stopById().get(leg.fromStopId)?.name ?? '';
    const toName = this.stopById().get(leg.toStopId)?.name ?? '';
    return this.i18n.t('leg.transferTitle', {from: fromName, to: toName});
  }

  protected formatLegMeta(leg: RouteLeg): string {
    const parts: string[] = [];
    if (leg.carrier) {
      parts.push(leg.carrier);
    } else if (leg.mode) {
      parts.push(this.i18n.getTransportModeLabel(leg.mode));
    }
    if (leg.departureTime) {
      parts.push(leg.departureTime);
    }
    if (leg.durationMinutes && leg.durationMinutes > 0) {
      parts.push(formatDurationMinutes(leg.durationMinutes, this.i18n.isZh()));
    }
    const from = this.stopById().get(leg.fromStopId);
    const to = this.stopById().get(leg.toStopId);
    if (from && to) {
      const km = haversineDistanceKm(from, to);
      if (km > 0) {
        parts.push(this.i18n.formatDistance(km));
      }
    }
    return parts.join(' · ');
  }

  protected formatHopLabel(hop: IntraDayHopDisplay): string {
    return `${this.i18n.formatTravelDuration(hop.durationMinutes)} · ${this.i18n.formatDistance(hop.distanceKm)}`;
  }

  protected toggleOnMap(): void {
    this.activeDayChange.emit(
      this.isActiveDay() ? null : this.daySchedule().dayId,
    );
  }

  protected onSortByTime(): void {
    this.tripService.sortDayActivitiesByTime(
      this.trip().id,
      this.daySchedule().dayId,
    );
  }

  protected onRemoveDayClick(): void {
    const schedule = this.daySchedule();
    if (this.isUnassignedDay() && schedule.day.activities.length > 0) {
      this.confirmingDeleteDay.set(true);
      return;
    }
    this.tripService.removeDay(this.trip().id, schedule.dayId);
  }

  protected confirmRemoveDay(): void {
    this.confirmingDeleteDay.set(false);
    this.tripService.removeDay(this.trip().id, this.daySchedule().dayId);
  }

  protected cancelRemoveDay(): void {
    this.confirmingDeleteDay.set(false);
  }

  protected startEditSubtitle(): void {
    this.subtitleDraft.set(this.daySchedule().day.title ?? '');
    this.isEditingSubtitle.set(true);
    if (this.isBrowser) {
      afterNextRender(
        () => {
          this.subtitleInput()?.nativeElement.focus();
        },
        {injector: this.injector},
      );
    }
  }

  protected onSubtitleInput(event: Event): void {
    this.subtitleDraft.set((event.target as HTMLInputElement).value);
  }

  protected saveSubtitle(): void {
    if (!this.isEditingSubtitle()) return;
    this.isEditingSubtitle.set(false);
    this.tripService.updateDayTitle(
      this.trip().id,
      this.daySchedule().dayId,
      this.subtitleDraft(),
    );
  }

  protected cancelSubtitle(): void {
    this.isEditingSubtitle.set(false);
    this.subtitleDraft.set(this.daySchedule().day.title ?? '');
  }

  protected onDrop(event: CdkDragDrop<ActivityContainer>): void {
    this.activityDropped.emit(event);
  }

  protected openAddForm(): void {
    this.cancelPendingVenueSearch();
    this.formMode.set('add');
    this.editingActivityId.set(null);
    this.formTitle.set('');
    this.formCategory.set('sight');
    this.formTime.set('');
    this.formDuration.set(null);
    this.formNotes.set('');
    this.formPlace.set(null);
    this.formDocumentId.set('');
    this.formExpenseId.set('');
    this.venueResults.set([]);
    this.lastVenueSearchQuery = '';
    this.userSelectedCategory = false;
    this.focusActivityInput();
  }

  protected openEditForm(act: ItineraryActivity): void {
    this.cancelPendingVenueSearch();
    this.formMode.set('edit');
    this.editingActivityId.set(act.id);
    this.formTitle.set(act.title);
    this.formCategory.set(act.category);
    this.formTime.set(act.time ?? '');
    this.formDuration.set(act.durationMinutes ?? null);
    this.formNotes.set(act.notes ?? '');
    this.formPlace.set(act.place ? {...act.place} : null);
    this.formDocumentId.set(act.documentId ?? '');
    this.formExpenseId.set(act.expenseId ?? '');
    this.venueResults.set([]);
    this.lastVenueSearchQuery = '';
    this.userSelectedCategory = true;
    this.focusActivityInput();
  }

  protected cancelForm(): void {
    this.cancelPendingVenueSearch();
    this.formMode.set(null);
    this.editingActivityId.set(null);
    this.venueResults.set([]);
    this.lastVenueSearchQuery = '';
  }

  protected onFormTitleInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.formTitle.set(value);
    if (value.trim().length < 2) {
      this.venueResults.set([]);
      this.cancelPendingVenueSearch();
      return;
    }
    this.venueSearch$.next(value);
  }

  protected onFormTitleFocus(): void {
    if (
      this.formTitle().trim().length >= 2 &&
      this.venueResults().length > 0
    ) {
      this.isVenueDropdownOpen.set(true);
    }
  }

  protected onFormInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.saveForm();
      return;
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (this.isVenueDropdownOpen()) {
        this.cancelPendingVenueSearch();
        return;
      }
      this.cancelForm();
    }
  }

  protected selectVenue(result: GeocodingResult): void {
    const place: GeoPoint = {
      name: result.name,
      lat: result.lat,
      lng: result.lng,
      address: result.displayName,
    };
    this.formPlace.set(place);
    const currentTitle = this.formTitle().trim();
    if (!currentTitle || currentTitle === this.lastVenueSearchQuery) {
      this.formTitle.set(result.name);
    }
    if (!this.userSelectedCategory && result.suggestedCategory) {
      this.formCategory.set(result.suggestedCategory);
    }
    this.venueResults.set([]);
    this.cancelPendingVenueSearch();
  }

  protected clearVenuePin(): void {
    this.formPlace.set(null);
  }

  protected selectCategory(category: ActivityCategory): void {
    this.userSelectedCategory = true;
    this.formCategory.set(category);
  }

  protected onTimeInput(event: Event): void {
    this.formTime.set((event.target as HTMLInputElement).value);
  }

  protected toggleDurationPreset(minutes: number): void {
    this.formDuration.update(curr => (curr === minutes ? null : minutes));
  }

  protected onNotesInput(event: Event): void {
    this.formNotes.set((event.target as HTMLInputElement).value);
  }

  protected onDocumentSelectChange(event: Event): void {
    this.formDocumentId.set((event.target as HTMLSelectElement).value);
  }

  protected onExpenseSelectChange(event: Event): void {
    this.formExpenseId.set((event.target as HTMLSelectElement).value);
  }

  protected onPinOnMap(): void {
    const editingId = this.editingActivityId();
    this.cancelPendingVenueSearch();
    this.requestMapPin.emit({
      kind: 'activity',
      dayId: this.daySchedule().dayId,
      ...(this.formMode() === 'edit' && editingId
        ? {editingActivityId: editingId}
        : {}),
    });
  }

  protected saveForm(): void {
    const title = this.formTitle().trim();
    if (!title) return;

    const payload = {
      title,
      category: this.formCategory(),
      time: this.formTime().trim() || undefined,
      durationMinutes: this.formDuration() ?? undefined,
      notes: this.formNotes().trim() || undefined,
      place: this.formPlace() ?? undefined,
      documentId: this.formDocumentId().trim() || undefined,
      expenseId: this.formExpenseId().trim() || undefined,
    };

    const mode = this.formMode();
    const editId = this.editingActivityId();

    if (mode === 'edit' && editId) {
      this.tripService.updateActivity(
        this.trip().id,
        this.dayContainer(),
        editId,
        payload,
      );
    } else if (mode === 'add') {
      this.tripService.addActivity(
        this.trip().id,
        this.dayContainer(),
        payload,
      );
    }

    this.cancelForm();
  }

  protected removeActivity(activityId: string): void {
    if (this.formMode() === 'edit' && this.editingActivityId() === activityId) {
      this.cancelForm();
    }
    this.tripService.removeActivity(
      this.trip().id,
      this.dayContainer(),
      activityId,
    );
  }

  protected onFocusVenue(place: GeoPoint): void {
    this.focusCoordinate.emit({lat: place.lat, lng: place.lng, zoom: 14});
  }

  protected onDocumentClick(event: Event): void {
    const container = this.formContainer()?.nativeElement;
    const target = event.target;
    if (
      container &&
      target instanceof Node &&
      !container.contains(target) &&
      (this.isVenueDropdownOpen() || this.isSearchingVenue())
    ) {
      this.cancelPendingVenueSearch();
    }
  }

  private applyCapturedPin(event: CapturedPinEvent): void {
    const targetEditId =
      event.target.kind === 'activity'
        ? event.target.editingActivityId
        : undefined;

    if (targetEditId) {
      if (this.formMode() !== 'edit' || this.editingActivityId() !== targetEditId) {
        const match = this.daySchedule().day.activities.find(
          a => a.id === targetEditId,
        );
        if (!match) return;
        this.openEditForm(match);
      }
    } else if (this.formMode() !== 'add') {
      this.openAddForm();
    }

    this.formPlace.set({
      name: event.place.name,
      lat: event.place.lat,
      lng: event.place.lng,
    });
    if (!this.formTitle().trim()) {
      this.formTitle.set(event.place.name);
    }
    if (!this.userSelectedCategory && event.suggestedCategory) {
      this.formCategory.set(event.suggestedCategory);
    }
    this.cancelPendingVenueSearch();
  }

  private focusActivityInput(): void {
    if (!this.isBrowser) return;
    afterNextRender(
      () => {
        this.activityInput()?.nativeElement.focus();
      },
      {injector: this.injector},
    );
  }

  private cancelPendingVenueSearch(): void {
    this.isSearchingVenue.set(false);
    this.isVenueDropdownOpen.set(false);
    this.cancelVenueSearch$.next();
  }
}
