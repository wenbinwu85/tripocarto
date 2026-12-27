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
  ActivityContainer,
  Trip,
  TripStop,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {sanitizeHexColor} from '../../../../core/utils/sanitize.utils';
import {
  DerivedDaySchedule,
  DerivedStopSchedule,
  DerivedTripSchedule,
} from '../../../../core/utils/trip-schedule.utils';
import {JourneyDayCardComponent} from './journey-day-card.component';
import {JourneyStopChapterComponent} from './journey-stop-chapter.component';
import {
  CapturedPinEvent,
  DEFAULT_INITIAL_STOP_DAYS,
  LegPairRef,
  MAX_STOP_DAYS,
  MIN_STOP_DAYS,
  OpenLegRequest,
  OpenQuickAddRequest,
  PinTargetRequest,
  formatGeocodingSubtitle,
  isValidGeoPoint,
  onlyStopDragPredicate,
} from './journey-rail.models';

export type {
  CapturedPinEvent,
  OpenQuickAddRequest,
  PinTargetRequest,
} from './journey-rail.models';

type AllDaysEntry =
  | {kind: 'day'; key: string; day: DerivedDaySchedule}
  | {kind: 'pass-through'; key: string; stopSchedule: DerivedStopSchedule};

let nextAddStopDropdownId = 0;

@Component({
  selector: 'app-trip-journey-rail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    DragDropModule,
    JourneyStopChapterComponent,
    JourneyDayCardComponent,
  ],
  host: {
    class: 'block',
    '(document:click)': 'onDocumentClick($event)',
  },
  templateUrl: './trip-journey-rail.component.html',
})
export class TripJourneyRailComponent {
  readonly trip = input.required<Trip>();
  readonly schedule = input.required<DerivedTripSchedule>();
  readonly showActivityPins = input.required<boolean>();
  readonly showBucketOverlay = input<boolean>(false);
  readonly hasUnvisitedBucketItems = input<boolean>(false);
  readonly activeDayId = input<string | null>(null);
  readonly highlightedStopIds = input<string[]>([]);
  readonly expandedStopIds = input<ReadonlySet<string>>(new Set<string>());
  readonly highlightedActivityId = input<string | null>(null);
  readonly capturedPin = input<CapturedPinEvent | null>(null);
  readonly openQuickAddRequest = input<OpenQuickAddRequest | null>(null);

  readonly showActivityPinsChange = output<boolean>();
  readonly showBucketOverlayChange = output<boolean>();
  readonly activeDayIdChange = output<string | null>();
  readonly toggleStopExpand = output<string>();
  readonly focusStop = output<TripStop>();
  readonly focusCoordinate = output<{lat: number; lng: number; zoom?: number}>();
  readonly editStopDetails = output<string>();
  readonly requestMapPin = output<PinTargetRequest>();
  readonly openDocument = output<string>();
  readonly openExpense = output<string>();
  readonly stopAdded = output<TripStop>();

  readonly i18n = inject(I18nService);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly addStopContainer =
    viewChild<ElementRef<HTMLElement>>('addStopContainer');

  protected readonly viewMode = signal<'by-stop' | 'all-days'>('by-stop');
  protected readonly openLegRequest = signal<OpenLegRequest | null>(null);
  private readonly consumedCapturedPinKey = signal<string | null>(null);
  private readonly consumedQuickAddKey = signal<string | null>(null);
  protected readonly activeCapturedPin = computed<CapturedPinEvent | null>(() => {
    const pin = this.capturedPin();
    if (!pin) return null;
    const key = `${this.trip().id}:${pin.seq}`;
    return key === this.consumedCapturedPinKey() ? null : pin;
  });
  protected readonly activeQuickAddRequest = computed<OpenQuickAddRequest | null>(
    () => {
      const req = this.openQuickAddRequest();
      if (!req) return null;
      const key = `${this.trip().id}:${req.seq}`;
      return key === this.consumedQuickAddKey() ? null : req;
    },
  );
  protected readonly minStopDays = MIN_STOP_DAYS;
  protected readonly maxStopDays = MAX_STOP_DAYS;
  protected readonly onlyStopDrag = onlyStopDragPredicate;
  protected readonly addStopDropdownId = `journey-add-stop-listbox-${nextAddStopDropdownId++}`;

  // Bottom Quick-Add Stop bar state
  protected readonly addStopQuery = signal('');
  protected readonly addStopInitialDays = signal(DEFAULT_INITIAL_STOP_DAYS);
  protected readonly addStopResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingStop = signal(false);
  protected readonly isAddStopDropdownOpen = signal(false);

