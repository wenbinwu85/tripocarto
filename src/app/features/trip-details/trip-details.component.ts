import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router, RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {Subscription} from 'rxjs';
import {TranslationKey} from '../../core/i18n/en';
import {
  ActivityCategory,
  BucketList,
  Trip,
  TripDocument,
  TripPhoto,
  TripStop,
} from '../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../core/services/geocoding.service';
import {I18nService} from '../../core/services/i18n.service';
import {MediaStorageService} from '../../core/services/media-storage.service';
import {TripService} from '../../core/services/trip.service';
import {downloadTextFile} from '../../core/utils/download.utils';
import {
  buildIcsFilename,
  buildTripIcs,
  countTripCalendarEvents,
} from '../../core/utils/ics.utils';
import {renderSanitizedMarkdown} from '../../core/utils/markdown.utils';
import {
  DerivedTripSchedule,
  deriveTripSchedule,
} from '../../core/utils/trip-schedule.utils';
import {HeaderActionsComponent} from '../../shared/components/header-actions/header-actions.component';
import {
  type ActivityMarkerSelectEvent,
  type BucketItemPromoteEvent,
  DEFAULT_STOP_FOCUS_ZOOM,
  type DraftPin,
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {TripFormModalComponent} from '../../shared/components/trip-form-modal/trip-form-modal.component';
import {LinkFormModalComponent} from './components/link-form-modal/link-form-modal.component';
import {LocationFormModalComponent} from './components/location-form-modal/location-form-modal.component';
import {NotesFormModalComponent} from './components/notes-form-modal/notes-form-modal.component';
import {PhotoFormModalComponent} from './components/photo-form-modal/photo-form-modal.component';
import {TripBudgetTabComponent} from './components/trip-budget-tab/trip-budget-tab.component';
import {TripDocumentsTabComponent} from './components/trip-documents-tab/trip-documents-tab.component';
import {
  type DraftPinState,
  TripDraftPinCardComponent,
} from './components/trip-draft-pin-card/trip-draft-pin-card.component';
import {
  type CapturedPinEvent,
  type OpenQuickAddRequest,
  type PinTargetRequest,
  TripJourneyRailComponent,
} from './components/trip-journey-rail/trip-journey-rail.component';
import {TripLinksTabComponent} from './components/trip-links-tab/trip-links-tab.component';
import {TripMapSearchBarComponent} from './components/trip-map-search-bar/trip-map-search-bar.component';
import {TripMediaLightboxesComponent} from './components/trip-media-lightboxes/trip-media-lightboxes.component';
import {TripPackingTabComponent} from './components/trip-packing-tab/trip-packing-tab.component';
import {TripPhotosTabComponent} from './components/trip-photos-tab/trip-photos-tab.component';
import {TripPrintSheetComponent} from './components/trip-print-sheet/trip-print-sheet.component';
import {TripWeatherCardComponent} from './components/trip-weather-card/trip-weather-card.component';

type DetailTab = 'packing' | 'budget' | 'documents' | 'links' | 'photos';
type RailSection = 'journey' | 'overview';

const HOTEL_FOCUS_ZOOM = 15;
const VENUE_FOCUS_ZOOM = 14;
const CITY_SEARCH_ZOOM = 12;
const HIGHLIGHT_ACTIVITY_MS = 2800;
const EMPTY_BUCKET_LISTS: BucketList[] = [];

@Component({
  selector: 'app-trip-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatIconModule,
    MapComponent,
    HeaderActionsComponent,
    TripJourneyRailComponent,
    TripMapSearchBarComponent,
    TripDraftPinCardComponent,
    TripWeatherCardComponent,
    TripPackingTabComponent,
    TripBudgetTabComponent,
    TripDocumentsTabComponent,
    TripLinksTabComponent,
    TripPhotosTabComponent,
    TripMediaLightboxesComponent,
    TripPrintSheetComponent,
    LocationFormModalComponent,
    LinkFormModalComponent,
    PhotoFormModalComponent,
    NotesFormModalComponent,
    TripFormModalComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onDocumentEscape($event)',
  },
  templateUrl: './trip-details.component.html',
})
export class TripDetailsComponent {
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly mediaStorage = inject(MediaStorageService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);

  readonly id = input<string>();

