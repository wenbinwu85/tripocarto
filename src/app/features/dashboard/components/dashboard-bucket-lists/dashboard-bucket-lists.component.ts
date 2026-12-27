import {isPlatformBrowser} from '@angular/common';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {MatIconModule} from '@angular/material/icon';
import {RouterLink} from '@angular/router';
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
import {TranslationKey} from '../../../../core/i18n/en';
import {
  ActivityCategory,
  BucketList,
  BucketListItem,
  Trip,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {
  sanitizeHexColor,
  sanitizeHttpUrl,
} from '../../../../core/utils/sanitize.utils';
import {findNearestStop} from '../../../../core/utils/trip-schedule.utils';

export type BucketStatusFilter = 'all' | 'unvisited' | 'visited';

export interface BucketItemSelection {
  listId: string;
  itemId: string;
}

interface StatusOption {
  readonly id: BucketStatusFilter;
  readonly labelKey: TranslationKey;
}

interface CategoryOption {
  readonly id: ActivityCategory;
  readonly icon: string;
  readonly labelKey: TranslationKey;
  readonly badgeClass: string;
}

const STATUS_OPTIONS: readonly StatusOption[] = [
  {id: 'all', labelKey: 'bucket.filterAll'},
  {id: 'unvisited', labelKey: 'bucket.filterUnvisited'},
  {id: 'visited', labelKey: 'bucket.filterVisited'},
];

const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    id: 'sight',
    icon: 'photo_camera',
    labelKey: 'activityCat.sight',
    badgeClass:
      'bg-[#d95d39]/12 text-[#b84323] dark:bg-[#e06a46]/20 dark:text-[#f28564]',
  },
  {
    id: 'food',
    icon: 'restaurant',
    labelKey: 'activityCat.food',
    badgeClass:
      'bg-amber-500/12 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
  },
  {
    id: 'lodging',
    icon: 'hotel',
    labelKey: 'activityCat.lodging',
    badgeClass:
      'bg-indigo-500/12 text-indigo-800 dark:bg-indigo-400/18 dark:text-indigo-300',
  },
  {
    id: 'transit',
    icon: 'directions_transit',
    labelKey: 'activityCat.transit',
    badgeClass:
      'bg-sky-500/12 text-sky-800 dark:bg-sky-400/18 dark:text-sky-300',
  },
  {
    id: 'activity',
    icon: 'local_activity',
    labelKey: 'activityCat.activity',
    badgeClass:
      'bg-teal-500/12 text-teal-800 dark:bg-teal-400/18 dark:text-teal-300',
  },
  {
    id: 'note',
    icon: 'sticky_note_2',
    labelKey: 'activityCat.note',
    badgeClass:
      'bg-slate-500/12 text-slate-700 dark:bg-slate-400/18 dark:text-slate-300',
  },
];

const CATEGORY_META_MAP = new Map<ActivityCategory, CategoryOption>(
  CATEGORY_OPTIONS.map(option => [option.id, option]),
);

const DEFAULT_LIST_COLOR = '#d97706';
const NEAREST_STOP_RADIUS_KM = 80;
let nextQuickAddDropdownId = 0;

@Component({
  selector: 'app-dashboard-bucket-lists',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DragDropModule, RouterLink],
  host: {
    '(document:click)': 'onDocumentClick($event)',
  },
  templateUrl: './dashboard-bucket-lists.component.html',
})
export class DashboardBucketListsComponent {
  readonly bucketLists = input.required<BucketList[]>();
  readonly allBucketLists = input<BucketList[]>([]);
  readonly plannedTrips = input.required<Trip[]>();
  readonly allTrips = input<Trip[]>([]);
  readonly statusFilter = input<BucketStatusFilter>('all');
  readonly categoryFilter = input<ActivityCategory | 'all'>('all');
  readonly searchQuery = input<string>('');
  readonly hiddenListIds = input<ReadonlySet<string>>(new Set());
  readonly collapsedListIds = input<ReadonlySet<string>>(new Set());
  readonly highlightedItemKey = input<string | null>(null);
  readonly pinTargetListId = input<string | null>(null);