  private readonly addStopSearch$ = new Subject<string>();
  private readonly cancelAddStopSearch$ = new Subject<void>();
  private legRequestSeq = 0;
  private lastQuickAddSeq = -1;

  protected readonly tripColor = computed(() =>
    sanitizeHexColor(this.trip().color),
  );

  protected readonly highlightedStopSet = computed<ReadonlySet<string>>(
    () => new Set(this.highlightedStopIds()),
  );

  protected readonly hasGeocodedPins = computed<boolean>(() => {
    const t = this.trip();
    for (const stop of t.stops) {
      if (stop.ideas.some(idea => isValidGeoPoint(idea.place))) {
        return true;
      }
      for (const day of stop.days) {
        if (day.activities.some(act => isValidGeoPoint(act.place))) {
          return true;
        }
      }
    }
    for (const day of t.unassignedDays ?? []) {
      if (day.activities.some(act => isValidGeoPoint(act.place))) {
        return true;
      }
    }
    return false;
  });

  protected readonly totalIdeasCount = computed<number>(() =>
    this.trip().stops.reduce((sum, stop) => sum + stop.ideas.length, 0),
  );

  protected readonly allDaysEntries = computed<AllDaysEntry[]>(() => {
    const sched = this.schedule();
    const passThroughStops = sched.stops.filter(s => s.isPassThrough);
    const entries: AllDaysEntry[] = [];
    const emittedStopIds = new Set<string>();

    for (const day of sched.allDays) {
      for (const pt of passThroughStops) {
        if (
          !emittedStopIds.has(pt.stop.id) &&
          pt.startDayIndex <= day.dayIndex
        ) {
          emittedStopIds.add(pt.stop.id);
          entries.push({
            kind: 'pass-through',
            key: `pt-${pt.stop.id}`,
            stopSchedule: pt,
          });
        }
      }
      entries.push({
        kind: 'day',
        key: `day-${day.dayId}`,
        day,
      });
    }

    for (const pt of passThroughStops) {
      if (!emittedStopIds.has(pt.stop.id)) {
        emittedStopIds.add(pt.stop.id);
        entries.push({
          kind: 'pass-through',
          key: `pt-${pt.stop.id}`,
          stopSchedule: pt,
        });
      }
    }

    return entries;
  });

  private readonly lastStopBias = computed<{lat: number; lng: number} | undefined>(
    () => {
      const stops = this.trip().stops;
      if (stops.length === 0) return undefined;
      const last = stops[stops.length - 1];
      return {lat: last.lat, lng: last.lng};
    },
  );