  private readonly moreMenuContainer =
    viewChild<ElementRef<HTMLElement>>('moreMenuContainer');
  private readonly mapComponent = viewChild(MapComponent);
  private readonly mapSearchBar = viewChild(TripMapSearchBarComponent);
  private readonly asideHeaderActions = viewChild<HeaderActionsComponent>(
    'asideHeaderActions',
  );
  private readonly headerActionsList = viewChildren(HeaderActionsComponent);

  protected readonly tabDefinitions: {
    id: DetailTab;
    labelKey: TranslationKey;
    icon: string;
  }[] = [
    {id: 'packing', labelKey: 'details.tabPacking', icon: 'luggage'},
    {id: 'budget', labelKey: 'details.tabBudget', icon: 'account_balance_wallet'},
    {id: 'documents', labelKey: 'details.tabDocs', icon: 'folder_open'},
    {id: 'links', labelKey: 'details.tabLinks', icon: 'link'},
    {id: 'photos', labelKey: 'details.tabPhotos', icon: 'photo_library'},
  ];

  readonly railSection = signal<RailSection>('journey');
  readonly activeTab = signal<DetailTab>('packing');
  readonly isTabsExpanded = signal(false);
  readonly isDossierCollapsed = signal(false);
  readonly isMoreMenuOpen = signal(false);
  readonly confirmDeleteTrip = signal(false);
  readonly previewPhoto = signal<TripPhoto | null>(null);
  readonly previewDoc = signal<TripDocument | null>(null);
  readonly showActivityPinsOnMap = signal(true);
  readonly showBucketOverlay = signal(false);
  readonly activeItineraryDayId = signal<string | null>(null);
  readonly focusedStopCoordinate = signal<FocusedCoordinate | null>(null);
  readonly collapsedStopIds = signal<ReadonlySet<string>>(new Set());
  readonly highlightedActivityId = signal<string | null>(null);
  readonly draftPin = signal<DraftPinState | null>(null);
  readonly pinTarget = signal<PinTargetRequest | null>(null);
  readonly capturedPin = signal<CapturedPinEvent | null>(null);
  readonly openQuickAddRequest = signal<OpenQuickAddRequest | null>(null);
  readonly mapCenter = signal<{lat: number; lng: number} | null>(null);

  readonly showEditLocationModal = signal(false);
  readonly showAddLinkModal = signal(false);
  readonly showAddPhotoModal = signal(false);
  readonly showEditNotesModal = signal(false);
  readonly showEditTripModal = signal(false);
  readonly editingStopId = signal<string | null>(null);
  readonly editingLinkId = signal<string | null>(null);
  readonly editingPhotoId = signal<string | null>(null);

  private readonly viewportWidth = signal(
    this.isBrowser ? window.innerWidth : 1280,
  );

  private stopFocusSeq = 0;
  private capturedPinSeq = 0;
  private quickAddSeq = 0;
  private reverseGeoSeq = 0;
  private reverseGeoSub: Subscription | null = null;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTripId: string | undefined;
  private collapsedRailForTargeting = false;

  readonly trip = computed(() => {
    const tripId = this.id();
    return tripId ? this.tripService.getTrip(tripId) : undefined;
  });

  readonly schedule = computed<DerivedTripSchedule | null>(() => {
    const current = this.trip();
    return current ? deriveTripSchedule(current) : null;
  });

  readonly mapTrips = computed<Trip[]>(() => {
    const current = this.trip();
    return current ? [current] : [];
  });

  readonly hasUnvisitedBucketItems = computed<boolean>(() =>
    this.tripService
      .bucketLists()
      .some(list => list.items.some(item => !item.visited)),
  );

  readonly visibleTripBucketLists = computed<BucketList[]>(() => {
    if (!this.showBucketOverlay()) return EMPTY_BUCKET_LISTS;
    return this.tripService
      .bucketLists()
      .map(list => ({
        ...list,
        items: list.items.filter(item => !item.visited),
      }))
      .filter(list => list.items.length > 0);
  });

  readonly isMobile = computed(() => this.viewportWidth() < 1024);

  readonly expandedStopIds = computed<ReadonlySet<string>>(() => {
    const stops = this.trip()?.stops ?? [];
    const collapsed = this.collapsedStopIds();
    const expanded = new Set<string>();
    for (const stop of stops) {
      if (!collapsed.has(stop.id)) {
        expanded.add(stop.id);
      }
    }
    return expanded;
  });

  readonly isSearchBarCompact = computed(
    () =>
      this.viewportWidth() >= 1024 &&
      this.viewportWidth() < 1280 &&
      this.isTabsExpanded(),
  );

