import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {Subscription} from 'rxjs';
import {
  ActivityCategory,
  BucketList,
  BucketListItem,
  Trip,
  TripSortOption,
} from '../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../core/services/geocoding.service';
import {I18nService} from '../../core/services/i18n.service';
import {TripService} from '../../core/services/trip.service';
import {
  type BucketItemPromoteEvent,
  type BucketItemRef,
  type DraftPin,
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {TripFormModalComponent} from '../../shared/components/trip-form-modal/trip-form-modal.component';
import {BucketListFormModalComponent} from './components/bucket-list-form-modal/bucket-list-form-modal.component';
import {BucketListModalComponent} from './components/bucket-list-modal/bucket-list-modal.component';
import {
  type BucketDraftPinPayload,
  type BucketDraftPinState,
  DashboardBucketDraftCardComponent,
} from './components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component';
import {
  type BucketItemSelection,
  type BucketStatusFilter,
  DashboardBucketListsComponent,
} from './components/dashboard-bucket-lists/dashboard-bucket-lists.component';
import {DashboardCalendarComponent} from './components/dashboard-calendar/dashboard-calendar.component';
import {DashboardJourneysListComponent} from './components/dashboard-journeys-list/dashboard-journeys-list.component';

type AtlasSection = 'journeys' | 'bucket' | 'calendar';

const DEFAULT_BUCKET_LIST_COLOR = '#d97706';
const VENUE_FOCUS_ZOOM = 14;
const DEFAULT_BUCKET_FOCUS_ZOOM = 13;
const HIGHLIGHT_BUCKET_ITEM_MS = 2200;
const MOBILE_DRAFT_PIN_BOTTOM_PADDING = 260;
const VENUE_CATEGORIES = new Set<ActivityCategory>([
  'sight',
  'food',
  'lodging',
  'transit',
  'activity',
  'note',
]);

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    MapComponent,
    TripFormModalComponent,
    BucketListFormModalComponent,
    BucketListModalComponent,
    DashboardJourneysListComponent,
    DashboardBucketListsComponent,
    DashboardBucketDraftCardComponent,
    DashboardCalendarComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
    '(document:keydown.escape)': 'onDocumentEscape($event)',
  },
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly activeSection = signal<AtlasSection>('journeys');
  readonly hoveredTripId = signal<string | null>(null);
  readonly showAddModal = signal(false);
  readonly showAddBucketListModal = signal(false);
  readonly showBucketListModal = signal(false);
  readonly selectedListId = signal<string | null>(null);
  readonly selectedList = signal<BucketList | undefined>(undefined);
  readonly editingBucketListItem = signal<BucketListItem | null>(null);
  readonly isSidebarCollapsed = signal(false);
  readonly mobileSheetHeight = signal<'half' | 'full'>('half');

  readonly bucketStatusFilter = signal<BucketStatusFilter>('all');
  readonly bucketCategoryFilter = signal<ActivityCategory | 'all'>('all');
  readonly hiddenBucketListIds = signal<ReadonlySet<string>>(new Set());
  readonly collapsedListIds = signal<ReadonlySet<string>>(new Set());
  readonly bucketPinTargetListId = signal<string | null>(null);
  readonly dashboardDraftPin = signal<BucketDraftPinState | null>(null);
  readonly highlightedBucketItemKey = signal<string | null>(null);
  readonly focusedBucketCoord = signal<FocusedCoordinate | null>(null);
  readonly lastUsedBucketListId = signal<string | null>(null);

  private readonly draftPinTargetListId = signal<string | null>(null);
  private sheetTouchStartY: number | null = null;
  private bucketFocusSeq = 0;
  private reverseGeoSeq = 0;
  private reverseGeoSub: Subscription | null = null;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private collapsedRailForTargeting = false;

  readonly isDesktop = signal(
    this.isBrowser ? window.innerWidth >= 768 : true,
  );
  private readonly viewportHeight = signal(
    this.isBrowser ? window.innerHeight : 800,
  );

  readonly isRailHidden = computed(
    () =>
      this.isSidebarCollapsed() ||
      (!this.isDesktop() && this.dashboardDraftPin() !== null),
  );

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    if (this.isDesktop()) {
      return this.isSidebarCollapsed()
        ? {topLeft: [56, 92], bottomRight: [56, 92]}
        : {topLeft: [436, 92], bottomRight: [56, 92]};
    }
    if (this.isRailHidden()) {
      return {
        topLeft: [40, 84],
        bottomRight: [
          40,
          this.dashboardDraftPin() ? MOBILE_DRAFT_PIN_BOTTOM_PADDING : 96,
        ],
      };
    }
    const bottomPad =
      this.mobileSheetHeight() === 'half'
        ? Math.round(this.viewportHeight() * 0.58)
        : 96;
    return {topLeft: [36, 76], bottomRight: [36, bottomPad]};
  });

  readonly filteredTrips = computed(() => {
    const query = this.tripService.searchQuery().toLowerCase().trim();
    const status = this.tripService.filterStatus();
    const sortBy = this.tripService.sortBy();
    let trips = this.tripService.trips();

    if (status !== 'all') {
      trips = trips.filter(t => t.status === status);
    }

    if (query) {
      trips = trips.filter(
        trip =>
          trip.name.toLowerCase().includes(query) ||
          trip.description.toLowerCase().includes(query) ||
          trip.stops.some(stop => stop.name.toLowerCase().includes(query)),
      );
    }

    return [...trips].sort((a, b) => this.compareTrips(a, b, sortBy));
  });

  readonly filteredBucketLists = computed<BucketList[]>(() => {
    const lists = this.tripService.bucketLists();
    const status = this.bucketStatusFilter();
    const category = this.bucketCategoryFilter();
    const query = this.tripService.searchQuery().toLowerCase().trim();

    if (status === 'all' && category === 'all' && !query) {
      return lists;
    }

    const filtered: BucketList[] = [];
    for (const list of lists) {
      const items = list.items.filter(item =>
        this.itemMatchesBucketFilters(item, list.name, status, category, query),
      );
      if (items.length > 0) {
        filtered.push({...list, items});
      }
    }
    return filtered;
  });

  readonly visibleBucketLists = computed<BucketList[]>(() => {
    if (!this.tripService.showBucketListOnMap()) {
      return [];
    }
    const hidden = this.hiddenBucketListIds();
    const source =
      this.activeSection() === 'bucket'
        ? this.filteredBucketLists()
        : this.tripService.bucketLists();
    return source.filter(list => !hidden.has(list.id) && list.items.length > 0);
  });

  readonly mapDraftPin = computed<DraftPin | null>(() => {
    const pin = this.dashboardDraftPin();
    if (!pin) return null;
    return {
      lat: pin.lat,
      lng: pin.lng,
      label: pin.name || this.i18n.t('draftPin.pinnedSpot'),
    };
  });

  readonly draftCardDefaultListId = computed<string | null>(() => {
    const lists = this.tripService.bucketLists();
    if (lists.length === 0) return null;
    const isValid = (id: string | null): id is string =>
      Boolean(id) && lists.some(list => list.id === id);

    const activeTarget = this.bucketPinTargetListId();
    if (isValid(activeTarget)) return activeTarget;

    const capturedTarget = this.draftPinTargetListId();
    if (isValid(capturedTarget)) return capturedTarget;

    const lastUsed = this.lastUsedBucketListId();
    if (isValid(lastUsed)) return lastUsed;

    return lists[0].id;
  });

  readonly mapHintText = computed<string | null>(() => {
    const targetId = this.bucketPinTargetListId();
    if (targetId !== null) {
      const targetName =
        (targetId
          ? this.tripService.bucketLists().find(list => list.id === targetId)
              ?.name
          : undefined) ?? this.i18n.t('bucket.defaultListName');
      return this.i18n.t('bucket.targetingHint', {list: targetName});
    }
    if (this.activeSection() === 'bucket') {
      return this.i18n.t('map.bucketClickToSave');
    }
    return null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelReverseGeocode();
      this.clearHighlightTimer();
    });
  }

  protected onTripCreated(trip: Trip): void {
    void this.router.navigate(['/trip', trip.id]);
  }

  protected duplicateTrip(tripId: string): void {
    this.tripService.duplicateTrip(tripId);
  }

  protected promoteToNewTrip(listId: string, itemId: string): void {
    const created = this.tripService.promoteBucketItemToTrip(listId, itemId);
    if (created) {
      void this.router.navigate(['/trip', created.id]);
    }
  }

  protected promoteToExistingTrip(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.tripService.promoteBucketItemToTrip(listId, itemId, tripId);
  }

  protected promoteToStopIdea(
    listId: string,
    itemId: string,
    tripId: string,
    stopId: string,
  ): void {
    this.tripService.promoteBucketItemToStopIdea(
      listId,
      itemId,
      tripId,
      stopId,
    );
  }

  protected onCreateTripFromSelection(event: {
    selections: BucketItemSelection[];
    name?: string;
  }): void {
    const created = this.tripService.createTripFromBucketItems(
      event.selections,
      event.name ? {name: event.name} : undefined,
    );
    if (created) {
      void this.router.navigate(['/trip', created.id]);
    }
  }

  protected toggleBucketListVisibility(listId: string): void {
    this.hiddenBucketListIds.update(current => {
      const next = new Set(current);
      if (next.has(listId)) {
        next.delete(listId);
      } else {
        next.add(listId);
      }
      return next;
    });
  }

  protected toggleBucketListCollapse(listId: string): void {
    this.collapsedListIds.update(current => {
      const next = new Set(current);
      if (next.has(listId)) {
        next.delete(listId);
      } else {
        next.add(listId);
      }
      return next;
    });
  }

  protected onRequestMapPin(listId: string): void {
    if (this.bucketPinTargetListId() === listId) {
      this.cancelPinTargeting();
      return;
    }
    this.cancelReverseGeocode();
    this.dashboardDraftPin.set(null);
    this.draftPinTargetListId.set(null);
    this.bucketPinTargetListId.set(listId);
    if (!this.isDesktop()) {
      this.collapsedRailForTargeting = !this.isSidebarCollapsed();
      this.isSidebarCollapsed.set(true);
    }
  }

  protected cancelPinTargeting(): void {
    this.bucketPinTargetListId.set(null);
    this.restoreRailIfCollapsedForTargeting();
  }

  protected onMapClick(coords: {lat: number; lng: number}): void {
    const targetListId = this.bucketPinTargetListId();
    if (this.activeSection() !== 'bucket' && targetListId === null) {
      return;
    }

    if (targetListId !== null) {
      this.bucketPinTargetListId.set(null);
      this.draftPinTargetListId.set(targetListId || null);
    } else {
      this.draftPinTargetListId.set(null);
    }

    this.cancelReverseGeocode();
    const seq = ++this.reverseGeoSeq;
    this.dashboardDraftPin.set({
      lat: coords.lat,
      lng: coords.lng,
      name: '',
      isResolving: true,
    });

    this.reverseGeoSub = this.geocodingService
      .reverseGeocode(coords.lat, coords.lng)
      .subscribe({
        next: result => {
          if (seq !== this.reverseGeoSeq) return;
          if (result) {
            this.dashboardDraftPin.set({
              lat: coords.lat,
              lng: coords.lng,
              name: result.name,
              countryCode: result.countryCode,
              countryName: result.country,
              suggestedCategory: result.suggestedCategory,
              isResolving: false,
            });
          } else {
            this.dashboardDraftPin.set({
              lat: coords.lat,
              lng: coords.lng,
              name: '',
              isResolving: false,
            });
          }
        },
        error: () => {
          if (seq !== this.reverseGeoSeq) return;
          this.dashboardDraftPin.set({
            lat: coords.lat,
            lng: coords.lng,
            name: '',
            isResolving: false,
          });
        },
      });
  }

  protected dismissDraftPin(): void {
    if (this.hasOpenModal()) return;
    this.cancelReverseGeocode();
    this.dashboardDraftPin.set(null);
    this.draftPinTargetListId.set(null);
    this.restoreRailIfCollapsedForTargeting();
  }

  protected onDraftPinSaveToList(payload: BucketDraftPinPayload): void {
    const targetListId = this.resolveOrCreateBucketListId(payload.listId);
    this.cancelReverseGeocode();
    this.dashboardDraftPin.set(null);
    this.draftPinTargetListId.set(null);
    if (!targetListId) {
      this.restoreRailIfCollapsedForTargeting();
      return;
    }

    const created = this.tripService.addBucketListItem(targetListId, {
      name: payload.name,
      lat: payload.lat,
      lng: payload.lng,
      countryCode: payload.countryCode,
      countryName: payload.countryName,
      category: payload.category,
      priority: payload.priority,
      notes: payload.notes,
    });
    if (!created) {
      this.restoreRailIfCollapsedForTargeting();
      return;
    }

    this.lastUsedBucketListId.set(targetListId);
    this.showSavedToast(targetListId, created.name);
    this.focusBucketItem(targetListId, created, {
      revealInList: true,
      clearBlockingFilters: true,
      focusMap: true,
    });
  }

  protected onDraftPinCreateTrip(payload: BucketDraftPinPayload): void {
    const targetListId = this.resolveOrCreateBucketListId(payload.listId);
    this.cancelReverseGeocode();
    this.dashboardDraftPin.set(null);
    this.draftPinTargetListId.set(null);
    this.restoreRailIfCollapsedForTargeting();
    if (!targetListId) return;

    const createdItem = this.tripService.addBucketListItem(targetListId, {
      name: payload.name,
      lat: payload.lat,
      lng: payload.lng,
      countryCode: payload.countryCode,
      countryName: payload.countryName,
      category: payload.category,
      priority: payload.priority,
      notes: payload.notes,
    });
    if (!createdItem) return;

    this.lastUsedBucketListId.set(targetListId);
    const createdTrip = this.tripService.promoteBucketItemToTrip(
      targetListId,
      createdItem.id,
    );
    if (createdTrip) {
      void this.router.navigate(['/trip', createdTrip.id]);
    }
  }

  protected onQuickAddPlace(event: {
    listId: string | null;
    result: GeocodingResult;
  }): void {
    const targetListId = this.resolveOrCreateBucketListId(event.listId);
    if (!targetListId) return;

    const created = this.tripService.addBucketListItem(targetListId, {
      name: event.result.name,
      lat: event.result.lat,
      lng: event.result.lng,
      countryCode: event.result.countryCode,
      countryName: event.result.country,
      category: event.result.suggestedCategory,
    });
    if (!created) return;

    this.lastUsedBucketListId.set(targetListId);
    this.showSavedToast(targetListId, created.name);
    this.focusBucketItem(targetListId, created, {
      revealInList: true,
      clearBlockingFilters: true,
      focusMap: true,
    });
  }

  protected onFocusBucketItem(event: {
    listId: string;
    item: BucketListItem;
  }): void {
    this.focusBucketItem(event.listId, event.item, {
      revealInList: false,
      focusMap: true,
    });
  }

  protected onBucketItemSelect(ref: BucketItemRef): void {
    const list = this.tripService.bucketLists().find(l => l.id === ref.listId);
    const item = list?.items.find(i => i.id === ref.itemId);
    if (!list || !item) return;

    this.focusBucketItem(ref.listId, item, {
      revealInList: true,
      clearBlockingFilters: true,
      focusMap: true,
    });
  }

  protected onBucketItemPromote(event: BucketItemPromoteEvent): void {
    if (event.action === 'new-trip') {
      this.promoteToNewTrip(event.listId, event.itemId);
    }
  }

  protected onDocumentEscape(event: Event): void {
    if (event.defaultPrevented || this.hasOpenModal()) {
      return;
    }
    if (this.bucketPinTargetListId() !== null) {
      event.preventDefault();
      this.cancelPinTargeting();
      return;
    }
    if (this.dashboardDraftPin() !== null) {
      event.preventDefault();
      this.dismissDraftPin();
    }
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.isDesktop.set(window.innerWidth >= 768);
      this.viewportHeight.set(window.innerHeight);
    }
  }

  protected toggleMobileSheetHeight(): void {
    this.mobileSheetHeight.update(h => (h === 'half' ? 'full' : 'half'));
  }

  protected onSheetTouchStart(event: TouchEvent): void {
    this.sheetTouchStartY = event.touches[0]?.clientY ?? null;
  }

  protected onSheetTouchEnd(event: TouchEvent): void {
    if (this.sheetTouchStartY === null) return;
    const endY = event.changedTouches[0]?.clientY ?? this.sheetTouchStartY;
    const deltaY = endY - this.sheetTouchStartY;
    this.sheetTouchStartY = null;

    if (Math.abs(deltaY) < 40) return;
    if (deltaY > 0) {
      if (this.mobileSheetHeight() === 'full') {
        this.mobileSheetHeight.set('half');
      } else {
        this.isSidebarCollapsed.set(true);
      }
    } else if (this.mobileSheetHeight() === 'half') {
      this.mobileSheetHeight.set('full');
    }
  }

  protected openBucketListModal(list?: BucketList): void {
    this.selectedList.set(list);
    this.showBucketListModal.set(true);
  }

  protected closeBucketListModal(): void {
    this.showBucketListModal.set(false);
    this.selectedList.set(undefined);
  }

  protected openBucketListItemModal(
    listId: string,
    item?: BucketListItem,
  ): void {
    this.selectedListId.set(listId);
    this.editingBucketListItem.set(item ?? null);
    this.showAddBucketListModal.set(true);
  }

  protected closeBucketListItemModal(): void {
    this.showAddBucketListModal.set(false);
    this.selectedListId.set(null);
    this.editingBucketListItem.set(null);
  }

  protected toggleVisited(listId: string, itemId: string): void {
    this.tripService.toggleBucketListItemVisited(listId, itemId);
  }

  private itemMatchesBucketFilters(
    item: BucketListItem,
    listName: string,
    status: BucketStatusFilter,
    category: ActivityCategory | 'all',
    query: string,
  ): boolean {
    if (status === 'visited' && !item.visited) return false;
    if (status === 'unvisited' && item.visited) return false;
    if (category !== 'all' && item.category !== category) return false;
    return this.itemMatchesSearchQuery(item, listName, query);
  }

  private itemMatchesSearchQuery(
    item: BucketListItem,
    listName: string,
    query: string,
  ): boolean {
    if (!query) return true;
    return (
      listName.toLowerCase().includes(query) ||
      item.name.toLowerCase().includes(query) ||
      (item.notes?.toLowerCase().includes(query) ?? false) ||
      (item.countryName?.toLowerCase().includes(query) ?? false) ||
      (item.bestSeason?.toLowerCase().includes(query) ?? false)
    );
  }

  private resolveOrCreateBucketListId(listId: string | null): string | null {
    const lists = this.tripService.bucketLists();
    if (listId && lists.some(list => list.id === listId)) {
      return listId;
    }
    if (lists.length > 0) {
      return lists[0].id;
    }
    const created = this.tripService.addBucketList(
      this.i18n.t('bucket.defaultListName'),
      DEFAULT_BUCKET_LIST_COLOR,
    );
    return created?.id ?? null;
  }

  private showSavedToast(listId: string, itemName: string): void {
    const listName =
      this.tripService.bucketLists().find(list => list.id === listId)?.name ??
      this.i18n.t('bucket.defaultListName');
    this.tripService.showToast(
      this.i18n.t('toast.savedToBucketList', {item: itemName, list: listName}),
    );
  }

  private focusBucketItem(
    listId: string,
    item: BucketListItem,
    options: {
      revealInList?: boolean;
      clearBlockingFilters?: boolean;
      focusMap?: boolean;
    } = {},
  ): void {
    const {
      revealInList = true,
      clearBlockingFilters = false,
      focusMap = true,
    } = options;

    if (focusMap) {
      const zoom =
        item.category && VENUE_CATEGORIES.has(item.category)
          ? VENUE_FOCUS_ZOOM
          : DEFAULT_BUCKET_FOCUS_ZOOM;
      this.bucketFocusSeq += 1;
      this.focusedBucketCoord.set({
        lat: item.lat,
        lng: item.lng,
        zoom,
        seq: this.bucketFocusSeq,
      });
    }

    if (revealInList) {
      this.activeSection.set('bucket');
      this.isSidebarCollapsed.set(false);
      this.collapsedRailForTargeting = false;
      this.ensureListExpanded(listId);
      if (clearBlockingFilters) {
        this.clearBlockingFiltersForItem(listId, item);
      }
    }

    this.flashHighlightedBucketItem(`${listId}:${item.id}`);

    if (revealInList) {
      this.scrollToElement(`bucket-item-${item.id}`);
    }
  }

  private ensureListExpanded(listId: string): void {
    this.collapsedListIds.update(current => {
      if (!current.has(listId)) return current;
      const next = new Set(current);
      next.delete(listId);
      return next;
    });
  }

  private clearBlockingFiltersForItem(
    listId: string,
    item: BucketListItem,
  ): void {
    const status = this.bucketStatusFilter();
    if (
      (status === 'visited' && !item.visited) ||
      (status === 'unvisited' && item.visited)
    ) {
      this.bucketStatusFilter.set('all');
    }
    const category = this.bucketCategoryFilter();
    if (category !== 'all' && item.category !== category) {
      this.bucketCategoryFilter.set('all');
    }
    const query = this.tripService.searchQuery().toLowerCase().trim();
    if (query) {
      const listName =
        this.tripService.bucketLists().find(list => list.id === listId)?.name ??
        '';
      if (!this.itemMatchesSearchQuery(item, listName, query)) {
        this.tripService.searchQuery.set('');
      }
    }
  }

  protected hasOpenModal(): boolean {
    return (
      this.showAddModal() ||
      this.showAddBucketListModal() ||
      this.showBucketListModal()
    );
  }

  private restoreRailIfCollapsedForTargeting(): void {
    if (!this.isDesktop() && this.collapsedRailForTargeting) {
      this.isSidebarCollapsed.set(false);
      this.collapsedRailForTargeting = false;
    }
  }

  private flashHighlightedBucketItem(key: string): void {
    this.clearHighlightTimer();
    this.highlightedBucketItemKey.set(key);
    if (this.isBrowser) {
      this.highlightTimer = setTimeout(() => {
        if (this.highlightedBucketItemKey() === key) {
          this.highlightedBucketItemKey.set(null);
        }
        this.highlightTimer = null;
      }, HIGHLIGHT_BUCKET_ITEM_MS);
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

  private compareTrips(a: Trip, b: Trip, sortBy: TripSortOption): number {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'updated': {
        const aTime = a.updatedAt ?? a.createdAt ?? '';
        const bTime = b.updatedAt ?? b.createdAt ?? '';
        return bTime.localeCompare(aTime);
      }
      case 'newest': {
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
      case 'soonest':
      default: {
        if (a.status !== b.status) {
          return a.status === 'planned' ? -1 : 1;
        }
        if (a.status === 'planned') {
          if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
          if (!a.startDate) return 1;
          if (!b.startDate) return -1;
          return a.startDate.localeCompare(b.startDate);
        }
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
    }
  }
}
