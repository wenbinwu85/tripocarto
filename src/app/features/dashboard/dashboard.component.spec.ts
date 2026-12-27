import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {Component, input, output} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {Router, provideRouter} from '@angular/router';
import {Subject, of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList, Trip} from '../../core/models/trip.model';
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
import {
  type BucketDraftPinPayload,
  DashboardBucketDraftCardComponent,
} from './components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component';
import {DashboardBucketListsComponent} from './components/dashboard-bucket-lists/dashboard-bucket-lists.component';
import {DashboardComponent} from './dashboard.component';

@Component({
  selector: 'app-map',
  template: '',
})
class StubMapComponent {
  readonly trips = input<Trip[]>([]);
  readonly bucketLists = input<BucketList[]>([]);
  readonly focusedTripId = input<string | null>(null);
  readonly fitPadding = input<MapFitPadding>({
    topLeft: [50, 50],
    bottomRight: [50, 50],
  });
  readonly focusedCoordinate = input<FocusedCoordinate | null>(null);
  readonly showCountryOverlay = input<boolean>(false);
  readonly visitedCountryCodes = input<string[]>([]);
  readonly plannedCountryCodes = input<string[]>([]);
  readonly wishlistCountryCodes = input<string[]>([]);
  readonly highlightedBucketItemKey = input<string | null>(null);
  readonly draftPin = input<DraftPin | null>(null);
  readonly pinTargetingMode = input<boolean>(false);
  readonly hintText = input<string | null>(null);

  readonly mapClick = output<{lat: number; lng: number}>();
  readonly bucketItemSelect = output<BucketItemRef>();
  readonly bucketItemToggleVisited = output<BucketItemRef>();
  readonly bucketItemPromote = output<BucketItemPromoteEvent>();
}