  readonly mapDraftPin = computed<DraftPin | null>(() => {
    const pin = this.draftPin();
    if (!pin) return null;
    return {
      lat: pin.lat,
      lng: pin.lng,
      label: pin.name || this.i18n.t('draftPin.pinnedSpot'),
    };
  });

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    const width = this.viewportWidth();
    if (width < 1024) {
      return {
        topLeft: [32, 92],
        bottomRight: [32, this.draftPin() ? 240 : 96],
      };
    }
    const leftPadding = this.isDossierCollapsed() ? 60 : 440;
    const rightPadding = this.isTabsExpanded()
      ? Math.min(480, width - 456) + 72
      : 60;
    return {
      topLeft: [leftPadding, 92],
      bottomRight: [rightPadding, 132],
    };
  });

  readonly searchBiasCoord = computed<{lat: number; lng: number} | null>(() => {
    const activeDayId = this.activeItineraryDayId();
    const sched = this.schedule();
    if (activeDayId && sched) {
      const derivedDay = sched.dayById.get(activeDayId);
      if (derivedDay?.stop) {
        const stopSched = sched.stopById.get(derivedDay.stop.id);
        if (stopSched) {
          return {
            lat: stopSched.anchorCoord.lat,
            lng: stopSched.anchorCoord.lng,
          };
        }
      }
    }
    const focused = this.focusedStopCoordinate();
    if (focused) {
      return {lat: focused.lat, lng: focused.lng};
    }
    return this.mapCenter();
  });

  readonly pinTargetingLabel = computed<string | null>(() => {
    const target = this.pinTarget();
    const sched = this.schedule();
    if (!target || !sched) return null;
    if (target.kind === 'hotel') {
      const stopName =
        sched.stopById.get(target.stopId)?.stop.name ??
        this.i18n.t('draftPin.pinnedSpot');
      return this.i18n.t('mapSearch.targetingHotel', {stop: stopName});
    }
    const dayNumber = sched.dayById.get(target.dayId)?.dayNumber ?? 1;
    const dayLabel = this.i18n.t('journey.dayNumber', {day: dayNumber});
    return this.i18n.t('mapSearch.targetingVenue', {day: dayLabel});
  });

  readonly mapHintText = computed<string>(
    () => this.pinTargetingLabel() ?? this.i18n.t('map.clickToPlot'),
  );

  readonly highlightedStopIds = computed<string[]>(() => {
    const activeDayId = this.activeItineraryDayId();
    const sched = this.schedule();
    if (!activeDayId || !sched) return [];
    const derived = sched.dayById.get(activeDayId);
    return derived?.stop ? [derived.stop.id] : [];
  });

  readonly dateRangeLabel = computed(() => {
    const sched = this.schedule();
    if (!sched) return '';
    return this.i18n.formatTripDateRange(
      sched.effectiveStartDate,
      sched.effectiveEndDate,
    );
  });

  readonly daysCountLabel = computed(() => {
    const sched = this.schedule();
    if (!sched || sched.totalDays <= 0) return '';
    return this.i18n.t('journey.daysCount', {count: sched.totalDays});
  });

  readonly durationLabel = computed(() => {
    const sched = this.schedule();
    return sched && sched.totalDays > 0 ? String(sched.totalDays) : '-';
  });

  readonly parsedNotes = computed(() => {
    const notes = this.trip()?.notes;
    return notes ? renderSanitizedMarkdown(notes, this.isBrowser) : '';
  });

  readonly searchOverlayPositionClass = computed(() => {
    const compact = this.isSearchBarCompact();
    const collapsed = this.isDossierCollapsed();
    const drawerOpen = this.isTabsExpanded();
    const visibility = collapsed ? 'flex' : 'hidden lg:flex';

    if (drawerOpen && !collapsed) {
      return compact
        ? `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-end lg:top-4 lg:left-[432px] lg:right-[calc(min(480px,100vw-456px)+32px)]`
        : `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-center lg:top-4 lg:left-[432px] lg:right-[calc(min(480px,100vw-456px)+32px)]`;
    }
    if (drawerOpen && collapsed) {
      return compact
        ? `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-end lg:top-4 lg:left-[300px] lg:right-[calc(min(480px,100vw-456px)+32px)]`
        : `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-center lg:top-4 lg:left-[300px] lg:right-[calc(min(480px,100vw-456px)+32px)]`;
    }
    if (collapsed) {
      return `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-center lg:top-4 lg:left-[300px] lg:right-[264px]`;
    }
    return `${visibility} top-[calc(4.25rem+env(safe-area-inset-top))] right-3 left-3 justify-center lg:top-4 lg:left-[432px] lg:right-[264px]`;
  });

  readonly draftPinPositionClass = computed(() => {
    const compact = this.isSearchBarCompact();
    const collapsed = this.isDossierCollapsed();
    const drawerOpen = this.isTabsExpanded();
    const mobileBase =
      'right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3';

    if (drawerOpen && !collapsed) {
      return compact
        ? `z-[45] ${mobileBase} justify-center lg:top-[4.5rem] lg:right-4 lg:bottom-auto lg:left-[432px] lg:justify-end`
        : `z-30 ${mobileBase} justify-center lg:top-[4.5rem] lg:right-[calc(min(480px,100vw-456px)+32px)] lg:bottom-auto lg:left-[432px]`;
    }
    if (drawerOpen && collapsed) {
      return compact
        ? `z-[45] ${mobileBase} justify-center lg:top-[4.5rem] lg:right-4 lg:bottom-auto lg:left-[300px] lg:justify-end`
        : `z-30 ${mobileBase} justify-center lg:top-[4.5rem] lg:right-[calc(min(480px,100vw-456px)+32px)] lg:bottom-auto lg:left-[300px]`;
    }
    if (collapsed) {
      return `z-30 ${mobileBase} justify-center lg:top-[4.5rem] lg:right-[264px] lg:bottom-auto lg:left-[300px]`;
    }
    return `z-30 ${mobileBase} justify-center lg:top-[4.5rem] lg:right-[264px] lg:bottom-auto lg:left-[432px]`;
  });

  private readonly packedCount = computed(
    () => this.trip()?.packingList?.filter(item => item.packed).length ?? 0,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelReverseGeocode();
      this.clearHighlightTimer();
    });

    // Reset transient cross-panel state whenever the routed trip ID changes.
    effect(() => {
      const tripId = this.id();
      if (tripId === this.lastTripId) return;
      this.lastTripId = tripId;
      untracked(() => {
        this.cancelReverseGeocode();
        this.clearHighlightTimer();
        this.capturedPin.set(null);
        this.openQuickAddRequest.set(null);
        this.pinTarget.set(null);
        this.draftPin.set(null);
        this.highlightedActivityId.set(null);
        this.activeItineraryDayId.set(null);
        this.focusedStopCoordinate.set(null);
        this.collapsedStopIds.set(new Set());
        this.isMoreMenuOpen.set(false);
        this.confirmDeleteTrip.set(false);
        this.previewPhoto.set(null);
        this.previewDoc.set(null);
        this.showEditLocationModal.set(false);
        this.editingStopId.set(null);
        this.showAddLinkModal.set(false);
        this.editingLinkId.set(null);
        this.showAddPhotoModal.set(false);
        this.editingPhotoId.set(null);
        this.showEditNotesModal.set(false);
        this.showEditTripModal.set(false);
        this.showBucketOverlay.set(false);
        this.collapsedRailForTargeting = false;
      });
    });

    // Dismiss any open rail popovers when collapsing so hidden menus never intercept Escape.
    effect(() => {
      if (!this.isDossierCollapsed()) return;
      untracked(() => {
        this.isMoreMenuOpen.set(false);
        this.confirmDeleteTrip.set(false);
        this.asideHeaderActions()?.dismissOverlay();
      });
    });

    effect(() => {
      const current = this.trip();
      if (!current || !this.isBrowser) return;
      for (const photo of current.photos) {
        if (photo.mediaId) {
          void this.mediaStorage.ensureObjectUrl(photo.mediaId);
        }
      }
    });
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.viewportWidth.set(window.innerWidth);
    }
  }

  protected onDocumentClick(event: Event): void {
    if (!this.isMoreMenuOpen()) return;
    const container = this.moreMenuContainer()?.nativeElement;
    const target = event.target;
    if (container && target instanceof Node && !container.contains(target)) {
      this.isMoreMenuOpen.set(false);
      this.confirmDeleteTrip.set(false);
    }
  }

  protected onDocumentEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (this.isMoreMenuOpen()) {
      event.preventDefault();
      this.isMoreMenuOpen.set(false);
      this.confirmDeleteTrip.set(false);
      return;
    }
    for (const actions of this.headerActionsList()) {
      if (actions.dismissOverlay()) {
        event.preventDefault();
        return;
      }
    }
    if (this.mapSearchBar()?.dismissOverlay()) {
      event.preventDefault();
      return;
    }
    if (this.mapComponent()?.dismissStyleMenu()) {
      event.preventDefault();
      return;
    }
    if (this.pinTarget()) {
      event.preventDefault();
      this.cancelPinTargeting();
      return;
    }
    if (this.draftPin()) {
      event.preventDefault();
      this.dismissDraftPin();
    }
  }

  protected toggleMoreMenu(): void {
    const next = !this.isMoreMenuOpen();
    this.isMoreMenuOpen.set(next);
    if (!next) {
      this.confirmDeleteTrip.set(false);
    }
  }

  protected openTab(tab: DetailTab): void {
    this.activeTab.set(tab);
    this.isTabsExpanded.set(true);
  }

  protected viewMapOnMobile(): void {
    this.isDossierCollapsed.set(true);
    this.isTabsExpanded.set(false);
  }

  protected getTabBadge(tab: DetailTab): string | null {
    const current = this.trip();
    if (!current) return null;
    switch (tab) {
      case 'packing': {
        const total = current.packingList?.length ?? 0;
        return total > 0 ? `${this.packedCount()}/${total}` : null;
      }
      case 'budget': {
        const count = current.budget?.expenses.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'documents': {
        const count = current.documents?.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'links':
        return current.links.length > 0 ? String(current.links.length) : null;
      case 'photos':
        return current.photos.length > 0 ? String(current.photos.length) : null;
    }
  }

  protected exportCalendarIcs(trip: Trip): void {
    this.isMoreMenuOpen.set(false);
    const count = countTripCalendarEvents(trip);
    if (count === 0) {
      this.tripService.showToast(this.i18n.t('toast.noCalendarEvents'));
      return;
    }

    if (this.isBrowser) {
      downloadTextFile(
        buildTripIcs(trip),
        'text/calendar;charset=utf-8',
        buildIcsFilename(trip.name),
      );
    }

    this.tripService.showToast(
      this.i18n.t('toast.exportedIcs', {
        count,
        unit:
          count === 1
            ? this.i18n.t('toast.eventUnitOne')
            : this.i18n.t('toast.eventUnitMany'),
      }),
    );
  }

  protected printTripDossier(): void {
    this.isMoreMenuOpen.set(false);
    if (this.isBrowser && typeof window !== 'undefined') {
      window.print();
    }
  }

  protected openEditTripModal(): void {
    this.isMoreMenuOpen.set(false);
    this.showEditTripModal.set(true);
  }

  protected duplicateCurrentTrip(): void {
    this.isMoreMenuOpen.set(false);
    const current = this.trip();
    if (!current) return;
    const copy = this.tripService.duplicateTrip(current.id);
    if (copy) {
      void this.router.navigate(['/trip', copy.id]);
    }
  }

  protected deleteTrip(): void {
    this.isMoreMenuOpen.set(false);
    const tripId = this.id();
    if (tripId) {
      this.tripService.deleteTrip(tripId);
      void this.router.navigate(['/']);
    }
  }

  protected onToggleStopExpand(stopId: string): void {
    this.collapsedStopIds.update(current => {
      const next = new Set(current);
      if (next.has(stopId)) {
        next.delete(stopId);
      } else {
        next.add(stopId);
      }
      return next;
    });
  }

  protected focusStopOnMap(stop: TripStop): void {
    this.focusCoordinateOnMap(stop.lat, stop.lng, DEFAULT_STOP_FOCUS_ZOOM);
  }

  protected focusCoordinateOnMap(
    lat: number,
    lng: number,
    zoom = VENUE_FOCUS_ZOOM,
  ): void {
    if (this.viewportWidth() < 1024) {
      this.isDossierCollapsed.set(true);
      this.isTabsExpanded.set(false);
    }
    this.stopFocusSeq += 1;
    this.focusedStopCoordinate.set({lat, lng, zoom, seq: this.stopFocusSeq});
  }

  protected onMapCenterChange(center: {lat: number; lng: number}): void {
    this.mapCenter.set(center);
  }

  protected onMapClick(coords: {lat: number; lng: number}): void {
    const currentTrip = this.trip();
    if (!currentTrip) return;

    const target = this.pinTarget();
    if (target) {
      this.pinTarget.set(null);
      this.restoreRailIfCollapsedForTargeting();
      this.captureMapCoordinatesForTarget(currentTrip.id, target, coords);
      return;
    }

    this.cancelReverseGeocode();
    const seq = ++this.reverseGeoSeq;
    const tripId = currentTrip.id;
    this.draftPin.set({
      lat: coords.lat,
      lng: coords.lng,
      name: '',
      isResolving: true,
    });

    this.reverseGeoSub = this.geocodingService
      .reverseGeocode(coords.lat, coords.lng)
      .subscribe({
        next: result => {
          if (seq !== this.reverseGeoSeq || this.trip()?.id !== tripId) return;
          if (result) {
            this.draftPin.set({
              lat: coords.lat,
              lng: coords.lng,
              name: result.name,
              placeName: result.displayName || result.name,
              countryCode: result.countryCode,
              countryName: result.country,
              suggestedCategory: result.suggestedCategory,
              isResolving: false,
            });
          } else {
            this.draftPin.set({
              lat: coords.lat,
              lng: coords.lng,
              name: '',
              isResolving: false,
            });
          }
        },
        error: () => {
          if (seq !== this.reverseGeoSeq || this.trip()?.id !== tripId) return;
          this.draftPin.set({
            lat: coords.lat,
            lng: coords.lng,
            name: '',
            isResolving: false,
          });
        },
      });
  }

  protected onPlaceSelected(result: GeocodingResult): void {
    const target = this.pinTarget();
    if (target) {
      this.cancelReverseGeocode();
      this.pinTarget.set(null);
      this.restoreRailIfCollapsedForTargeting();
      this.capturedPinSeq += 1;
      this.capturedPin.set({
        target,
        place: {
          name: result.name,
          lat: result.lat,
          lng: result.lng,
        },
        suggestedCategory: result.suggestedCategory,
        seq: this.capturedPinSeq,
      });
      return;
    }

    this.cancelReverseGeocode();
    const zoom = result.kind === 'city' ? CITY_SEARCH_ZOOM : HOTEL_FOCUS_ZOOM;
    this.stopFocusSeq += 1;
    this.focusedStopCoordinate.set({
      lat: result.lat,
      lng: result.lng,
      zoom,
      seq: this.stopFocusSeq,
    });
    this.draftPin.set({
      lat: result.lat,
      lng: result.lng,
      name: result.name,
      placeName: result.displayName || result.name,
      countryCode: result.countryCode,
      countryName: result.country,
      suggestedCategory: result.suggestedCategory,
      isResolving: false,
    });
  }

  protected onRequestMapPin(target: PinTargetRequest): void {
    this.cancelReverseGeocode();
    this.draftPin.set(null);
    this.pinTarget.set(target);
    if (this.viewportWidth() < 1024) {
      this.collapsedRailForTargeting = !this.isDossierCollapsed();
      this.isDossierCollapsed.set(true);
      this.isTabsExpanded.set(false);
    }
  }

  protected cancelPinTargeting(): void {
    this.pinTarget.set(null);
    this.restoreRailIfCollapsedForTargeting();
  }

  protected dismissDraftPin(): void {
    if (this.pinTarget()) return;
    this.cancelReverseGeocode();
    this.draftPin.set(null);
  }

  protected onDraftPinAddStop(event: {
    name: string;
    lat: number;
    lng: number;
    countryCode?: string;
    countryName?: string;
    initialDays: number;
  }): void {
    const current = this.trip();
    if (!current) return;
    const created = this.tripService.addStop(
      current.id,
      {
        name: event.name,
        lat: event.lat,
        lng: event.lng,
        countryCode: event.countryCode,
        countryName: event.countryName,
      },
      {initialDays: event.initialDays},
    );
    this.dismissDraftPin();
    if (!created) return;
    this.railSection.set('journey');
    this.ensureStopExpanded(created.id);
    this.scrollToElement(`stop-chapter-${created.id}`);
  }

  protected onDraftPinAddIdea(event: {
    stopId: string;
    title: string;
    category: ActivityCategory;
    place: {name: string; lat: number; lng: number};
  }): void {
    const current = this.trip();
    if (!current) return;
    const created = this.tripService.addActivity(
      current.id,
      {kind: 'ideas', stopId: event.stopId},
      {
        title: event.title,
        category: event.category,
        place: event.place,
      },
    );
    this.dismissDraftPin();
    if (!created) return;
    this.railSection.set('journey');
    this.showActivityPinsOnMap.set(true);
    this.ensureStopExpanded(event.stopId);
    this.flashHighlightedActivity(created.id);
    this.scrollToElement(`stop-chapter-${event.stopId}`);
  }

  protected onDraftPinAddActivity(event: {
    dayId: string | null;
    title: string;
    category: ActivityCategory;
    time?: string;
    durationMinutes?: number;
    place: {name: string; lat: number; lng: number};
  }): void {
    const current = this.trip();
    if (!current) return;

    let targetDayId = event.dayId;
    if (!targetDayId) {
      const createdDay =
        current.stops.length > 0
          ? this.tripService.addDayToStop(current.id, current.stops[0].id)
          : this.tripService.addUnassignedDay(current.id);
      if (!createdDay) return;
      targetDayId = createdDay.id;
    }

    const created = this.tripService.addActivity(
      current.id,
      {kind: 'day', dayId: targetDayId},
      {
        title: event.title,
        category: event.category,
        time: event.time,
        durationMinutes: event.durationMinutes,
        place: event.place,
      },
    );
    this.dismissDraftPin();
    if (!created) return;
    this.railSection.set('journey');
    this.showActivityPinsOnMap.set(true);
    this.activeItineraryDayId.set(targetDayId);
    this.expandOwningStopForDay(targetDayId);
    this.flashHighlightedActivity(created.id);
    this.scrollToElement(`journey-day-${targetDayId}`);
  }

  protected onDraftPinSetStopHotel(event: {
    stopId: string;
    stay: {name: string; lat: number; lng: number};
  }): void {
    const current = this.trip();
    if (!current) return;
    this.tripService.updateStop(current.id, event.stopId, {stay: event.stay});
    this.dismissDraftPin();
    this.railSection.set('journey');
    this.ensureStopExpanded(event.stopId);
    this.scrollToElement(`stop-chapter-${event.stopId}`);
  }

  protected onStopAdded(stop: TripStop): void {
    this.ensureStopExpanded(stop.id);
    this.scrollToElement(`stop-chapter-${stop.id}`);
  }

  protected onStopMarkerSelect(stopId: string): void {
    this.railSection.set('journey');
    this.isDossierCollapsed.set(false);
    this.ensureStopExpanded(stopId);
    this.scrollToElement(`stop-chapter-${stopId}`);
  }

  protected onStopAddActivity(stopId: string): void {
    const current = this.trip();
    if (!current) return;
    const stop = current.stops.find(s => s.id === stopId);
    if (!stop) return;

    const dayId =
      stop.days[0]?.id ??
      this.tripService.addDayToStop(current.id, stopId)?.id;
    if (!dayId) return;

    this.railSection.set('journey');
    this.isDossierCollapsed.set(false);
    this.ensureStopExpanded(stopId);
    this.quickAddSeq += 1;
    this.openQuickAddRequest.set({dayId, seq: this.quickAddSeq});
    this.scrollToElement(`journey-day-${dayId}`);
  }

  protected onActivityMarkerSelect(event: ActivityMarkerSelectEvent): void {
    this.railSection.set('journey');
    this.isDossierCollapsed.set(false);
    this.flashHighlightedActivity(event.activityId);

    if (event.containerKind === 'day') {
      this.activeItineraryDayId.set(event.containerId);
      this.expandOwningStopForDay(event.containerId);
      this.scrollToElement(
        `journey-activity-${event.activityId}`,
        `journey-day-${event.containerId}`,
      );
      return;
    }

    this.ensureStopExpanded(event.containerId);
    this.scrollToElement(
      `journey-activity-${event.activityId}`,
      `stop-chapter-${event.containerId}`,
    );
  }

  protected onBucketItemPromote(event: BucketItemPromoteEvent): void {
    const current = this.trip();
    if (!current) return;

    if (event.action === 'add-stop') {
      const existingStopIds = new Set(current.stops.map(s => s.id));
      const updated = this.tripService.promoteBucketItemToTrip(
        event.listId,
        event.itemId,
        current.id,
      );
      const addedStop = updated?.stops.find(s => !existingStopIds.has(s.id));
      if (!addedStop) return;
      this.railSection.set('journey');
      this.ensureStopExpanded(addedStop.id);
      this.scrollToElement(`stop-chapter-${addedStop.id}`);
      return;
    }

    if (event.action === 'add-idea' && event.stopId) {
      const created = this.tripService.promoteBucketItemToStopIdea(
        event.listId,
        event.itemId,
        current.id,
        event.stopId,
      );
      if (!created) return;
      this.railSection.set('journey');
      this.showActivityPinsOnMap.set(true);
      this.ensureStopExpanded(event.stopId);
      this.flashHighlightedActivity(created.id);
      this.scrollToElement(`stop-chapter-${event.stopId}`);
    }
  }

  protected onOpenDocument(docId: string): void {
    const doc = this.trip()?.documents?.find(d => d.id === docId);
    if (doc?.mediaId) {
      this.previewDoc.set(doc);
      return;
    }
    this.openTab('documents');
  }

  protected onOpenExpense(): void {
    this.openTab('budget');
  }

  protected editStopDetails(stopId: string): void {
    this.editingStopId.set(stopId);
    this.showEditLocationModal.set(true);
  }

  protected closeLocationModal(): void {
    this.showEditLocationModal.set(false);
    this.editingStopId.set(null);
  }

  protected editLink(linkId: string): void {
    this.editingLinkId.set(linkId);
    this.showAddLinkModal.set(true);
  }

  protected closeLinkModal(): void {
    this.showAddLinkModal.set(false);
    this.editingLinkId.set(null);
  }

  protected editPhoto(photoId: string): void {
    this.editingPhotoId.set(photoId);
    this.showAddPhotoModal.set(true);
  }

  protected closePhotoModal(): void {
    this.showAddPhotoModal.set(false);
    this.editingPhotoId.set(null);
  }

  private captureMapCoordinatesForTarget(
    tripId: string,
    target: PinTargetRequest,
    coords: {lat: number; lng: number},
  ): void {
    this.cancelReverseGeocode();
    const seq = ++this.reverseGeoSeq;
    const emitCaptured = (
      name: string,
      suggestedCategory?: ActivityCategory,
    ): void => {
      this.capturedPinSeq += 1;
      this.capturedPin.set({
        target,
        place: {name, lat: coords.lat, lng: coords.lng},
        suggestedCategory,
        seq: this.capturedPinSeq,
      });
    };

    this.reverseGeoSub = this.geocodingService
      .reverseGeocode(coords.lat, coords.lng)
      .subscribe({
        next: result => {
          if (seq !== this.reverseGeoSeq || this.trip()?.id !== tripId) return;
          emitCaptured(
            result?.name || this.i18n.t('draftPin.pinnedSpot'),
            result?.suggestedCategory,
          );
        },
        error: () => {
          if (seq !== this.reverseGeoSeq || this.trip()?.id !== tripId) return;
          emitCaptured(this.i18n.t('draftPin.pinnedSpot'));
        },
      });
  }

  private ensureStopExpanded(stopId: string): void {
    this.collapsedStopIds.update(current => {
      if (!current.has(stopId)) return current;
      const next = new Set(current);
      next.delete(stopId);
      return next;
    });
  }

  private expandOwningStopForDay(dayId: string): void {
    const derived = this.schedule()?.dayById.get(dayId);
    if (derived?.stop) {
      this.ensureStopExpanded(derived.stop.id);
    }
  }

  private restoreRailIfCollapsedForTargeting(): void {
    if (this.viewportWidth() < 1024 && this.collapsedRailForTargeting) {
      this.isDossierCollapsed.set(false);
      this.collapsedRailForTargeting = false;
    }
  }

  private flashHighlightedActivity(activityId: string): void {
    this.clearHighlightTimer();
    this.highlightedActivityId.set(activityId);
    if (this.isBrowser) {
      this.highlightTimer = setTimeout(() => {
        if (this.highlightedActivityId() === activityId) {
          this.highlightedActivityId.set(null);
        }
        this.highlightTimer = null;
      }, HIGHLIGHT_ACTIVITY_MS);
    }
  }

  private cancelReverseGeocode(): void {
    this.reverseGeoSeq += 1;
    this.reverseGeoSub?.unsubscribe();
    this.reverseGeoSub = null;
  }

  private clearHighlightTimer(): void {
    if (this.highlightTimer !== null) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }
  }

  private scrollToElement(elementId: string, fallbackId?: string): void {
    if (!this.isBrowser) return;
    afterNextRender(
      () => {
        const el =
          document.getElementById(elementId) ??
          (fallbackId ? document.getElementById(fallbackId) : null);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({behavior: 'smooth', block: 'nearest'});
        }
      },
      {injector: this.injector},
    );
  }
}
