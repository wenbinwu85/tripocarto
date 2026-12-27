import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {Component, input, output} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList, Trip} from '../../core/models/trip.model';
import {GeocodingService} from '../../core/services/geocoding.service';
import {I18nService} from '../../core/services/i18n.service';
import {TripService} from '../../core/services/trip.service';
import {HeaderActionsComponent} from '../../shared/components/header-actions/header-actions.component';
import {
  type ActivityMarkerSelectEvent,
  type BucketItemPromoteEvent,
  type DraftPin,
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {TripMapSearchBarComponent} from './components/trip-map-search-bar/trip-map-search-bar.component';
import {TripDetailsComponent} from './trip-details.component';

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
  readonly highlightedLocationIds = input<string[]>([]);
  readonly showActivityPins = input<boolean>(false);
  readonly activeItineraryDayId = input<string | null>(null);
  readonly inTripDetailMode = input<boolean>(false);
  readonly draftPin = input<DraftPin | null>(null);
  readonly pinTargetingMode = input<boolean>(false);
  readonly hintText = input<string | null>(null);

  readonly mapClick = output<{lat: number; lng: number}>();
  readonly stopMarkerSelect = output<string>();
  readonly stopAddActivity = output<string>();
  readonly activityMarkerSelect = output<ActivityMarkerSelectEvent>();
  readonly bucketItemPromote = output<BucketItemPromoteEvent>();
  readonly centerChange = output<{lat: number; lng: number}>();
}