  constructor() {
    merge(
      this.addStopSearch$.pipe(map(raw => raw.trim())),
      this.cancelAddStopSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearchingStop.set(valid);
          if (q !== null && !valid) {
            this.isAddStopDropdownOpen.set(false);
          }
        }),
        switchMap(q =>
          q !== null && q.length >= 2
            ? this.geocodingService
                .searchAll(q, this.lastStopBias())
                .pipe(catchError(() => of([])))
            : NEVER,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        if (this.addStopQuery().trim().length < 2) {
          this.isSearchingStop.set(false);
          this.isAddStopDropdownOpen.set(false);
          return;
        }
        this.addStopResults.set(results);
        this.isSearchingStop.set(false);
        this.isAddStopDropdownOpen.set(results.length > 0);
      });

    // Ensure target stop expands when Ruling R3 openQuickAddRequest targets a day inside a collapsed stop
    effect(() => {
      const req = this.openQuickAddRequest();
      if (!req || req.seq === this.lastQuickAddSeq) return;
      this.lastQuickAddSeq = req.seq;
      untracked(() => {
        const derivedDay = this.schedule().dayById.get(req.dayId);
        if (
          derivedDay?.stop &&
          !this.expandedStopIds().has(derivedDay.stop.id)
        ) {
          this.toggleStopExpand.emit(derivedDay.stop.id);
        }
        this.scrollToElement(`journey-day-${req.dayId}`);
      });
    });
  }

  protected setViewMode(mode: 'by-stop' | 'all-days'): void {
    if (mode === 'all-days') {
      this.openLegRequest.set(null);
    }
    this.viewMode.set(mode);
  }

  protected onCapturedPinConsumed(seq: number): void {
    if (this.capturedPin()?.seq === seq) {
      this.consumedCapturedPinKey.set(`${this.trip().id}:${seq}`);
    }
  }

  protected onQuickAddConsumed(seq: number): void {
    if (this.openQuickAddRequest()?.seq === seq) {
      this.consumedQuickAddKey.set(`${this.trip().id}:${seq}`);
    }
  }

  protected onLegRequestConsumed(seq: number): void {
    if (this.openLegRequest()?.seq === seq) {
      this.openLegRequest.set(null);
    }
  }

  protected toggleActivityPins(): void {
    this.showActivityPinsChange.emit(!this.showActivityPins());
  }

  protected toggleBucketOverlay(): void {
    this.showBucketOverlayChange.emit(!this.showBucketOverlay());
  }

  protected formatSubtitle(result: GeocodingResult): string {
    return formatGeocodingSubtitle(result);
  }

  protected getPrevStopFor(stopIndex: number): TripStop | null {
    const stops = this.trip().stops;
    return stopIndex > 0 ? stops[stopIndex - 1] : null;
  }

  protected isStopExpanded(stopId: string): boolean {
    return this.expandedStopIds().has(stopId);
  }

  protected isStopHighlighted(stopId: string): boolean {
    return this.highlightedStopSet().has(stopId);
  }

  protected dropStop(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex !== event.currentIndex) {
      this.tripService.reorderStops(
        this.trip().id,
        event.previousIndex,
        event.currentIndex,
      );
    }
  }

  protected dropActivity(event: CdkDragDrop<ActivityContainer>): void {
    const source = event.previousContainer.data;
    const target = event.container.data;
    if (!source || !target) return;
    if (
      event.previousContainer === event.container &&
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.tripService.moveActivity(
      this.trip().id,
      source,
      target,
      event.previousIndex,
      event.currentIndex,
    );
  }

  protected onJumpToStop(stopId: string): void {
    this.viewMode.set('by-stop');
    if (!this.expandedStopIds().has(stopId)) {
      this.toggleStopExpand.emit(stopId);
    }
    this.scrollToElement(`stop-chapter-${stopId}`);
  }

  protected onEditLeg(pair: LegPairRef): void {
    this.viewMode.set('by-stop');
    this.legRequestSeq += 1;
    this.openLegRequest.set({
      fromStopId: pair.fromStopId,
      toStopId: pair.toStopId,
      seq: this.legRequestSeq,
    });
    this.scrollToElement(`stop-chapter-${pair.toStopId}`);
  }

  protected onAddUnassignedDay(): void {
    this.tripService.addUnassignedDay(this.trip().id);
  }

  // --- Bottom Inline Quick-Add Stop Bar ---
  protected stepInitialDays(delta: number): void {
    this.addStopInitialDays.update(curr =>
      Math.min(MAX_STOP_DAYS, Math.max(MIN_STOP_DAYS, curr + delta)),
    );
  }

  protected onAddStopQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.addStopQuery.set(value);
    if (value.trim().length < 2) {
      this.addStopResults.set([]);
      this.cancelPendingAddStopSearch();
      return;
    }
    this.addStopSearch$.next(value);
  }

  protected onAddStopFocus(): void {
    if (
      this.addStopQuery().trim().length >= 2 &&
      this.addStopResults().length > 0
    ) {
      this.isAddStopDropdownOpen.set(true);
    }
  }

  protected onAddStopKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancelPendingAddStopSearch();
    }
  }

  protected selectAddStopResult(result: GeocodingResult): void {
    const created = this.tripService.addStop(
      this.trip().id,
      {
        name: result.name,
        lat: result.lat,
        lng: result.lng,
        countryCode: result.countryCode,
        countryName: result.country,
      },
      {initialDays: this.addStopInitialDays()},
    );
    this.addStopQuery.set('');
    this.addStopResults.set([]);
    this.cancelPendingAddStopSearch();
    if (created) {
      this.stopAdded.emit(created);
    }
  }

  protected onDocumentClick(event: Event): void {
    const container = this.addStopContainer()?.nativeElement;
    const target = event.target;
    if (
      container &&
      target instanceof Node &&
      !container.contains(target) &&
      (this.isAddStopDropdownOpen() || this.isSearchingStop())
    ) {
      this.cancelPendingAddStopSearch();
    }
  }

  private scrollToElement(elementId: string): void {
    if (!this.isBrowser) return;
    afterNextRender(
      () => {
        const el = document.getElementById(elementId);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({behavior: 'smooth', block: 'nearest'});
        }
      },
      {injector: this.injector},
    );
  }

  private cancelPendingAddStopSearch(): void {
    this.isSearchingStop.set(false);
    this.isAddStopDropdownOpen.set(false);
    this.cancelAddStopSearch$.next();
  }
}