describe('DashboardComponent (Atlas Bucket Studio)', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let component: DashboardComponent;
  let tripService: TripService;
  let geocodingService: GeocodingService;
  let i18n: I18nService;
  let router: Router;

  let listAId: string;
  let listBId: string;
  let itemUnvisitedSightId: string;
  let itemVisitedFoodId: string;
  let itemCityNoCatId: string;

  function setViewport(width: number, height = 844): void {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: height,
    });
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
  }

  function getStubMap(): StubMapComponent {
    return fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
  }

  function getBucketListsCmp(): DashboardBucketListsComponent {
    return fixture.debugElement.query(
      By.directive(DashboardBucketListsComponent),
    ).componentInstance as DashboardBucketListsComponent;
  }

  function getDraftCardCmp(): DashboardBucketDraftCardComponent | null {
    const dbg = fixture.debugElement.query(
      By.directive(DashboardBucketDraftCardComponent),
    );
    return dbg
      ? (dbg.componentInstance as DashboardBucketDraftCardComponent)
      : null;
  }

  function clearAllBucketLists(): void {
    for (const list of [...tripService.bucketLists()]) {
      tripService.deleteBucketList(list.id);
    }
  }

  function seedBucketLists(): void {
    clearAllBucketLists();
    const listA = tripService.addBucketList('Andes Dreams', '#d97706')!;
    const listB = tripService.addBucketList('Kyoto Eats', '#0d9488')!;
    listAId = listA.id;
    listBId = listB.id;

    itemUnvisitedSightId = tripService.addBucketListItem(listAId, {
      name: 'Machu Picchu',
      lat: -13.1631,
      lng: -72.545,
      countryCode: 'PE',
      countryName: 'Peru',
      category: 'sight',
      bestSeason: 'May–Sep',
      notes: 'Book citadel permit early',
      visited: false,
    })!.id;

    itemVisitedFoodId = tripService.addBucketListItem(listBId, {
      name: 'Nishiki Market',
      lat: 35.005,
      lng: 135.7649,
      countryCode: 'JP',
      countryName: 'Japan',
      category: 'food',
      bestSeason: 'Autumn',
      notes: 'Matcha stalls and pickles',
      visited: true,
    })!.id;

    itemCityNoCatId = tripService.addBucketListItem(listAId, {
      name: 'Cusco City',
      lat: -13.5319,
      lng: -71.9675,
      countryCode: 'PE',
      countryName: 'Peru',
      visited: false,
    })!.id;
  }

  beforeEach(async () => {
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1440,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: 900,
    });

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    })
      .overrideComponent(DashboardComponent, {
        remove: {imports: [MapComponent]},
        add: {imports: [StubMapComponent]},
      })
      .compileComponents();

    i18n = TestBed.inject(I18nService);
    await i18n.setLocale('en');
    tripService = TestBed.inject(TripService);
    geocodingService = TestBed.inject(GeocodingService);
    router = TestBed.inject(Router);
    seedBucketLists();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('widens desktop rail to md:w-[400px] and uses 436px left mapFitPadding when expanded', () => {
    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    expect(aside).not.toBeNull();
    expect(aside.className).toContain('md:w-[400px]');
    expect(aside.className).not.toContain('md:w-[376px]');
    expect(component.mapFitPadding().topLeft[0]).toBe(436);
    expect(getStubMap().fitPadding().topLeft[0]).toBe(436);

    component.isSidebarCollapsed.set(true);
    fixture.detectChanges();
    expect(component.mapFitPadding().topLeft[0]).toBe(56);
    expect(aside.classList.contains('hidden')).toBe(true);
  });

  it('syncs status, category, and searchQuery filters to both rail and map only on bucket tab', () => {
    // Include an empty list to verify unfiltered rail keeps it while map omits it.
    const emptyList = tripService.addBucketList('Empty List', '#64748b')!;
    fixture.detectChanges();

    // On journeys tab, map shows all non-hidden non-empty lists regardless of bucket filters/search.
    component.bucketStatusFilter.set('visited');
    component.bucketCategoryFilter.set('food');
    tripService.searchQuery.set('no-match-anywhere');
    fixture.detectChanges();

    expect(getStubMap().bucketLists().map(l => l.id)).toEqual([
      listAId,
      listBId,
    ]);
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemUnvisitedSightId, itemCityNoCatId, itemVisitedFoodId]);

    // Switching to calendar also ignores bucket filters/search.
    component.activeSection.set('calendar');
    fixture.detectChanges();
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemUnvisitedSightId, itemCityNoCatId, itemVisitedFoodId]);

    // Switching to bucket tab syncs status + category + searchQuery live to rail and map.
    component.activeSection.set('bucket');
    fixture.detectChanges();
    expect(getStubMap().bucketLists()).toEqual([]);
    expect(getBucketListsCmp().bucketLists()).toEqual([]);

    // Clearing search while keeping visited + food shows only Nishiki Market.
    tripService.searchQuery.set('');
    fixture.detectChanges();
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemVisitedFoodId]);
    expect(
      getBucketListsCmp()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemVisitedFoodId]);

    // Clearing status/category restores all lists (emptyList stays in rail only).
    component.bucketStatusFilter.set('all');
    component.bucketCategoryFilter.set('all');
    fixture.detectChanges();
    expect(getBucketListsCmp().bucketLists().map(l => l.id)).toContain(
      emptyList.id,
    );
    expect(getStubMap().bucketLists().map(l => l.id)).not.toContain(
      emptyList.id,
    );

    // Search matches notes, countryName, bestSeason, and parent list.name.
    tripService.searchQuery.set('citadel permit');
    fixture.detectChanges();
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemUnvisitedSightId]);

    tripService.searchQuery.set('autumn');
    fixture.detectChanges();
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemVisitedFoodId]);

    tripService.searchQuery.set('andes dreams');
    fixture.detectChanges();
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toEqual([itemUnvisitedSightId, itemCityNoCatId]);

    // Per-list eye toggle hides list on both bucket and journeys tabs.
    tripService.searchQuery.set('');
    getBucketListsCmp().toggleListVisibility.emit(listBId);
    fixture.detectChanges();
    expect(getStubMap().bucketLists().map(l => l.id)).toEqual([listAId]);

    component.activeSection.set('journeys');
    fixture.detectChanges();
    expect(getStubMap().bucketLists().map(l => l.id)).toEqual([listAId]);

    // Global Pins toggle hides everything on map.
    tripService.showBucketListOnMap.set(false);
    fixture.detectChanges();
    expect(getStubMap().bucketLists()).toEqual([]);
  });

  it('passes wishlistCountryCodes to app-map', () => {
    expect(getStubMap().wishlistCountryCodes()).toEqual(
      tripService.wishlistCountryCodes(),
    );
  });

  it('ignores map clicks on journeys/calendar unless bucketPinTargetListId is set, and captures on bucket tab', () => {
    const firstSubject = new Subject<GeocodingResult | null>();
    const secondSubject = new Subject<GeocodingResult | null>();
    const reverseSpy = vi
      .spyOn(geocodingService, 'reverseGeocode')
      .mockReturnValueOnce(firstSubject)
      .mockReturnValueOnce(secondSubject);

    // Passive on journeys
    component.activeSection.set('journeys');
    fixture.detectChanges();
    expect(getStubMap().hintText()).toBeNull();
    expect(getStubMap().pinTargetingMode()).toBe(false);
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    fixture.detectChanges();
    expect(component.dashboardDraftPin()).toBeNull();
    expect(reverseSpy).not.toHaveBeenCalled();

    // Passive on calendar
    component.activeSection.set('calendar');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    fixture.detectChanges();
    expect(component.dashboardDraftPin()).toBeNull();
    expect(reverseSpy).not.toHaveBeenCalled();

    // Active on bucket tab
    component.activeSection.set('bucket');
    fixture.detectChanges();
    expect(getStubMap().hintText()).toBe(i18n.t('map.bucketClickToSave'));
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    fixture.detectChanges();
    expect(component.dashboardDraftPin()).toEqual({
      lat: 35.6762,
      lng: 139.6503,
      name: '',
      isResolving: true,
    });
    expect(reverseSpy).toHaveBeenCalledTimes(1);
    expect(reverseSpy).toHaveBeenCalledWith(35.6762, 139.6503);

    // Second click cancels first in-flight reverseGeocode request
    getStubMap().mapClick.emit({lat: 35.0116, lng: 135.7681});
    fixture.detectChanges();
    expect(firstSubject.observed).toBe(false);
    secondSubject.next({
      name: 'Kyoto Station',
      displayName: 'Kyoto Station, Japan',
      lat: 35.0116,
      lng: 135.7681,
      country: 'Japan',
      countryCode: 'JP',
      suggestedCategory: 'transit',
    });
    fixture.detectChanges();
    expect(component.dashboardDraftPin()).toEqual({
      lat: 35.0116,
      lng: 135.7681,
      name: 'Kyoto Station',
      countryCode: 'JP',
      countryName: 'Japan',
      suggestedCategory: 'transit',
      isResolving: false,
    });
  });

  it('captures map click on journeys when bucketPinTargetListId is set, pre-targets draft card, and clears targeting mode', () => {
    const reverseSpy = vi
      .spyOn(geocodingService, 'reverseGeocode')
      .mockReturnValue(
        of({
          name: 'Fushimi Inari',
          displayName: 'Fushimi Inari, Kyoto, Japan',
          lat: 34.9671,
          lng: 135.7727,
          country: 'Japan',
          countryCode: 'JP',
          suggestedCategory: 'sight',
        }),
      );

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getBucketListsCmp().requestMapPin.emit(listBId);
    fixture.detectChanges();

    component.activeSection.set('journeys');
    fixture.detectChanges();
    expect(getStubMap().pinTargetingMode()).toBe(true);
    expect(getStubMap().hintText()).toBe(
      i18n.t('bucket.targetingHint', {list: 'Kyoto Eats'}),
    );

    getStubMap().mapClick.emit({lat: 34.9671, lng: 135.7727});
    fixture.detectChanges();

    expect(reverseSpy).toHaveBeenCalledWith(34.9671, 135.7727);
    expect(component.bucketPinTargetListId()).toBeNull();
    expect(getStubMap().pinTargetingMode()).toBe(false);
    expect(getDraftCardCmp()).not.toBeNull();
    expect(getDraftCardCmp()!.defaultListId()).toBe(listBId);
    expect(component.dashboardDraftPin()?.name).toBe('Fushimi Inari');
  });

  it('handles empty-list pin targeting ("") and auto-creates default list on saveToList with listId: null', () => {
    clearAllBucketLists();
    fixture.detectChanges();

    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(
      of({
        name: 'Hallstatt',
        displayName: 'Hallstatt, Austria',
        lat: 47.5622,
        lng: 13.6493,
        country: 'Austria',
        countryCode: 'AT',
      }),
    );

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getBucketListsCmp().requestMapPin.emit('');
    fixture.detectChanges();

    expect(component.bucketPinTargetListId()).toBe('');
    expect(getStubMap().pinTargetingMode()).toBe(true);
    expect(getStubMap().hintText()).toBe(
      i18n.t('bucket.targetingHint', {list: i18n.t('bucket.defaultListName')}),
    );

    getStubMap().mapClick.emit({lat: 47.5622, lng: 13.6493});
    fixture.detectChanges();

    expect(component.bucketPinTargetListId()).toBeNull();
    expect(getDraftCardCmp()!.defaultListId()).toBeNull();

    const addListSpy = vi.spyOn(tripService, 'addBucketList');
    const payload: BucketDraftPinPayload = {
      listId: null,
      name: 'Hallstatt',
      lat: 47.5622,
      lng: 13.6493,
      countryCode: 'AT',
      countryName: 'Austria',
      category: 'sight',
      priority: 'high',
      notes: 'Early morning lake view',
    };
    getDraftCardCmp()!.saveToList.emit(payload);
    fixture.detectChanges();

    expect(addListSpy).toHaveBeenCalledWith(
      i18n.t('bucket.defaultListName'),
      '#d97706',
    );
    const createdList = tripService.bucketLists()[0];
    expect(createdList).toBeDefined();
    expect(createdList.items.length).toBe(1);
    expect(createdList.items[0].name).toBe('Hallstatt');
    expect(component.dashboardDraftPin()).toBeNull();
    expect(component.lastUsedBucketListId()).toBe(createdList.id);
    expect(component.highlightedBucketItemKey()).toBe(
      `${createdList.id}:${createdList.items[0].id}`,
    );
    expect(component.focusedBucketCoord()?.zoom).toBe(14);
  });

  it('tracks lastUsedBucketListId across Ghost Pin saves and Quick-Add and falls back when deleted', () => {
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();

    // Quick-Add into listBId sets lastUsedBucketListId
    getBucketListsCmp().quickAddPlace.emit({
      listId: listBId,
      result: {
        name: 'Osaka',
        displayName: 'Osaka, Japan',
        lat: 34.6937,
        lng: 135.5023,
        country: 'Japan',
        countryCode: 'JP',
        kind: 'city',
      },
    });
    fixture.detectChanges();
    expect(component.lastUsedBucketListId()).toBe(listBId);
    expect(component.focusedBucketCoord()?.zoom).toBe(13);

    // Next non-targeted map click defaults to lastUsedBucketListId (listBId)
    getStubMap().mapClick.emit({lat: 35.1, lng: 135.2});
    fixture.detectChanges();
    expect(getDraftCardCmp()!.defaultListId()).toBe(listBId);

    // Deleting listBId falls back cleanly to first remaining list (listAId)
    tripService.deleteBucketList(listBId);
    fixture.detectChanges();
    expect(getDraftCardCmp()!.defaultListId()).toBe(listAId);
  });

  it('creates a new trip and navigates from draft card createTrip output', () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 48.8566, lng: 2.3522});
    fixture.detectChanges();

    getDraftCardCmp()!.createTrip.emit({
      listId: listAId,
      name: 'Paris',
      lat: 48.8566,
      lng: 2.3522,
      countryCode: 'FR',
      countryName: 'France',
      category: 'sight',
      priority: 'normal',
    });
    fixture.detectChanges();

    const createdTrip = tripService.trips().find(t => t.name === 'Paris');
    expect(createdTrip).toBeDefined();
    expect(component.dashboardDraftPin()).toBeNull();
    expect(navSpy).toHaveBeenCalledWith(['/trip', createdTrip!.id]);
  });

  it('View in list switches to bucket, expands collapsed list, clears only blocking filters, highlights with auto-clear, and scrolls into view', () => {
    vi.useFakeTimers();

    component.activeSection.set('journeys');
    component.isSidebarCollapsed.set(true);
    component.collapsedListIds.set(new Set([listAId]));
    component.bucketStatusFilter.set('visited'); // blocks unvisited sight
    component.bucketCategoryFilter.set('sight'); // does NOT block sight
    fixture.detectChanges();

    const scrollMock = vi.fn();
    const fakeEl = document.createElement('article');
    fakeEl.id = `bucket-item-${itemUnvisitedSightId}`;
    fakeEl.scrollIntoView = scrollMock;
    const getElSpy = vi
      .spyOn(document, 'getElementById')
      .mockImplementation(id =>
        id === `bucket-item-${itemUnvisitedSightId}` ? fakeEl : null,
      );

    getStubMap().bucketItemSelect.emit({
      listId: listAId,
      itemId: itemUnvisitedSightId,
    });
    fixture.detectChanges();

    expect(component.activeSection()).toBe('bucket');
    expect(component.isSidebarCollapsed()).toBe(false);
    expect(component.collapsedListIds().has(listAId)).toBe(false);
    expect(component.bucketStatusFilter()).toBe('all');
    expect(component.bucketCategoryFilter()).toBe('sight');
    expect(component.highlightedBucketItemKey()).toBe(
      `${listAId}:${itemUnvisitedSightId}`,
    );
    expect(component.focusedBucketCoord()).toMatchObject({
      lat: -13.1631,
      lng: -72.545,
      zoom: 14,
    });
    expect(scrollMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'nearest',
    });

    vi.advanceTimersByTime(2200);
    expect(component.highlightedBucketItemKey()).toBeNull();
    getElSpy.mockRestore();
  });

  it('clears non-matching searchQuery on View in list and post-save reveal while keeping matching searchQuery', () => {
    // 1. View in list from journeys while non-matching searchQuery is active clears it so item is revealed.
    component.activeSection.set('journeys');
    tripService.searchQuery.set('Kyoto');
    fixture.detectChanges();

    getStubMap().bucketItemSelect.emit({
      listId: listAId,
      itemId: itemUnvisitedSightId,
    });
    fixture.detectChanges();
    expect(component.activeSection()).toBe('bucket');
    expect(tripService.searchQuery()).toBe('');
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toContain(itemUnvisitedSightId);

    // 2. View in list from journeys while searchQuery matches parent list / item keeps searchQuery intact.
    component.activeSection.set('journeys');
    tripService.searchQuery.set('Andes Dreams');
    fixture.detectChanges();

    getStubMap().bucketItemSelect.emit({
      listId: listAId,
      itemId: itemUnvisitedSightId,
    });
    fixture.detectChanges();
    expect(tripService.searchQuery()).toBe('Andes Dreams');
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.id)),
    ).toContain(itemUnvisitedSightId);

    // 3. Matching item countryName also keeps searchQuery.
    component.activeSection.set('calendar');
    tripService.searchQuery.set('peru');
    fixture.detectChanges();
    getStubMap().bucketItemSelect.emit({
      listId: listAId,
      itemId: itemUnvisitedSightId,
    });
    fixture.detectChanges();
    expect(tripService.searchQuery()).toBe('peru');

    // 4. Ghost Pin save with non-matching searchQuery clears it so new item is visible in rail and map.
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));
    tripService.searchQuery.set('nonexistent-query');
    getStubMap().mapClick.emit({lat: 47.5622, lng: 13.6493});
    fixture.detectChanges();
    getDraftCardCmp()!.saveToList.emit({
      listId: listBId,
      name: 'Hallstatt',
      lat: 47.5622,
      lng: 13.6493,
      countryCode: 'AT',
      countryName: 'Austria',
      category: 'sight',
      priority: 'normal',
    });
    fixture.detectChanges();
    expect(tripService.searchQuery()).toBe('');
    expect(
      getBucketListsCmp()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.name)),
    ).toContain('Hallstatt');

    // 5. Quick-Add with non-matching searchQuery clears it so new item is visible.
    tripService.searchQuery.set('still-nonexistent');
    getBucketListsCmp().quickAddPlace.emit({
      listId: listBId,
      result: {
        name: 'Uji',
        displayName: 'Uji, Japan',
        lat: 34.8844,
        lng: 135.8007,
        country: 'Japan',
        countryCode: 'JP',
        kind: 'city',
      },
    });
    fixture.detectChanges();
    expect(tripService.searchQuery()).toBe('');
    expect(
      getStubMap()
        .bucketLists()
        .flatMap(l => l.items.map(i => i.name)),
    ).toContain('Uji');
  });

  it('Escape cancels bucketPinTargetListId before dashboardDraftPin and respects event.defaultPrevented', () => {
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    component.bucketPinTargetListId.set(listAId);
    fixture.detectChanges();

    // Already prevented Escape event does nothing.
    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    fixture.detectChanges();
    expect(component.bucketPinTargetListId()).toBe(listAId);
    expect(component.dashboardDraftPin()).not.toBeNull();

    // Open modal blocks Escape from cancelling targeting or draft pin.
    component.showAddModal.set(true);
    fixture.detectChanges();
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
    expect(component.bucketPinTargetListId()).toBe(listAId);
    expect(component.dashboardDraftPin()).not.toBeNull();
    component.showAddModal.set(false);
    fixture.detectChanges();

    // First Escape clears ONLY bucketPinTargetListId (draft card stays open).
    const firstEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(firstEscape);
    fixture.detectChanges();
    expect(firstEscape.defaultPrevented).toBe(true);
    expect(component.bucketPinTargetListId()).toBeNull();
    expect(component.dashboardDraftPin()).not.toBeNull();

    // Second Escape dismisses dashboardDraftPin.
    const secondEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(secondEscape);
    fixture.detectChanges();
    expect(secondEscape.defaultPrevented).toBe(true);
    expect(component.dashboardDraftPin()).toBeNull();
  });

  it('sets escapeDisabled=true on rendered draft card when bucket list modal is open and preserves draft on Escape', () => {
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    fixture.detectChanges();

    expect(getDraftCardCmp()).not.toBeNull();
    expect(getDraftCardCmp()!.escapeDisabled()).toBe(false);

    // Open BucketListModalComponent via the template-bound createList event (openBucketListModal)
    getBucketListsCmp().createList.emit();
    fixture.detectChanges();

    expect(component.showBucketListModal()).toBe(true);
    expect(getDraftCardCmp()!.escapeDisabled()).toBe(true);

    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();

    expect(component.dashboardDraftPin()).not.toBeNull();
    expect(component.showBucketListModal()).toBe(false);
    expect(getDraftCardCmp()!.escapeDisabled()).toBe(false);
  });

  it('collapses mobile rail sheet at 390px while dashboardDraftPin is open and keeps draft card visible', () => {
    setViewport(390, 844);
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();

    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    expect(aside.classList.contains('hidden')).toBe(false);

    // Pin on map collapses mobile sheet while preserving mounted bucket list component.
    getBucketListsCmp().requestMapPin.emit(listBId);
    fixture.detectChanges();
    expect(aside.classList.contains('hidden')).toBe(true);
    expect(aside.getAttribute('aria-hidden')).toBe('true');

    // Clicking map opens draft card, keeps rail collapsed, hides collapsed pill, and adjusts padding.
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    fixture.detectChanges();

    const draftWrapper = fixture.nativeElement.querySelector(
      '[data-testid="dashboard-draft-pin-dock"]',
    ) as HTMLElement;
    expect(draftWrapper).not.toBeNull();
    expect(draftWrapper.className).toContain('fixed');
    expect(draftWrapper.className).toContain('inset-x-3');
    expect(draftWrapper.className).toContain('z-40');
    expect(draftWrapper.className).toContain('md:left-[432px]');
    expect(aside.classList.contains('hidden')).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-testid="collapsed-atlas-pill"]'),
    ).toBeNull();
    expect(component.mapFitPadding().bottomRight[1]).toBe(260);

    // Dismissing draft card restores mobile rail sheet.
    getDraftCardCmp()!.dismiss.emit();
    fixture.detectChanges();
    expect(component.dashboardDraftPin()).toBeNull();
    expect(aside.classList.contains('hidden')).toBe(false);
    expect(aside.getAttribute('aria-hidden')).toBeNull();
  });

  it('uses non-overlapping desktop dock classes across md-lg and xl, pointer-events wrapper, and keeps desktop rail open when draft pin opens', () => {
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(of(null));

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 41.9028, lng: 12.4964});
    fixture.detectChanges();

    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    expect(aside.classList.contains('hidden')).toBe(false);

    const dock = fixture.nativeElement.querySelector(
      '[data-testid="dashboard-draft-pin-dock"]',
    ) as HTMLElement;
    expect(dock.className).toContain('fixed');
    expect(dock.className).toContain('inset-x-3');
    expect(dock.className).toContain(
      'bottom-[calc(0.75rem+env(safe-area-inset-bottom))]',
    );
    expect(dock.className).toContain('z-40');
    expect(dock.className).toContain('md:fixed');
    expect(dock.className).toContain('md:bottom-[160px]');
    expect(dock.className).toContain('md:left-[432px]');
    expect(dock.className).toContain('md:right-4');
    expect(dock.className).toContain('md:z-30');
    expect(dock.className).toContain('md:flex');
    expect(dock.className).toContain('md:justify-center');
    expect(dock.className).toContain('xl:right-[392px]');
    expect(dock.className).toContain('xl:bottom-16');
    expect(dock.className).toContain('pointer-events-none');
    expect(dock.firstElementChild?.className).toContain('pointer-events-auto');
    expect(dock.firstElementChild?.className).toContain('md:max-w-[540px]');
  });

  it('focuses map at zoom 14 for venue categories and zoom 13 otherwise, and wires popup/selection bridge actions', () => {
    vi.useFakeTimers();
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    component.activeSection.set('bucket');
    fixture.detectChanges();

    const listA = tripService.bucketLists().find(l => l.id === listAId)!;
    const sightItem = listA.items.find(i => i.id === itemUnvisitedSightId)!;
    const cityItem = listA.items.find(i => i.id === itemCityNoCatId)!;

    getBucketListsCmp().focusItem.emit({listId: listAId, item: sightItem});
    fixture.detectChanges();
    expect(component.focusedBucketCoord()?.zoom).toBe(14);
    expect(component.highlightedBucketItemKey()).toBe(
      `${listAId}:${itemUnvisitedSightId}`,
    );

    getBucketListsCmp().focusItem.emit({listId: listAId, item: cityItem});
    fixture.detectChanges();
    expect(component.focusedBucketCoord()?.zoom).toBe(13);
    expect(component.highlightedBucketItemKey()).toBe(
      `${listAId}:${itemCityNoCatId}`,
    );

    // Map popup toggle visited
    getStubMap().bucketItemToggleVisited.emit({
      listId: listAId,
      itemId: itemUnvisitedSightId,
    });
    expect(
      tripService
        .bucketLists()
        .find(l => l.id === listAId)!
        .items.find(i => i.id === itemUnvisitedSightId)!.visited,
    ).toBe(true);

    // Map popup promote new-trip
    getStubMap().bucketItemPromote.emit({
      listId: listAId,
      itemId: itemCityNoCatId,
      action: 'new-trip',
    });
    expect(navSpy).toHaveBeenCalledTimes(1);

    // Multi-select trip creation
    getBucketListsCmp().createTripFromSelection.emit({
      selections: [
        {listId: listAId, itemId: itemUnvisitedSightId},
        {listId: listBId, itemId: itemVisitedFoodId},
      ],
      name: 'World Loop',
    });
    const multiTrip = tripService.trips().find(t => t.name === 'World Loop');
    expect(multiTrip).toBeDefined();
    expect(multiTrip!.stops.length).toBe(2);
    expect(navSpy).toHaveBeenCalledWith(['/trip', multiTrip!.id]);

    // Promote to stop idea
    getBucketListsCmp().promoteToStopIdea.emit({
      listId: listBId,
      itemId: itemVisitedFoodId,
      tripId: multiTrip!.id,
      stopId: multiTrip!.stops[0].id,
    });
    const updatedTrip = tripService.getTrip(multiTrip!.id)!;
    expect(updatedTrip.stops[0].ideas.length).toBe(1);
    expect(updatedTrip.stops[0].ideas[0].title).toBe('Nishiki Market');
  });

  it('cancels in-flight reverseGeocode subscription on component destroy', () => {
    const pending$ = new Subject<GeocodingResult | null>();
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(pending$);

    component.activeSection.set('bucket');
    fixture.detectChanges();
    getStubMap().mapClick.emit({lat: 35.6762, lng: 139.6503});
    expect(pending$.observed).toBe(true);

    fixture.destroy();
    expect(pending$.observed).toBe(false);
  });
});