describe('TripDetailsComponent (v3)', () => {
  let fixture: ComponentFixture<TripDetailsComponent>;
  let tripService: TripService;
  let geocodingService: GeocodingService;
  let tripId: string;
  let stopId: string;
  let dayId: string;
  let activityId: string;

  const stopLat = 35.6762;
  const stopLng = 139.6503;
  const hotelLat = 35.6938;
  const hotelLng = 139.7034;
  const venueLat = 35.7148;
  const venueLng = 139.7967;

  beforeEach(async () => {
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1440,
    });

    await TestBed.configureTestingModule({
      imports: [TripDetailsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    })
      .overrideComponent(TripDetailsComponent, {
        remove: {imports: [MapComponent]},
        add: {imports: [StubMapComponent]},
      })
      .compileComponents();

    await TestBed.inject(I18nService).setLocale('en');
    tripService = TestBed.inject(TripService);
    geocodingService = TestBed.inject(GeocodingService);

    const created = tripService.addTrip({
      name: 'Japan v3 Test Trip',
      description: 'Testing unified journey rail and map plotter',
      status: 'planned',
      startDate: '2027-04-10',
      color: '#d95d39',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    tripId = created.id;

    const addedStop = tripService.addStop(
      tripId,
      {
        name: 'Tokyo, Japan',
        lat: stopLat,
        lng: stopLng,
        countryCode: 'JP',
        countryName: 'Japan',
        stay: {
          name: 'Shinjuku Granbell Hotel',
          lat: hotelLat,
          lng: hotelLng,
        },
      },
      {initialDays: 1},
    )!;
    stopId = addedStop.id;
    dayId = addedStop.days[0].id;

    const addedActivity = tripService.addActivity(
      tripId,
      {kind: 'day', dayId},
      {
        time: '09:00',
        title: 'Senso-ji Visit',
        category: 'sight',
        durationMinutes: 120,
        place: {
          name: 'Senso-ji Temple',
          lat: venueLat,
          lng: venueLng,
        },
      },
    )!;
    activityId = addedActivity.id;

    fixture = TestBed.createComponent(TripDetailsComponent);
    fixture.componentRef.setInput('id', tripId);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('focuses Stop (zoom 13), Hotel (zoom 15), and Venue Pin (zoom 14) while keeping mapTrips reference stable', () => {
    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
    const initialTripsRef = stubMap.trips();
    const el = fixture.nativeElement as HTMLElement;

    expect(stubMap.inTripDetailMode()).toBe(true);
    expect(stubMap.showActivityPins()).toBe(true);

    // 1. Stop Chapter header -> zoom 13
    const stopBtn = el.querySelector(
      'button[title="Focus Tokyo, Japan on map"]',
    ) as HTMLButtonElement | null;
    expect(stopBtn).not.toBeNull();
    stopBtn!.click();
    fixture.detectChanges();

    expect(stubMap.focusedCoordinate()).toEqual({
      lat: stopLat,
      lng: stopLng,
      zoom: 13,
      seq: 1,
    });
    expect(stubMap.trips()).toBe(initialTripsRef);

    // 2. Hotel anchor pill -> zoom 15
    const hotelBtn = el.querySelector(
      'button[title="Focus Shinjuku Granbell Hotel on map"]',
    ) as HTMLButtonElement | null;
    expect(hotelBtn).not.toBeNull();
    hotelBtn!.click();
    fixture.detectChanges();

    expect(stubMap.focusedCoordinate()).toEqual({
      lat: hotelLat,
      lng: hotelLng,
      zoom: 15,
      seq: 2,
    });
    expect(stubMap.trips()).toBe(initialTripsRef);

    // 3. Venue Pin chip -> zoom 14
    const venueBtn = el.querySelector(
      'button[title="Focus Senso-ji Temple on map"]',
    ) as HTMLButtonElement | null;
    expect(venueBtn).not.toBeNull();
    venueBtn!.click();
    fixture.detectChanges();

    expect(stubMap.focusedCoordinate()).toEqual({
      lat: venueLat,
      lng: venueLng,
      zoom: 14,
      seq: 3,
    });
    expect(stubMap.trips()).toBe(initialTripsRef);
  });

  it('drops draftPin on map click, calls reverseGeocode, and adds Route Stop or Activity clearing draftPin', () => {
    const reverseSpy = vi
      .spyOn(geocodingService, 'reverseGeocode')
      .mockReturnValueOnce(
        of({
          name: 'Kyoto',
          displayName: 'Kyoto, Japan',
          lat: 35.0116,
          lng: 135.7681,
          country: 'Japan',
          countryCode: 'JP',
          kind: 'city',
          suggestedCategory: 'sight',
        }),
      )
      .mockReturnValueOnce(
        of({
          name: 'Meiji Shrine',
          displayName: 'Meiji Shrine, Tokyo',
          lat: 35.6764,
          lng: 139.6993,
          country: 'Japan',
          countryCode: 'JP',
          kind: 'venue',
          suggestedCategory: 'sight',
        }),
      );

    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
    const el = fixture.nativeElement as HTMLElement;

    // 1. Click map -> draftPin resolved -> click + Route Stop
    stubMap.mapClick.emit({lat: 35.0116, lng: 135.7681});
    fixture.detectChanges();

    expect(reverseSpy).toHaveBeenCalledWith(35.0116, 135.7681);
    expect(fixture.componentInstance.draftPin()?.name).toBe('Kyoto');
    expect(stubMap.draftPin()).toEqual({
      lat: 35.0116,
      lng: 135.7681,
      label: 'Kyoto',
    });

    const addStopBtn = Array.from(el.querySelectorAll('button')).find(
      b => b.textContent?.trim().includes('Route Stop'),
    );
    expect(addStopBtn).toBeDefined();
    addStopBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.draftPin()).toBeNull();
    expect(stubMap.draftPin()).toBeNull();
    expect(tripService.getTrip(tripId)!.stops.length).toBe(2);
    expect(tripService.getTrip(tripId)!.stops[1].name).toBe('Kyoto');

    // 2. Click map again -> draftPin resolved -> click + Activity
    stubMap.mapClick.emit({lat: 35.6764, lng: 139.6993});
    fixture.detectChanges();

    expect(fixture.componentInstance.draftPin()?.name).toBe('Meiji Shrine');

    const addActivityBtn = Array.from(el.querySelectorAll('button')).find(
      b => b.textContent?.trim().includes('Activity') && b.textContent?.includes('event_note'),
    );
    expect(addActivityBtn).toBeDefined();
    addActivityBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.draftPin()).toBeNull();
    expect(fixture.componentInstance.activeItineraryDayId()).toBe(dayId);
    const dayActs = tripService.getTrip(tripId)!.stops[0].days[0].activities;
    expect(dayActs.some(a => a.title === 'Meiji Shrine')).toBe(true);
  });

  it('creates New Day 1 when adding activity from draftPin on a 0-day trip', () => {
    const emptyTrip = tripService.addTrip({
      name: 'Blank Canvas Trip',
      description: '',
      status: 'planned',
      color: '#d95d39',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    fixture.componentRef.setInput('id', emptyTrip.id);
    fixture.detectChanges();

    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(
      of({
        name: 'Shibuya Crossing',
        displayName: 'Shibuya Crossing, Tokyo',
        lat: 35.6595,
        lng: 139.7005,
        kind: 'venue',
        suggestedCategory: 'sight',
      }),
    );

    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
    stubMap.mapClick.emit({lat: 35.6595, lng: 139.7005});
    fixture.detectChanges();

    const addActivityBtn = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find(
      b => b.textContent?.trim().includes('Activity') && b.textContent?.includes('event_note'),
    );
    expect(addActivityBtn).toBeDefined();
    addActivityBtn!.click();
    fixture.detectChanges();

    const updated = tripService.getTrip(emptyTrip.id)!;
    expect(updated.unassignedDays?.length).toBe(1);
    expect(updated.unassignedDays![0].activities[0].title).toBe(
      'Shibuya Crossing',
    );
    expect(fixture.componentInstance.draftPin()).toBeNull();
    expect(fixture.componentInstance.activeItineraryDayId()).toBe(
      updated.unassignedDays![0].id,
    );
  });

  it('enables compact search bar and non-overlapping Draft Pin slot at width 1024 with drawer open (rail open and collapsed), and hides mobile bottom dock when draftPin is active at width 390', () => {
    const searchBar = fixture.debugElement.query(
      By.directive(TripMapSearchBarComponent),
    ).componentInstance as TripMapSearchBarComponent;
    const el = fixture.nativeElement as HTMLElement;

    // 1. width = 1024, rail open, right drawer open -> compact = true
    window.innerWidth = 1024;
    window.dispatchEvent(new Event('resize'));
    fixture.componentInstance.isDossierCollapsed.set(false);
    fixture.componentInstance.isTabsExpanded.set(true);
    fixture.detectChanges();
    expect(searchBar.compact()).toBe(true);
    expect(fixture.componentInstance.draftPinPositionClass()).toContain('z-[45]');
    expect(fixture.componentInstance.draftPinPositionClass()).toContain(
      'lg:left-[432px]',
    );
    expect(fixture.componentInstance.draftPinPositionClass()).toContain(
      'lg:right-4',
    );
    expect(fixture.componentInstance.draftPinPositionClass()).toContain(
      'lg:justify-end',
    );

    // width = 1024, rail collapsed, right drawer open -> compact = true
    fixture.componentInstance.isDossierCollapsed.set(true);
    fixture.detectChanges();
    expect(searchBar.compact()).toBe(true);
    expect(fixture.componentInstance.searchOverlayPositionClass()).toContain(
      'justify-end',
    );
    expect(fixture.componentInstance.draftPinPositionClass()).toContain('z-[45]');
    expect(fixture.componentInstance.draftPinPositionClass()).toContain(
      'lg:left-[300px]',
    );
    expect(fixture.componentInstance.draftPinPositionClass()).toContain(
      'lg:right-4',
    );

    // Drawer closed -> compact = false
    fixture.componentInstance.isTabsExpanded.set(false);
    fixture.detectChanges();
    expect(searchBar.compact()).toBe(false);
    expect(fixture.componentInstance.draftPinPositionClass()).toContain('z-30');

    // 2. width = 390 (mobile), collapsed bottom dock visible normally
    window.innerWidth = 390;
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(
      el.querySelector('nav[aria-label="Quick planner tabs"]'),
    ).not.toBeNull();

    // Active draftPin hides collapsed bottom utility dock on mobile
    fixture.componentInstance.draftPin.set({
      lat: 35.6762,
      lng: 139.6503,
      name: 'Pinned spot',
      isResolving: false,
    });
    fixture.detectChanges();
    expect(el.querySelector('nav[aria-label="Quick planner tabs"]')).toBeNull();
  });

  it('keeps app-trip-journey-rail mounted while hidden during mobile pin targeting and dismisses hidden rail popovers', () => {
    vi.spyOn(geocodingService, 'reverseGeocode').mockReturnValue(
      of({
        name: 'Tokyo Station',
        displayName: 'Tokyo Station, Japan',
        lat: 35.6812,
        lng: 139.7671,
        kind: 'venue',
        suggestedCategory: 'transit',
      }),
    );

    const el = fixture.nativeElement as HTMLElement;
    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;

    window.innerWidth = 390;
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();

    const aside = el.querySelector('aside[aria-label="Trip dossier"]')!;
    const railBefore = el.querySelector('app-trip-journey-rail')!;
    expect(railBefore).not.toBeNull();
    expect(aside.classList.contains('hidden')).toBe(false);

    // Open HeaderActions popover and More menu inside rail before targeting
    const bellBtn = el.querySelector(
      'aside app-header-actions button[aria-label="Upcoming trips"]',
    ) as HTMLButtonElement;
    bellBtn.click();
    fixture.componentInstance.isMoreMenuOpen.set(true);
    fixture.detectChanges();
    expect(
      el.querySelector('aside app-header-actions [role="menu"]'),
    ).not.toBeNull();

    // Trigger mobile Pin on map
    fixture.componentInstance['onRequestMapPin']({kind: 'activity', dayId});
    fixture.detectChanges();

    const railDuringTargeting = el.querySelector('app-trip-journey-rail');
    expect(railDuringTargeting).toBe(railBefore);
    expect(aside.classList.contains('hidden')).toBe(true);
    expect(aside.getAttribute('aria-hidden')).toBe('true');
    expect(aside.hasAttribute('inert')).toBe(true);
    expect(fixture.componentInstance.isMoreMenuOpen()).toBe(false);
    expect(el.querySelector('aside app-header-actions [role="menu"]')).toBeNull();

    // Clicking the map captures the pin and restores visibility of the exact same rail instance
    stubMap.mapClick.emit({lat: 35.6812, lng: 139.7671});
    fixture.detectChanges();

    const railAfter = el.querySelector('app-trip-journey-rail');
    expect(railAfter).toBe(railBefore);
    expect(aside.classList.contains('hidden')).toBe(false);
    expect(aside.getAttribute('aria-hidden')).toBeNull();
    expect(aside.hasAttribute('inert')).toBe(false);
    expect(fixture.componentInstance.capturedPin()?.place.name).toBe(
      'Tokyo Station',
    );
  });

  it('mounts HeaderActions(top-start) in left rail footer without overflow-hidden and keeps collapsed right dock to 5 tabs without HeaderActions', () => {
    const el = fixture.nativeElement as HTMLElement;

    const aside = el.querySelector('aside[aria-label="Trip dossier"]');
    expect(aside).not.toBeNull();
    expect(aside!.className).not.toContain('overflow-hidden');

    const asideHeaderActions = fixture.debugElement.queryAll(
      By.css('aside app-header-actions'),
    );
    expect(asideHeaderActions.length).toBe(1);
    expect(
      (asideHeaderActions[0].componentInstance as HeaderActionsComponent).menuPlacement(),
    ).toBe('top-start');

    const collapsedDock = el.querySelector(
      'nav[aria-label="Quick planner tabs"]',
    );
    expect(collapsedDock).not.toBeNull();
    expect(collapsedDock!.querySelector('app-header-actions')).toBeNull();
    // 5 utility tabs + 1 expand button = 6 buttons total
    expect(collapsedDock!.querySelectorAll('button').length).toBe(6);

    // Expanded right drawer retains HeaderActions with default bottom-end
    fixture.componentInstance.isTabsExpanded.set(true);
    fixture.detectChanges();
    const drawerHeaderActions = fixture.debugElement.queryAll(
      By.css('section[aria-label="Trip planner drawer"] app-header-actions'),
    );
    expect(drawerHeaderActions.length).toBe(1);
    expect(
      (drawerHeaderActions[0].componentInstance as HeaderActionsComponent).menuPlacement(),
    ).toBe('bottom-end');
  });

  it('handles bidirectional map selection events and Escape priority for pinTarget before draftPin', () => {
    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;

    // Collapse rail and stop chapter, switch to overview
    fixture.componentInstance.railSection.set('overview');
    fixture.componentInstance.isDossierCollapsed.set(true);
    fixture.componentInstance.collapsedStopIds.set(new Set([stopId]));
    fixture.detectChanges();

    // stopMarkerSelect restores rail, switches to journey, and expands stop
    stubMap.stopMarkerSelect.emit(stopId);
    fixture.detectChanges();
    expect(fixture.componentInstance.isDossierCollapsed()).toBe(false);
    expect(fixture.componentInstance.railSection()).toBe('journey');
    expect(fixture.componentInstance.expandedStopIds().has(stopId)).toBe(true);

    // activityMarkerSelect activates owning day and highlights activity
    stubMap.activityMarkerSelect.emit({
      containerKind: 'day',
      containerId: dayId,
      activityId,
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.activeItineraryDayId()).toBe(dayId);
    expect(fixture.componentInstance.highlightedActivityId()).toBe(activityId);

    // Escape closes HeaderActions popover before pinTarget and draftPin
    fixture.componentInstance.pinTarget.set({kind: 'activity', dayId});
    fixture.componentInstance.draftPin.set({
      lat: 35.67,
      lng: 139.65,
      name: 'Temp Pin',
      isResolving: false,
    });
    fixture.detectChanges();

    const bellBtn = (fixture.nativeElement as HTMLElement).querySelector(
      'aside app-header-actions button[aria-label="Upcoming trips"]',
    ) as HTMLButtonElement | null;
    expect(bellBtn).not.toBeNull();
    bellBtn!.click();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'aside app-header-actions [role="menu"]',
      ),
    ).not.toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Escape', cancelable: true}),
    );
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'aside app-header-actions [role="menu"]',
      ),
    ).toBeNull();
    expect(fixture.componentInstance.pinTarget()).not.toBeNull();
    expect(fixture.componentInstance.draftPin()).not.toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Escape', cancelable: true}),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.pinTarget()).toBeNull();
    expect(fixture.componentInstance.draftPin()).not.toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Escape', cancelable: true}),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.draftPin()).toBeNull();

    // stopAddActivity creates a day if needed and emits openQuickAddRequest
    const zeroDayStop = tripService.addStop(
      tripId,
      {name: 'Nara', lat: 34.6851, lng: 135.8048},
      {initialDays: 0},
    )!;
    stubMap.stopAddActivity.emit(zeroDayStop.id);
    fixture.detectChanges();
    const updatedZeroDayStop = tripService
      .getTrip(tripId)!
      .stops.find(s => s.id === zeroDayStop.id)!;
    expect(updatedZeroDayStop.days.length).toBe(1);
    expect(fixture.componentInstance.openQuickAddRequest()?.dayId).toBe(
      updatedZeroDayStop.days[0].id,
    );

    // Switching routed tripId resets transient state, focused coordinate, and open modals/lightboxes
    const otherTrip = tripService.addTrip({
      name: 'Other Trip',
      description: '',
      status: 'planned',
      color: '#3b82f6',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    fixture.componentInstance.draftPin.set({
      lat: 1,
      lng: 2,
      name: 'Stale',
      isResolving: false,
    });
    fixture.componentInstance.pinTarget.set({kind: 'hotel', stopId});
    fixture.componentInstance.focusedStopCoordinate.set({
      lat: stopLat,
      lng: stopLng,
      zoom: 13,
      seq: 99,
    });
    fixture.componentInstance.previewPhoto.set({
      id: 'photo-1',
      url: 'https://example.com/a.jpg',
    });
    fixture.componentInstance.previewDoc.set({
      id: 'doc-1',
      type: 'Hotel',
      title: 'Hotel Voucher',
    });
    fixture.componentInstance.showEditLocationModal.set(true);
    fixture.componentInstance.editingStopId.set(stopId);
    fixture.componentInstance.showAddLinkModal.set(true);
    fixture.componentInstance.editingLinkId.set('link-1');
    fixture.componentInstance.showAddPhotoModal.set(true);
    fixture.componentInstance.editingPhotoId.set('photo-1');
    fixture.componentInstance.showEditNotesModal.set(true);
    fixture.componentInstance.showEditTripModal.set(true);

    fixture.componentRef.setInput('id', otherTrip.id);
    fixture.detectChanges();
    expect(fixture.componentInstance.draftPin()).toBeNull();
    expect(fixture.componentInstance.pinTarget()).toBeNull();
    expect(fixture.componentInstance.activeItineraryDayId()).toBeNull();
    expect(fixture.componentInstance.focusedStopCoordinate()).toBeNull();
    expect(fixture.componentInstance.searchBiasCoord()).toBeNull();
    expect(fixture.componentInstance.openQuickAddRequest()).toBeNull();
    expect(fixture.componentInstance.highlightedActivityId()).toBeNull();
    expect(fixture.componentInstance.previewPhoto()).toBeNull();
    expect(fixture.componentInstance.previewDoc()).toBeNull();
    expect(fixture.componentInstance.showEditLocationModal()).toBe(false);
    expect(fixture.componentInstance.editingStopId()).toBeNull();
    expect(fixture.componentInstance.showAddLinkModal()).toBe(false);
    expect(fixture.componentInstance.editingLinkId()).toBeNull();
    expect(fixture.componentInstance.showAddPhotoModal()).toBe(false);
    expect(fixture.componentInstance.editingPhotoId()).toBeNull();
    expect(fixture.componentInstance.showEditNotesModal()).toBe(false);
    expect(fixture.componentInstance.showEditTripModal()).toBe(false);
  });

  it('defaults Bucket overlay to off, hides toggle without unvisited items, filters to unvisited items without empty lists when toggled on, handles add-stop/add-idea promotions, and resets on tripId change', () => {
    const i18n = TestBed.inject(I18nService);
    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
    const el = fixture.nativeElement as HTMLElement;

    // Remove seeded default bucket lists to verify empty/visited-only hiding
    for (const existing of [...tripService.bucketLists()]) {
      tripService.deleteBucketList(existing.id);
    }
    const visitedOnlyList = tripService.addBucketList('Done List', '#0d9488')!;
    tripService.addBucketListItem(visitedOnlyList.id, {
      name: 'Already Seen',
      lat: 35.7,
      lng: 139.7,
      visited: true,
    });
    tripService.addBucketList('Empty List', '#64748b');
    fixture.detectChanges();

    expect(
      el.querySelector(
        `button[aria-label="${i18n.t('nav.toggleBucketPinsTitle')}"]`,
      ),
    ).toBeNull();

    // Seed mixed list with unvisited + visited items
    const mixedList = tripService.addBucketList('Japan Picks', '#d97706')!;
    const unvisitedStopItem = tripService.addBucketListItem(mixedList.id, {
      name: 'Kyoto, Japan',
      lat: 35.0116,
      lng: 135.7681,
      countryCode: 'JP',
      countryName: 'Japan',
      category: 'sight',
    })!;
    const unvisitedIdeaItem = tripService.addBucketListItem(mixedList.id, {
      name: 'Tsukiji Outer Market',
      lat: 35.6655,
      lng: 139.7707,
      countryCode: 'JP',
      countryName: 'Japan',
      category: 'food',
      notes: 'Go early for sushi',
    })!;
    tripService.addBucketListItem(mixedList.id, {
      name: 'Visited Spot',
      lat: 35.68,
      lng: 139.76,
      visited: true,
    });

    fixture.detectChanges();

    // Defaults to off with empty [bucketLists]
    expect(fixture.componentInstance.showBucketOverlay()).toBe(false);
    expect(stubMap.bucketLists()).toEqual([]);

    const bucketBtn = el.querySelector(
      `button[aria-label="${i18n.t('nav.toggleBucketPinsTitle')}"]`,
    ) as HTMLButtonElement | null;
    expect(bucketBtn).not.toBeNull();
    expect(bucketBtn!.getAttribute('aria-pressed')).toBe('false');

    // Toggle ON -> passes only unvisited items and drops visited-only/empty lists
    bucketBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.showBucketOverlay()).toBe(true);
    expect(bucketBtn!.getAttribute('aria-pressed')).toBe('true');
    expect(stubMap.bucketLists()).toHaveLength(1);
    expect(stubMap.bucketLists()[0].id).toBe(mixedList.id);
    expect(stubMap.bucketLists()[0].items.map(i => i.id)).toEqual([
      unvisitedStopItem.id,
      unvisitedIdeaItem.id,
    ]);

    // action: 'add-stop' -> promotes via promoteBucketItemToTrip and expands new stop
    const promoteStopSpy = vi.spyOn(tripService, 'promoteBucketItemToTrip');
    fixture.componentInstance.railSection.set('overview');
    fixture.componentInstance.collapsedStopIds.set(new Set([stopId]));
    stubMap.bucketItemPromote.emit({
      listId: mixedList.id,
      itemId: unvisitedStopItem.id,
      action: 'add-stop',
    });
    fixture.detectChanges();

    expect(promoteStopSpy).toHaveBeenCalledWith(
      mixedList.id,
      unvisitedStopItem.id,
      tripId,
    );
    const afterAddStop = tripService.getTrip(tripId)!;
    expect(afterAddStop.stops).toHaveLength(2);
    const newStop = afterAddStop.stops[1];
    expect(newStop.name).toBe('Kyoto, Japan');
    expect(fixture.componentInstance.railSection()).toBe('journey');
    expect(fixture.componentInstance.expandedStopIds().has(newStop.id)).toBe(
      true,
    );

    // action: 'add-idea' -> promotes via promoteBucketItemToStopIdea and expands target stop
    const promoteIdeaSpy = vi.spyOn(tripService, 'promoteBucketItemToStopIdea');
    fixture.componentInstance.railSection.set('overview');
    fixture.componentInstance.collapsedStopIds.set(new Set([stopId]));
    stubMap.bucketItemPromote.emit({
      listId: mixedList.id,
      itemId: unvisitedIdeaItem.id,
      action: 'add-idea',
      stopId,
    });
    fixture.detectChanges();

    expect(promoteIdeaSpy).toHaveBeenCalledWith(
      mixedList.id,
      unvisitedIdeaItem.id,
      tripId,
      stopId,
    );
    const updatedStop = tripService
      .getTrip(tripId)!
      .stops.find(s => s.id === stopId)!;
    const addedIdea = updatedStop.ideas.find(
      i => i.title === 'Tsukiji Outer Market',
    );
    expect(addedIdea).toBeDefined();
    expect(fixture.componentInstance.railSection()).toBe('journey');
    expect(fixture.componentInstance.expandedStopIds().has(stopId)).toBe(true);
    expect(fixture.componentInstance.highlightedActivityId()).toBe(
      addedIdea!.id,
    );

    // Switching routed tripId resets showBucketOverlay to false
    const otherTrip = tripService.addTrip({
      name: 'Second Trip',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    fixture.componentRef.setInput('id', otherTrip.id);
    fixture.detectChanges();

    expect(fixture.componentInstance.showBucketOverlay()).toBe(false);
    expect(stubMap.bucketLists()).toEqual([]);
  });
});