  readonly statusFilterChange = output<BucketStatusFilter>();
  readonly categoryFilterChange = output<ActivityCategory | 'all'>();
  readonly toggleListVisibility = output<string>();
  readonly toggleListCollapse = output<string>();
  readonly requestMapPin = output<string>();
  readonly focusItem = output<{listId: string; item: BucketListItem}>();
  readonly createList = output<void>();
  readonly editList = output<BucketList>();
  readonly addItem = output<string>();
  readonly editItem = output<{listId: string; item: BucketListItem}>();
  readonly removeItem = output<{listId: string; itemId: string}>();
  readonly toggleVisited = output<{listId: string; itemId: string}>();
  readonly moveItem = output<{
    fromListId: string;
    toListId: string;
    previousIndex: number;
    currentIndex: number;
  }>();
  readonly promoteToNewTrip = output<{listId: string; itemId: string}>();
  readonly promoteToStop = output<{
    listId: string;
    itemId: string;
    tripId: string;
  }>();
  readonly promoteToStopIdea = output<{
    listId: string;
    itemId: string;
    tripId: string;
    stopId: string;
  }>();
  readonly createTripFromSelection = output<{
    selections: BucketItemSelection[];
    name?: string;
  }>();
  readonly quickAddPlace = output<{
    listId: string | null;
    result: GeocodingResult;
  }>();

  readonly i18n = inject(I18nService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly searchContainer =
    viewChild<ElementRef<HTMLElement>>('searchContainer');
  private readonly quickAddInput =
    viewChild<ElementRef<HTMLInputElement>>('quickAddInput');

  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly dropdownId = `bucket-quick-add-listbox-${nextQuickAddDropdownId++}`;

  protected readonly quickAddQuery = signal('');
  protected readonly searchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);
  protected readonly hasSearched = signal(false);
  protected readonly isDropdownOpen = signal(false);
  protected readonly selectedTargetListId = signal<string | null>(null);

  protected readonly promotingItemKey = signal<string | null>(null);
  protected readonly selectedIdeaStopByKey = signal<Record<string, string>>({});

  protected readonly isMultiSelectMode = signal(false);
  protected readonly selectedKeys = signal<ReadonlySet<string>>(new Set());
  protected readonly multiSelectTripName = signal('');

  protected readonly effectiveAllLists = computed<BucketList[]>(() =>
    this.allBucketLists().length > 0
      ? this.allBucketLists()
      : this.bucketLists(),
  );

  private readonly unfilteredListById = computed(
    () => new Map(this.effectiveAllLists().map(list => [list.id, list])),
  );

  private readonly allTripById = computed(
    () => new Map(this.allTrips().map(trip => [trip.id, trip])),
  );

  protected readonly totalItemCount = computed(() =>
    this.effectiveAllLists().reduce((sum, list) => sum + list.items.length, 0),
  );

  protected readonly hasActiveFilters = computed(
    () =>
      this.statusFilter() !== 'all' ||
      this.categoryFilter() !== 'all' ||
      this.searchQuery().trim().length > 0,
  );

  protected readonly canDrag = computed(
    () => !this.hasActiveFilters() && !this.isMultiSelectMode(),
  );

  protected readonly resolvedTargetListId = computed<string | null>(() => {
    const lists = this.effectiveAllLists();
    if (lists.length === 0) return null;
    const manual = this.selectedTargetListId();
    if (manual && lists.some(l => l.id === manual)) return manual;
    const pinTarget = this.pinTargetListId();
    if (pinTarget && lists.some(l => l.id === pinTarget)) return pinTarget;
    return lists[0].id;
  });

  protected readonly pinTargetingListName = computed<string | null>(() => {
    const targetId = this.pinTargetListId();
    if (!targetId) return null;
    return this.unfilteredListById().get(targetId)?.name ?? null;
  });

  protected readonly showDropdown = computed(
    () =>
      this.isDropdownOpen() &&
      (this.searchResults().length > 0 ||
        (this.hasSearched() &&
          !this.isSearching() &&
          this.quickAddQuery().trim().length >= 2)),
  );

  protected readonly selectedSelections = computed<BucketItemSelection[]>(() => {
    const keys = this.selectedKeys();
    if (keys.size === 0) return [];
    const results: BucketItemSelection[] = [];
    for (const key of keys) {
      const separatorIndex = key.indexOf(':');
      if (separatorIndex <= 0) continue;
      const listId = key.slice(0, separatorIndex);
      const itemId = key.slice(separatorIndex + 1);
      const list = this.unfilteredListById().get(listId);
      if (list?.items.some(item => item.id === itemId)) {
        results.push({listId, itemId});
      }
    }
    return results;
  });

  protected readonly suggestedTripName = computed<string>(() => {
    const selections = this.selectedSelections();
    if (selections.length === 0) return '';
    const resolveName = (sel: BucketItemSelection): string | undefined =>
      this.unfilteredListById()
        .get(sel.listId)
        ?.items.find(item => item.id === sel.itemId)?.name;
    const shortName = (raw: string) => raw.split(/[,，]/)[0].trim() || raw;
    const firstRaw = resolveName(selections[0]);
    if (!firstRaw) return '';
    const first = shortName(firstRaw);
    if (selections.length === 1) return first;
    if (selections.length === 2) {
      const secondRaw = resolveName(selections[1]) ?? '';
      return this.i18n.t('bucket.defaultTripPair', {
        first,
        second: shortName(secondRaw),
      });
    }
    return this.i18n.t('bucket.defaultTripMulti', {
      first,
      count: selections.length - 1,
    });
  });

  private readonly search$ = new Subject<string>();
  private readonly cancelSearch$ = new Subject<void>();
  private hasPendingDebounce = false;

  constructor() {
    merge(
      this.search$.pipe(map(raw => raw.trim())),
      this.cancelSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        tap(() => {
          this.hasPendingDebounce = false;
        }),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearching.set(valid);
          if (q !== null && !valid) {
            this.hasSearched.set(false);
            this.isDropdownOpen.set(false);
          }
        }),
        switchMap(q =>
          q !== null && q.length >= 2
            ? this.geocodingService
                .searchAll(q)
                .pipe(catchError(() => of([])))
            : NEVER,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        const valid = this.quickAddQuery().trim().length >= 2;
        this.searchResults.set(valid ? results : []);
        this.isSearching.set(false);
        this.hasSearched.set(valid);
        this.isDropdownOpen.set(valid);
      });
  }

  protected itemKey(listId: string, itemId: string): string {
    return `${listId}:${itemId}`;
  }

  protected isListHidden(listId: string): boolean {
    return this.hiddenListIds().has(listId);
  }

  protected isListCollapsed(listId: string): boolean {
    return this.collapsedListIds().has(listId);
  }

  protected getSafeColor(color: string, fallback = DEFAULT_LIST_COLOR): string {
    return sanitizeHexColor(color, fallback);
  }

  protected getSafeUrl(item: BucketListItem): string | undefined {
    return sanitizeHttpUrl(item.url);
  }

  protected getCategoryMeta(
    category?: ActivityCategory,
  ): CategoryOption | undefined {
    return category ? CATEGORY_META_MAP.get(category) : undefined;
  }

  protected getLinkedTrip(item: BucketListItem): Trip | undefined {
    return item.linkedTripId
      ? this.allTripById().get(item.linkedTripId)
      : undefined;
  }

  protected getListCountLabel(list: BucketList): string {
    const unfiltered = this.unfilteredListById().get(list.id);
    if (
      this.hasActiveFilters() &&
      unfiltered &&
      unfiltered.items.length !== list.items.length
    ) {
      return `${list.items.length}/${unfiltered.items.length}`;
    }
    return String(unfiltered ? unfiltered.items.length : list.items.length);
  }

  protected getVisitedPercent(list: BucketList): number {
    const source = this.unfilteredListById().get(list.id) ?? list;
    if (source.items.length === 0) return 0;
    const visited = source.items.filter(item => item.visited).length;
    return Math.round((visited / source.items.length) * 100);
  }

  protected getVisitedRatioLabel(list: BucketList): string {
    const source = this.unfilteredListById().get(list.id) ?? list;
    const visited = source.items.filter(item => item.visited).length;
    return this.i18n.t('dashboard.visitedRatio', {
      visited,
      total: source.items.length,
    });
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.quickAddQuery.set(value);
    if (value.trim().length < 2) {
      this.searchResults.set([]);
      this.hasSearched.set(false);
      this.cancelPendingSearch();
      return;
    }
    this.hasPendingDebounce = true;
    this.search$.next(value);
  }

  protected onSearchFocus(): void {
    if (
      this.quickAddQuery().trim().length >= 2 &&
      (this.searchResults().length > 0 || this.hasSearched())
    ) {
      this.isDropdownOpen.set(true);
    }
  }

  protected onSearchEscape(event: Event): void {
    if (event instanceof KeyboardEvent && event.isComposing) {
      return;
    }
    if (this.showDropdown() || this.isSearching() || this.hasPendingDebounce) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelPendingSearch();
    }
  }

  protected onSearchFocusOut(event: FocusEvent): void {
    const container = this.searchContainer()?.nativeElement;
    const related = event.relatedTarget;
    if (
      container &&
      related instanceof Node &&
      !container.contains(related)
    ) {
      this.cancelPendingSearch();
    }
  }

  protected onDocumentClick(event: Event): void {
    if (
      !this.showDropdown() &&
      !this.isSearching() &&
      !this.hasPendingDebounce
    ) {
      return;
    }
    const container = this.searchContainer()?.nativeElement;
    const target = event.target;
    if (container && target instanceof Node && !container.contains(target)) {
      this.cancelPendingSearch();
    }
  }

  protected clearSearch(): void {
    this.quickAddQuery.set('');
    this.searchResults.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
    if (this.isBrowser) {
      afterNextRender(
        () => {
          this.quickAddInput()?.nativeElement.focus();
        },
        {injector: this.injector},
      );
    }
  }

  protected selectQuickAddResult(result: GeocodingResult): void {
    this.quickAddPlace.emit({
      listId: this.resolvedTargetListId(),
      result,
    });
    this.quickAddQuery.set('');
    this.searchResults.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
  }

  protected onTargetListChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedTargetListId.set(value || null);
  }

  protected onRequestMapPin(): void {
    this.requestMapPin.emit(this.resolvedTargetListId() ?? '');
  }

  protected onCategoryFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.categoryFilterChange.emit(value as ActivityCategory | 'all');
  }

  protected onEditList(list: BucketList): void {
    this.editList.emit(this.unfilteredListById().get(list.id) ?? list);
  }

  protected formatSubtitle(result: GeocodingResult): string {
    const parts = [result.admin1, result.country].filter(
      (part): part is string => Boolean(part && part.trim()),
    );
    if (parts.length > 0) {
      return parts.join(', ');
    }
    const prefix = `${result.name}, `;
    if (result.displayName.startsWith(prefix)) {
      return result.displayName.slice(prefix.length);
    }
    return result.displayName !== result.name ? result.displayName : '';
  }

  protected togglePromotePanel(listId: string, itemId: string): void {
    const key = this.itemKey(listId, itemId);
    this.promotingItemKey.update(current => (current === key ? null : key));
  }

  protected getSelectedIdeaStopId(
    listId: string,
    item: BucketListItem,
    trip: Trip,
  ): string {
    if (trip.stops.length === 0) return '';
    const mapKey = `${listId}:${item.id}:${trip.id}`;
    const stored = this.selectedIdeaStopByKey()[mapKey];
    if (stored && trip.stops.some(stop => stop.id === stored)) {
      return stored;
    }
    return (
      findNearestStop(item, trip.stops, NEAREST_STOP_RADIUS_KM)?.id ??
      trip.stops[0].id
    );
  }

  protected onIdeaStopChange(
    listId: string,
    itemId: string,
    tripId: string,
    event: Event,
  ): void {
    const stopId = (event.target as HTMLSelectElement).value;
    const mapKey = `${listId}:${itemId}:${tripId}`;
    this.selectedIdeaStopByKey.update(current => ({
      ...current,
      [mapKey]: stopId,
    }));
  }

  protected onPromoteNew(listId: string, itemId: string): void {
    this.promotingItemKey.set(null);
    this.promoteToNewTrip.emit({listId, itemId});
  }

  protected onPromoteToStop(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.promotingItemKey.set(null);
    this.promoteToStop.emit({listId, itemId, tripId});
  }

  protected onPromoteToIdea(
    listId: string,
    item: BucketListItem,
    trip: Trip,
  ): void {
    const stopId = this.getSelectedIdeaStopId(listId, item, trip);
    if (!stopId) return;
    this.promotingItemKey.set(null);
    this.promoteToStopIdea.emit({
      listId,
      itemId: item.id,
      tripId: trip.id,
      stopId,
    });
  }

  protected toggleMultiSelectMode(): void {
    const next = !this.isMultiSelectMode();
    this.isMultiSelectMode.set(next);
    if (next) {
      this.promotingItemKey.set(null);
    } else {
      this.clearSelections();
    }
  }

  protected isSelected(listId: string, itemId: string): boolean {
    return this.selectedKeys().has(this.itemKey(listId, itemId));
  }

  protected toggleSelection(listId: string, itemId: string): void {
    const key = this.itemKey(listId, itemId);
    this.selectedKeys.update(current => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  protected clearSelections(): void {
    this.selectedKeys.set(new Set());
    this.multiSelectTripName.set('');
  }

  protected onMultiSelectNameInput(event: Event): void {
    this.multiSelectTripName.set((event.target as HTMLInputElement).value);
  }

  protected submitMultiSelectTrip(): void {
    const selections = this.selectedSelections();
    if (selections.length === 0) return;
    const trimmed = this.multiSelectTripName().trim();
    this.createTripFromSelection.emit({
      selections,
      name: trimmed || undefined,
    });
    this.isMultiSelectMode.set(false);
    this.clearSelections();
  }

  protected onDrop(event: CdkDragDrop<string>): void {
    if (!this.canDrag()) return;
    const fromListId = event.previousContainer.data;
    const toListId = event.container.data;
    if (fromListId === toListId && event.previousIndex === event.currentIndex) {
      return;
    }
    this.moveItem.emit({
      fromListId,
      toListId,
      previousIndex: event.previousIndex,
      currentIndex: event.currentIndex,
    });
  }

  private cancelPendingSearch(): void {
    this.hasPendingDebounce = false;
    this.isSearching.set(false);
    this.isDropdownOpen.set(false);
    this.cancelSearch$.next();
  }
}
