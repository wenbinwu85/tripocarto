import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {type WritableSignal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList, Trip} from '../../../core/models/trip.model';
import {I18nService} from '../../../core/services/i18n.service';
import {ActivityPinItem} from '../../../core/utils/activity-map.utils';
import {deriveTripSchedule} from '../../../core/utils/trip-schedule.utils';
import {renderCountryOverlayOnMap} from './map-layers';
import {
  buildActivityPopupHtml,
  buildBucketPopupHtml,
  buildHotelPopupHtml,
  buildTripPopupHtml,
} from './map-popups';
import {
  DEFAULT_STOP_FOCUS_ZOOM,
  type DraftPin,
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from './map.component';
import {
  type BucketItemPromoteEvent,
  type BucketItemRef,
  COUNTRIES_FILL_LAYER_ID,
  COUNTRIES_OUTLINE_LAYER_ID,
  buildCameraStopsSignature,
  buildLocationsSignature,
} from './map.types';

interface FakeMap {
  flyTo: ReturnType<typeof vi.fn>;
  easeTo: ReturnType<typeof vi.fn>;
  fitBounds: ReturnType<typeof vi.fn>;
  zoomIn: ReturnType<typeof vi.fn>;
  zoomOut: ReturnType<typeof vi.fn>;
  getZoom: ReturnType<typeof vi.fn<() => number>>;
  getStyle: ReturnType<typeof vi.fn<() => Record<string, unknown> | undefined>>;
  getSource: ReturnType<typeof vi.fn<() => Record<string, unknown> | undefined>>;
  getLayer: ReturnType<typeof vi.fn<() => Record<string, unknown> | undefined>>;
  isStyleLoaded: ReturnType<typeof vi.fn<() => boolean>>;
  setLayoutProperty: ReturnType<typeof vi.fn>;
  setPaintProperty: ReturnType<typeof vi.fn>;
  setFilter: ReturnType<typeof vi.fn>;
  addSource: ReturnType<typeof vi.fn>;
  addLayer: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

class FakeLngLatBounds {
  readonly points: [number, number][] = [];

  extend(coord: [number, number]): this {
    this.points.push(coord);
    return this;
  }
}

class FakePopup {
  html = '';
  removed = false;
  private readonly listeners = new Map<string, (() => void)[]>();
  private el: HTMLDivElement | null = null;

  setHTML(html: string): this {
    this.html = html;
    this.el = document.createElement('div');
    this.el.innerHTML = html;
    return this;
  }

  getElement(): HTMLElement | undefined {
    return this.el ?? undefined;
  }

  on(event: string, cb: () => void): this {
    const list = this.listeners.get(event) ?? [];
    list.push(cb);
    this.listeners.set(event, list);
    return this;
  }

  trigger(event: string): void {
    for (const cb of this.listeners.get(event) ?? []) {
      cb();
    }
  }

  remove(): void {
    this.removed = true;
  }

  isOpen(): boolean {
    return false;
  }
}

const createdMarkers: FakeMarker[] = [];

class FakeMarker {
  element?: HTMLElement;
  popup?: FakePopup;
  lngLat: [number, number] | null = null;
  removed = false;

  constructor(options?: {element?: HTMLElement}) {
    this.element = options?.element;
    createdMarkers.push(this);
  }

  setLngLat(coord: [number, number]): this {
    this.lngLat = coord;
    return this;
  }

  setPopup(popup?: FakePopup): this {
    this.popup = popup;
    return this;
  }

  addTo(): this {
    return this;
  }

  getElement(): HTMLElement | undefined {
    return this.element;
  }

  remove(): void {
    this.removed = true;
  }
}

interface MapComponentHarness {
  initMap: () => Promise<void>;
  map: FakeMap | null;
  maplibregl: {
    LngLatBounds: typeof FakeLngLatBounds;
    Marker: typeof FakeMarker;
    Popup: typeof FakePopup;
  } | null;
  mapReady: WritableSignal<boolean>;
  zoomIn: () => void;
  recenterView: () => void;
}

function createSampleTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1',
    name: 'Midwest Loop',
    description: 'Road trip',
    status: 'planned',
    startDate: '2027-06-10',
    color: '#d95d39',
    stops: [
      {
        id: 'stop-1',
        name: 'Columbus, OH',
        lat: 39.9612,
        lng: -82.9988,
        stay: {
          name: 'Hotel LeVeque',
          lat: 39.9625,
          lng: -83.0031,
          address: '50 W Broad St',
        },
        days: [
          {
            id: 'day-1',
            title: 'Downtown',
            activities: [
              {
                id: 'act-1',
                title: 'Short North Stroll',
                category: 'sight',
                time: '10:00',
                durationMinutes: 90,
                notes: 'Coffee & galleries',
                place: {
                  name: 'Short North Arts District',
                  lat: 39.974,
                  lng: -83.003,
                },
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'idea-1',
            title: 'Franklin Park Conservatory',
            category: 'sight',
            place: {
              name: 'Franklin Park',
              lat: 39.9655,
              lng: -82.9532,
            },
          },
        ],
      },
      {
        id: 'stop-2',
        name: 'St. Louis, MO',
        lat: 38.627,
        lng: -90.1994,
        days: [{id: 'day-2', activities: []}],
        ideas: [],
      },
    ],
    legs: [
      {
        id: 'leg-1',
        fromStopId: 'stop-1',
        toStopId: 'stop-2',
        mode: 'drive',
      },
    ],
    notes: '',
    links: [],
    photos: [],
    packingList: [],
    budget: {total: 0, expenses: []},
    documents: [],
    ...overrides,
  };
}

function createSampleBucketList(overrides: Partial<BucketList> = {}): BucketList {
  return {
    id: 'bl-1',
    name: 'Dream Destinations',
    color: '#d97706',
    items: [
      {
        id: 'b-1',
        name: 'Machu Picchu',
        lat: -13.1631,
        lng: -72.545,
        addedAt: new Date('2026-01-01T00:00:00.000Z'),
        visited: false,
        category: 'sight',
        priority: 'high',
        bestSeason: 'May–Sep',
        notes: 'Book permits early',
        url: 'https://example.com/machu-picchu',
      },
      {
        id: 'b-2',
        name: 'Santorini',
        lat: 36.3932,
        lng: 25.4615,
        addedAt: new Date('2026-01-02T00:00:00.000Z'),
        visited: true,
        priority: 'normal',
      },
    ],
    ...overrides,
  };
}

describe('MapComponent stop focus behavior', () => {
  let fixture: ComponentFixture<MapComponent>;
  let harness: MapComponentHarness;
  let fakeMap: FakeMap;
  let currentZoom: number;

  beforeEach(async () => {
    createdMarkers.length = 0;
    localStorage.clear();
    currentZoom = 5;
    fakeMap = {
      flyTo: vi.fn(),
      easeTo: vi.fn(),
      fitBounds: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      getZoom: vi.fn(() => currentZoom),
      getStyle: vi.fn(() => undefined),
      getSource: vi.fn(() => undefined),
      getLayer: vi.fn(() => undefined),
      isStyleLoaded: vi.fn(() => false),
      setLayoutProperty: vi.fn(),
      setPaintProperty: vi.fn(),
      setFilter: vi.fn(),
      addSource: vi.fn(),
      addLayer: vi.fn(),
      remove: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [MapComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MapComponent);
    harness = fixture.componentInstance as unknown as MapComponentHarness;
    vi.spyOn(harness, 'initMap').mockResolvedValue();
    harness.map = fakeMap;
    harness.maplibregl = {
      LngLatBounds: FakeLngLatBounds,
      Marker: FakeMarker,
      Popup: FakePopup,
    };

    fixture.componentRef.setInput('trips', [createSampleTrip()]);
    fixture.componentRef.setInput('focusedTripId', 'trip-1');
    fixture.componentRef.setInput('fitPadding', {
      topLeft: [428, 76],
      bottomRight: [60, 140],
    } satisfies MapFitPadding);
    harness.mapReady.set(true);
    fixture.detectChanges();

    fakeMap.fitBounds.mockClear();
    fakeMap.flyTo.mockClear();
    fakeMap.easeTo.mockClear();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('flies to DEFAULT_STOP_FOCUS_ZOOM (13) when focusedCoordinate omits zoom', () => {
    const coord: FocusedCoordinate = {
      lat: 39.9612,
      lng: -82.9988,
      seq: 1,
    };
    fixture.componentRef.setInput('focusedCoordinate', coord);
    fixture.detectChanges();

    expect(fakeMap.flyTo).toHaveBeenCalledTimes(1);
    expect(fakeMap.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [-82.9988, 39.9612],
        zoom: DEFAULT_STOP_FOCUS_ZOOM,
        duration: 700,
      }),
    );
    expect(DEFAULT_STOP_FOCUS_ZOOM).toBe(13);
  });

  it('respects explicit zoom and preserves deeper zoom when already zoomed in', () => {
    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.97189,
      lng: -83.00433,
      zoom: 14,
      seq: 1,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();

    expect(fakeMap.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: [-83.00433, 39.97189],
        zoom: 14,
      }),
    );

    currentZoom = 16;
    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.9612,
      lng: -82.9988,
      zoom: 13,
      seq: 2,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();

    expect(fakeMap.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: [-82.9988, 39.9612],
        zoom: 16,
      }),
    );
  });

  it('keeps stop zoomed in via easeTo when fitPadding changes after focusing a stop', () => {
    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.9612,
      lng: -82.9988,
      zoom: 13,
      seq: 1,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();

    fakeMap.fitBounds.mockClear();
    fakeMap.easeTo.mockClear();

    fixture.componentRef.setInput('fitPadding', {
      topLeft: [60, 76],
      bottomRight: [60, 140],
    } satisfies MapFitPadding);
    fixture.detectChanges();

    expect(fakeMap.fitBounds).not.toHaveBeenCalled();
    expect(fakeMap.easeTo).toHaveBeenCalledTimes(1);
    expect(fakeMap.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [-82.9988, 39.9612],
        zoom: 13,
        duration: 300,
      }),
    );

    // After manual zoom button interaction, padding adjustment preserves user camera
    harness.zoomIn();
    fakeMap.easeTo.mockClear();
    fixture.componentRef.setInput('fitPadding', {
      topLeft: [48, 84],
      bottomRight: [48, 92],
    } satisfies MapFitPadding);
    fixture.detectChanges();

    expect(fakeMap.fitBounds).not.toHaveBeenCalled();
    expect(fakeMap.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: 300,
      }),
    );
    expect(fakeMap.easeTo.mock.calls[0][0]).not.toHaveProperty('center');
    expect(fakeMap.easeTo.mock.calls[0][0]).not.toHaveProperty('zoom');
  });

  it('does not reset camera when toggling showActivityPins or updating trip metadata', () => {
    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.9612,
      lng: -82.9988,
      zoom: 13,
      seq: 1,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();
    fakeMap.fitBounds.mockClear();

    fixture.componentRef.setInput('showActivityPins', true);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    fixture.componentRef.setInput('trips', [
      createSampleTrip({notes: 'Updated notes only'}),
    ]);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();
  });

  it('clears coordinate focus and fits bounds when recenterView is called', () => {
    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.9612,
      lng: -82.9988,
      zoom: 13,
      seq: 1,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();
    fakeMap.fitBounds.mockClear();

    harness.recenterView();
    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(1);
    expect(fakeMap.fitBounds).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        absolutePadding: true,
      }),
    );

    // Subsequent fitPadding changes should now refit bounds as usual
    fakeMap.fitBounds.mockClear();
    fixture.componentRef.setInput('fitPadding', {
      topLeft: [60, 76],
      bottomRight: [60, 140],
    } satisfies MapFitPadding);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(1);
    expect(fakeMap.fitBounds).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        absolutePadding: true,
      }),
    );
  });

  it('preserves fitBounds on fitPadding changes when no coordinate is focused', () => {
    fixture.componentRef.setInput('fitPadding', {
      topLeft: [60, 76],
      bottomRight: [60, 140],
    } satisfies MapFitPadding);
    fixture.detectChanges();

    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(1);
    expect(fakeMap.fitBounds).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        absolutePadding: true,
      }),
    );
  });

  it('toggles tripocarto-map--targeting class and manages draft ghost pin marker', () => {
    const wrapper = fixture.nativeElement.querySelector(
      'div.relative.h-full.w-full',
    ) as HTMLDivElement;
    expect(wrapper.classList.contains('tripocarto-map--targeting')).toBe(false);

    fixture.componentRef.setInput('pinTargetingMode', true);
    fixture.detectChanges();
    expect(wrapper.classList.contains('tripocarto-map--targeting')).toBe(true);

    const draft: DraftPin = {lat: 35.68, lng: 139.76, label: 'Draft spot'};
    fixture.componentRef.setInput('draftPin', draft);
    fixture.detectChanges();
    const draftMarker = createdMarkers.find(m =>
      m.element?.classList.contains('tripocarto-draft-wrapper'),
    );
    expect(draftMarker).toBeDefined();
    expect(draftMarker?.lngLat).toEqual([139.76, 35.68]);
    expect(draftMarker?.removed).toBe(false);

    fixture.componentRef.setInput('draftPin', {
      lat: 35.69,
      lng: 139.77,
      label: 'Moved spot',
    });
    fixture.detectChanges();
    expect(draftMarker?.lngLat).toEqual([139.77, 35.69]);

    fixture.componentRef.setInput('draftPin', null);
    fixture.detectChanges();
    expect(draftMarker?.removed).toBe(true);
  });

  it('rebuilds hotel, activity, and idea markers when focusedTripId changes with same trips reference', () => {
    const trip1 = createSampleTrip({id: 'trip-1', name: 'Trip One'});
    const trip2 = createSampleTrip({
      id: 'trip-2',
      name: 'Trip Two',
      stops: [
        {
          id: 't2-stop-1',
          name: 'Kyoto',
          lat: 35.0116,
          lng: 135.7681,
          stay: {
            name: 'Kyoto Ryokan',
            lat: 35.014,
            lng: 135.774,
          },
          days: [
            {
              id: 't2-day-1',
              activities: [
                {
                  id: 't2-act-1',
                  title: 'Fushimi Inari',
                  category: 'sight',
                  place: {
                    name: 'Fushimi Inari Taisha',
                    lat: 34.9671,
                    lng: 135.7727,
                  },
                },
              ],
            },
          ],
          ideas: [
            {
              id: 't2-idea-1',
              title: 'Nishiki Market',
              category: 'food',
              place: {
                name: 'Nishiki Market',
                lat: 35.005,
                lng: 135.7649,
              },
            },
          ],
        },
      ],
      legs: [],
    });

    const sharedTrips = [trip1, trip2];
    fixture.componentRef.setInput('inTripDetailMode', true);
    fixture.componentRef.setInput('showActivityPins', true);
    fixture.componentRef.setInput('trips', sharedTrips);
    fixture.componentRef.setInput('focusedTripId', 'trip-1');
    fixture.detectChanges();

    const activeHotelTitles = () =>
      createdMarkers
        .filter(
          m => !m.removed && m.element?.classList.contains('tripocarto-hotel-wrapper'),
        )
        .map(m => m.element?.title);
    const activeActivityTitles = () =>
      createdMarkers
        .filter(
          m =>
            !m.removed &&
            m.element?.classList.contains('tripocarto-activity-wrapper'),
        )
        .map(m => m.element?.title);

    expect(activeHotelTitles()).toEqual(['Hotel LeVeque (Hotel)']);
    expect(activeActivityTitles()).toEqual([
      'Short North Stroll',
      'Franklin Park Conservatory',
    ]);

    // Switch focusedTripId while keeping the exact same trips array reference
    fixture.componentRef.setInput('focusedTripId', 'trip-2');
    fixture.detectChanges();

    expect(activeHotelTitles()).toEqual(['Kyoto Ryokan (Hotel)']);
    expect(activeActivityTitles()).toEqual(['Fushimi Inari', 'Nishiki Market']);
  });

  it('closes basemap style menu and prevents default on Escape while ignoring already-prevented events', () => {
    const toggleBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-style-menu] button',
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();
    toggleBtn!.click();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-style-menu] [role="group"]',
      ),
    ).not.toBeNull();

    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-style-menu] [role="group"]',
      ),
    ).not.toBeNull();

    const activeEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(activeEscape);
    fixture.detectChanges();
    expect(activeEscape.defaultPrevented).toBe(true);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-style-menu] [role="group"]',
      ),
    ).toBeNull();

    const idleEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(idleEscape);
    expect(idleEscape.defaultPrevented).toBe(false);
  });

  it('redraws hotel markers and routes without calling fitBounds when stop stay or RouteLeg mode changes while zoomed in', () => {
    fixture.componentRef.setInput('inTripDetailMode', true);
    fixture.componentRef.setInput('showActivityPins', true);
    fixture.detectChanges();

    fixture.componentRef.setInput('focusedCoordinate', {
      lat: 39.9612,
      lng: -82.9988,
      zoom: 14,
      seq: 1,
    } satisfies FocusedCoordinate);
    fixture.detectChanges();

    const syncRouteLayersSpy = vi.spyOn(
      fixture.componentInstance as unknown as {syncRouteLayers: () => void},
      'syncRouteLayers',
    );
    const updateFocusSpy = vi.spyOn(
      fixture.componentInstance as unknown as {updateFocus: () => void},
      'updateFocus',
    );
    fakeMap.fitBounds.mockClear();
    fakeMap.easeTo.mockClear();

    const activeHotelTitles = () =>
      createdMarkers
        .filter(
          m =>
            !m.removed &&
            m.element?.classList.contains('tripocarto-hotel-wrapper'),
        )
        .map(m => m.element?.title);

    // 1. Update stop hotel stay
    const stayUpdated = createSampleTrip();
    stayUpdated.stops[0].stay = {
      name: 'New Boutique Hotel',
      lat: 39.968,
      lng: -83.005,
    };
    fixture.componentRef.setInput('trips', [stayUpdated]);
    fixture.detectChanges();

    expect(activeHotelTitles()).toEqual(['New Boutique Hotel (Hotel)']);
    expect(syncRouteLayersSpy).toHaveBeenCalledTimes(1);
    expect(updateFocusSpy).not.toHaveBeenCalled();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    // 2. Clear stop hotel stay and change RouteLeg mode
    const legAndStayCleared = createSampleTrip();
    legAndStayCleared.stops[0].stay = undefined;
    legAndStayCleared.legs[0].mode = 'flight';
    fixture.componentRef.setInput('trips', [legAndStayCleared]);
    fixture.detectChanges();

    expect(activeHotelTitles()).toEqual([]);
    expect(syncRouteLayersSpy).toHaveBeenCalledTimes(2);
    expect(updateFocusSpy).not.toHaveBeenCalled();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    // 3. Subsequent fitPadding change still eases focused coordinate instead of refitting bounds
    fixture.componentRef.setInput('fitPadding', {
      topLeft: [60, 76],
      bottomRight: [60, 140],
    } satisfies MapFitPadding);
    fixture.detectChanges();

    expect(updateFocusSpy).not.toHaveBeenCalled();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();
    expect(fakeMap.easeTo).toHaveBeenCalledTimes(1);
  });

  it('renders distinct star bucket pins, toggles highlight without recreating markers, and avoids dimming when a trip is focused', () => {
    fixture.componentRef.setInput('bucketLists', [createSampleBucketList()]);
    fixture.detectChanges();

    const bucketMarkers = createdMarkers.filter(
      m => !m.removed && m.element?.classList.contains('tripocarto-bucket-wrapper'),
    );
    expect(bucketMarkers.length).toBe(2);

    const unvisitedPin = bucketMarkers[0].element?.querySelector(
      '.tripocarto-bucket-pin',
    ) as HTMLDivElement;
    const visitedPin = bucketMarkers[1].element?.querySelector(
      '.tripocarto-bucket-pin',
    ) as HTMLDivElement;
    expect(unvisitedPin).not.toBeNull();
    expect(unvisitedPin.style.getPropertyValue('--bucket-color')).toBe('#d97706');
    expect(unvisitedPin.textContent).toContain('star');
    expect(unvisitedPin.classList.contains('tripocarto-bucket-pin--visited')).toBe(
      false,
    );
    expect(unvisitedPin.classList.contains('tripocarto-marker-dot--dimmed')).toBe(
      false,
    );
    expect(unvisitedPin.querySelector('.tripocarto-bucket-check')).toBeNull();

    expect(visitedPin.classList.contains('tripocarto-bucket-pin--visited')).toBe(
      true,
    );
    expect(visitedPin.querySelector('.tripocarto-bucket-check')).not.toBeNull();

    const markerCountBefore = createdMarkers.length;
    fixture.componentRef.setInput('highlightedBucketItemKey', 'bl-1:b-1');
    fixture.detectChanges();

    expect(createdMarkers.length).toBe(markerCountBefore);
    expect(bucketMarkers[0].removed).toBe(false);
    expect(
      unvisitedPin.classList.contains('tripocarto-bucket-pin--highlighted'),
    ).toBe(true);
    expect(
      visitedPin.classList.contains('tripocarto-bucket-pin--highlighted'),
    ).toBe(false);

    fixture.componentRef.setInput('highlightedBucketItemKey', null);
    fixture.detectChanges();
    expect(createdMarkers.length).toBe(markerCountBefore);
    expect(
      unvisitedPin.classList.contains('tripocarto-bucket-pin--highlighted'),
    ).toBe(false);
  });

  it('does not call fitBounds when bucketLists changes while trips is non-empty, and frames bucket pins when trips is empty', () => {
    fakeMap.fitBounds.mockClear();

    fixture.componentRef.setInput('bucketLists', [createSampleBucketList()]);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    const toggled = createSampleBucketList();
    toggled.items[0].visited = true;
    fixture.componentRef.setInput('bucketLists', [toggled]);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    // Hiding list while trips exist still does not refit camera
    fixture.componentRef.setInput('bucketLists', []);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();

    // Switching to a 0-trip Atlas frames visible bucket pins on item add/move, not on visited toggle
    fixture.componentRef.setInput('trips', []);
    fixture.componentRef.setInput('focusedTripId', null);
    fixture.detectChanges();
    fakeMap.fitBounds.mockClear();

    const atlasList = createSampleBucketList();
    fixture.componentRef.setInput('bucketLists', [atlasList]);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(1);

    fakeMap.fitBounds.mockClear();
    const atlasVisited = createSampleBucketList();
    atlasVisited.items[0].visited = true;
    fixture.componentRef.setInput('bucketLists', [atlasVisited]);
    fixture.detectChanges();
    expect(fakeMap.fitBounds).not.toHaveBeenCalled();
  });

  it('binds Atlas and In-Trip bucket popup actions and removes popup before emitting', () => {
    const events: string[] = [];
    const selectedRefs: BucketItemRef[] = [];
    const toggledRefs: BucketItemRef[] = [];
    const promoted: BucketItemPromoteEvent[] = [];

    fixture.componentInstance.bucketItemSelect.subscribe(ref => {
      events.push('emit:select');
      selectedRefs.push(ref);
    });
    fixture.componentInstance.bucketItemToggleVisited.subscribe(ref => {
      events.push('emit:toggle');
      toggledRefs.push(ref);
    });
    fixture.componentInstance.bucketItemPromote.subscribe(ev => {
      events.push(`emit:promote:${ev.action}`);
      promoted.push(ev);
    });

    // Atlas mode
    fixture.componentRef.setInput('bucketLists', [createSampleBucketList()]);
    fixture.detectChanges();
    let bucketMarker = createdMarkers.find(
      m => !m.removed && m.element?.classList.contains('tripocarto-bucket-wrapper'),
    )!;
    let popup = bucketMarker.popup!;
    const origRemove = popup.remove.bind(popup);
    vi.spyOn(popup, 'remove').mockImplementation(() => {
      events.push('remove');
      origRemove();
    });
    popup.trigger('open');
    (popup.getElement()!.querySelector('.js-bucket-toggle-visited') as HTMLButtonElement).click();
    expect(events).toEqual(['remove', 'emit:toggle']);
    expect(toggledRefs).toEqual([{listId: 'bl-1', itemId: 'b-1'}]);

    events.length = 0;
    (popup.getElement()!.querySelector('.js-bucket-view-in-list') as HTMLButtonElement).click();
    expect(events).toEqual(['remove', 'emit:select']);
    expect(selectedRefs).toEqual([{listId: 'bl-1', itemId: 'b-1'}]);

    events.length = 0;
    (popup.getElement()!.querySelector('.js-bucket-promote') as HTMLButtonElement).click();
    expect(events).toEqual(['remove', 'emit:promote:new-trip']);
    expect(promoted).toEqual([
      {listId: 'bl-1', itemId: 'b-1', action: 'new-trip'},
    ]);

    // In-Trip mode with a bucket item near stop-2 (St. Louis)
    const nearbyList = createSampleBucketList({
      items: [
        {
          id: 'b-near',
          name: 'Gateway Arch Café',
          lat: 38.6247,
          lng: -90.1848,
          addedAt: new Date('2026-01-03T00:00:00.000Z'),
        },
      ],
    });
    events.length = 0;
    promoted.length = 0;
    fixture.componentRef.setInput('inTripDetailMode', true);
    fixture.componentRef.setInput('bucketLists', [nearbyList]);
    fixture.detectChanges();

    bucketMarker = createdMarkers.find(
      m => !m.removed && m.element?.classList.contains('tripocarto-bucket-wrapper'),
    )!;
    popup = bucketMarker.popup!;
    const origDetailRemove = popup.remove.bind(popup);
    vi.spyOn(popup, 'remove').mockImplementation(() => {
      events.push('remove');
      origDetailRemove();
    });
    popup.trigger('open');
    expect(popup.html).toContain('St. Louis, MO');

    (popup.getElement()!.querySelector('.js-bucket-add-stop') as HTMLButtonElement).click();
    expect(events).toEqual(['remove', 'emit:promote:add-stop']);

    events.length = 0;
    (popup.getElement()!.querySelector('.js-bucket-add-idea') as HTMLButtonElement).click();
    expect(events).toEqual(['remove', 'emit:promote:add-idea']);
    expect(promoted[1]).toEqual({
      listId: 'bl-1',
      itemId: 'b-near',
      action: 'add-idea',
      stopId: 'stop-2',
    });
  });

  it('renders Wishlist country legend dot only when wishlistCountryCodes is non-empty', () => {
    fixture.componentRef.setInput('showCountryOverlay', true);
    fixture.componentRef.setInput('visitedCountryCodes', ['US']);
    fixture.componentRef.setInput('plannedCountryCodes', ['JP']);
    fixture.componentRef.setInput('wishlistCountryCodes', []);
    fixture.detectChanges();

    const legendEl = fixture.nativeElement.querySelector(
      '[data-map-controls]',
    ) as HTMLElement;
    expect(legendEl.textContent).not.toContain('Wishlist');

    fixture.componentRef.setInput('wishlistCountryCodes', ['PE', 'GR']);
    fixture.detectChanges();
    expect(legendEl.textContent).toContain('Wishlist 2');
    expect(legendEl.querySelector('.bg-amber-600')).not.toBeNull();
  });
});

describe('map-popups and buildLocationsSignature (v3)', () => {
  let i18n: I18nService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    i18n = TestBed.inject(I18nService);
  });

  it('buildTripPopupHtml renders View Trip link in dashboard mode and escapes HTML', () => {
    const trip = createSampleTrip({
      name: 'Trip <script>alert(1)</script>',
      description: 'Desc "quoted"',
    });
    const stopSchedule = deriveTripSchedule(trip).stops[0];

    const html = buildTripPopupHtml(trip, stopSchedule, '', i18n, false);
    expect(html).toContain('js-view-trip-link');
    expect(html).not.toContain('js-focus-stop-in-rail');
    expect(html).not.toContain('js-add-stop-activity');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Desc &quot;quoted&quot;');
  });

  it('buildTripPopupHtml renders in-trip stop summary, hotel, counts, and action buttons', () => {
    const trip = createSampleTrip();
    trip.stops[0].stay = {
      name: 'Hotel <IMG src=x onerror=alert(1)>',
      lat: 39.9625,
      lng: -83.0031,
    };
    const stopSchedule = deriveTripSchedule(trip).stops[0];

    const html = buildTripPopupHtml(trip, stopSchedule, '', i18n, true);
    expect(html).not.toContain('js-view-trip-link');
    expect(html).toContain('js-focus-stop-in-rail');
    expect(html).toContain('js-add-stop-activity');
    expect(html).toContain('dark:text-indigo-400');
    expect(html).toContain('Hotel &lt;IMG src=x onerror=alert(1)&gt;');
    expect(html).toContain('1 night');
    expect(html).toContain('1 activity');
    expect(html).toContain('1 idea');
    expect(html).toContain('View in Journey');
    expect(html).toContain('Add activity here');
  });

  it('buildActivityPopupHtml renders day activity metadata and jump button', () => {
    const trip = createSampleTrip();
    const stop = trip.stops[0];
    const act = stop.days[0].activities[0];
    const pin: ActivityPinItem = {
      activity: {
        ...act,
        title: 'Museum <b>Tour</b>',
        notes: 'Bring <id>',
        place: act.place!,
      },
      activityId: act.id,
      containerKind: 'day',
      containerId: 'day-1',
      category: 'sight',
      dayId: 'day-1',
      dayDate: '2027-06-10',
      dayNumber: 1,
      orderInDay: 1,
      parentStop: stop,
      anchorCoord: stop.stay!,
      spokeAnchor: stop.stay!,
      tripId: trip.id,
      color: '#d95d39',
    };

    const html = buildActivityPopupHtml(pin, i18n);
    expect(html).toContain('tripocarto-popup-cat--sight');
    expect(html).toContain('tripocarto-popup-cat-badge');
    expect(html).toContain('tripocarto-popup-cat-icon');
    expect(html).not.toMatch(/(?:^|[;\s"])color:\s*#d95d39/i);
    expect(html).toContain('Day 1');
    expect(html).toContain('Sight');
    expect(html).toContain('10:00');
    expect(html).toContain('1h 30m');
    expect(html).toContain('Museum &lt;b&gt;Tour&lt;/b&gt;');
    expect(html).toContain('Bring &lt;id&gt;');
    expect(html).toContain('Short North Arts District');
    expect(html).toContain('js-jump-to-activity');
    expect(html).toContain('View in itinerary');
  });

  it('buildActivityPopupHtml renders idea badge for unscheduled stop ideas', () => {
    const trip = createSampleTrip();
    const stop = trip.stops[0];
    const idea = stop.ideas[0];
    const pin: ActivityPinItem = {
      activity: {...idea, place: idea.place!},
      activityId: idea.id,
      containerKind: 'ideas',
      containerId: stop.id,
      category: 'food',
      dayId: null,
      dayDate: null,
      dayNumber: null,
      orderInDay: null,
      parentStop: stop,
      anchorCoord: stop.stay!,
      spokeAnchor: stop.stay!,
      tripId: trip.id,
      color: '#d95d39',
    };

    const html = buildActivityPopupHtml(pin, i18n);
    expect(html).toContain('tripocarto-popup-cat--food');
    expect(html).toContain('tripocarto-popup-idea-badge');
    expect(html).toContain('tripocarto-popup-cat-badge');
    expect(html).not.toContain('border-color: #d97706');
    expect(html).toContain('Idea');
    expect(html).toContain('Food');
    expect(html).not.toContain('Day 1');
    expect(html).toContain('js-jump-to-activity');
  });

  it('buildHotelPopupHtml renders hotel badge, address, stop name, and escapes HTML', () => {
    const trip = createSampleTrip();
    trip.stops[0].stay = {
      name: 'Grand & Co <Hotel>',
      lat: 39.9625,
      lng: -83.0031,
      address: '1 Main St "Suite A"',
    };

    const html = buildHotelPopupHtml(trip.stops[0], i18n);
    expect(html).toContain('Hotel');
    expect(html).toContain('Grand &amp; Co &lt;Hotel&gt;');
    expect(html).toContain('1 Main St &quot;Suite A&quot;');
    expect(html).toContain('Columbus, OH');
  });

  it('buildBucketPopupHtml renders Atlas actions, rich metadata, and linked trip chip', () => {
    const list = createSampleBucketList();
    const item = list.items[0];
    const html = buildBucketPopupHtml(list, item, i18n, {
      inTripDetailMode: false,
      linkedTripName: 'Andes Adventure',
    });

    expect(html).toContain('Machu Picchu');
    expect(html).toContain('Dream Destinations');
    expect(html).toContain('Sight');
    expect(html).toContain('High');
    expect(html).toContain('May–Sep');
    expect(html).toContain('Book permits early');
    expect(html).toContain('href="https://example.com/machu-picchu"');
    expect(html).toContain('In Andes Adventure');
    expect(html).toContain('js-bucket-toggle-visited');
    expect(html).toContain('Mark visited');
    expect(html).toContain('js-bucket-view-in-list');
    expect(html).toContain('View in list');
    expect(html).toContain('js-bucket-promote');
    expect(html).toContain('Plan trip');
    expect(html).toContain('Wikipedia');
    expect(html).toContain('dark:hover:text-[#f28564]');
    expect(html).not.toContain('js-bucket-add-stop');
    expect(html).not.toContain('js-bucket-add-idea');

    const visitedHtml = buildBucketPopupHtml(list, list.items[1], i18n);
    expect(visitedHtml).toContain('Visited');
    expect(visitedHtml).toContain('js-bucket-toggle-visited');
  });

  it('buildBucketPopupHtml renders In-Trip actions and escapes XSS/javascript URLs', () => {
    const list = createSampleBucketList({name: 'List <script>x</script>'});
    const xssItem = {
      ...list.items[0],
      name: 'Spot <script>alert(1)</script>',
      notes: 'Tip <img src=x onerror=alert(2)>',
      bestSeason: 'Fall <b>2027</b>',
      url: 'javascript:alert(3)',
    };

    const html = buildBucketPopupHtml(list, xssItem, i18n, {
      inTripDetailMode: true,
      nearestStopId: 'stop-2',
      nearestStopName: 'Kyoto <script>y</script>',
    });

    expect(html).toContain('js-bucket-add-stop');
    expect(html).toContain('+ Add as Stop');
    expect(html).toContain('js-bucket-add-idea');
    expect(html).toContain('Ideas');
    expect(html).toContain('Wikipedia');
    expect(html).toContain('dark:hover:text-[#f28564]');
    expect(html).not.toContain('js-bucket-toggle-visited');
    expect(html).not.toContain('js-bucket-view-in-list');
    expect(html).not.toContain('js-bucket-promote');

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(html).toContain('Fall &lt;b&gt;2027&lt;/b&gt;');
    expect(html).toContain('Kyoto &lt;script&gt;y&lt;/script&gt;');

    const noStopHtml = buildBucketPopupHtml(list, xssItem, i18n, {
      inTripDetailMode: true,
    });
    expect(noStopHtml).toContain('js-bucket-add-stop');
    expect(noStopHtml).not.toContain('js-bucket-add-idea');
  });

  it('buildLocationsSignature hashes stop coords, order, stay coords, leg modes, and bucket metadata', () => {
    const base = createSampleTrip();
    const baseBucket = createSampleBucketList();
    const baseSig = buildLocationsSignature([base], [baseBucket]);

    // Non-route metadata change keeps signature identical
    const notesChanged = createSampleTrip({notes: 'Different notes'});
    expect(buildLocationsSignature([notesChanged], [baseBucket])).toBe(baseSig);

    // Stay coordinate change invalidates signature
    const stayMoved = createSampleTrip();
    stayMoved.stops[0].stay = {
      ...stayMoved.stops[0].stay!,
      lat: 39.99,
    };
    expect(buildLocationsSignature([stayMoved], [baseBucket])).not.toBe(baseSig);

    // Leg mode change invalidates signature
    const legChanged = createSampleTrip();
    legChanged.legs[0].mode = 'flight';
    expect(buildLocationsSignature([legChanged], [baseBucket])).not.toBe(baseSig);

    // Stop reorder invalidates signature
    const reordered = createSampleTrip();
    reordered.stops = [reordered.stops[1], reordered.stops[0]];
    expect(buildLocationsSignature([reordered], [baseBucket])).not.toBe(baseSig);

    // Bucket visited, priority, and list color invalidate signature
    const visitedChanged = createSampleBucketList();
    visitedChanged.items[0].visited = true;
    expect(buildLocationsSignature([base], [visitedChanged])).not.toBe(baseSig);

    const priorityChanged = createSampleBucketList();
    priorityChanged.items[0].priority = 'someday';
    expect(buildLocationsSignature([base], [priorityChanged])).not.toBe(baseSig);

    const colorChanged = createSampleBucketList({color: '#0d9488'});
    expect(buildLocationsSignature([base], [colorChanged])).not.toBe(baseSig);
  });

  it('buildCameraStopsSignature ignores bucketLists when trips is non-empty and tracks bucket coords when trips is empty', () => {
    const base = createSampleTrip();
    const baseBucket = createSampleBucketList();
    const baseSig = buildCameraStopsSignature([base], [baseBucket]);

    const stayMoved = createSampleTrip();
    stayMoved.stops[0].stay = {
      ...stayMoved.stops[0].stay!,
      lat: 39.99,
    };
    expect(buildCameraStopsSignature([stayMoved], [baseBucket])).toBe(baseSig);

    const legChanged = createSampleTrip();
    legChanged.legs[0].mode = 'flight';
    expect(buildCameraStopsSignature([legChanged], [baseBucket])).toBe(baseSig);

    // Bucket edits are ignored while trips is non-empty
    const bucketMoved = createSampleBucketList();
    bucketMoved.items[0].lat = 50.0;
    expect(buildCameraStopsSignature([base], [bucketMoved])).toBe(baseSig);
    expect(buildCameraStopsSignature([base], [])).toBe(baseSig);

    const stopMoved = createSampleTrip();
    stopMoved.stops[0].lat = 40.0;
    expect(buildCameraStopsSignature([stopMoved], [baseBucket])).not.toBe(baseSig);

    const reordered = createSampleTrip();
    reordered.stops = [reordered.stops[1], reordered.stops[0]];
    expect(buildCameraStopsSignature([reordered], [baseBucket])).not.toBe(baseSig);

    // When trips is empty, bucket coords and order are tracked (while visited/priority/color stay ignored)
    const emptyBase = buildCameraStopsSignature([], [baseBucket]);
    expect(buildCameraStopsSignature([], [bucketMoved])).not.toBe(emptyBase);

    const bucketReordered = createSampleBucketList();
    bucketReordered.items = [bucketReordered.items[1], bucketReordered.items[0]];
    expect(buildCameraStopsSignature([], [bucketReordered])).not.toBe(emptyBase);

    const bucketMetaOnly = createSampleBucketList({color: '#0d9488'});
    bucketMetaOnly.items[0].visited = true;
    bucketMetaOnly.items[0].priority = 'someday';
    expect(buildCameraStopsSignature([], [bucketMetaOnly])).toBe(emptyBase);
  });
});

describe('renderCountryOverlayOnMap 3-tier overlay', () => {
  function createOverlayMap() {
    const layers = new Set<string>();
    const sources = new Set<string>();
    return {
      getStyle: vi.fn(() => ({layers: []})),
      getSource: vi.fn((id: string) => (sources.has(id) ? {} : undefined)),
      getLayer: vi.fn((id: string) => (layers.has(id) ? {} : undefined)),
      addSource: vi.fn((id: string) => {
        sources.add(id);
      }),
      addLayer: vi.fn((spec: {id: string}) => {
        layers.add(spec.id);
      }),
      setFilter: vi.fn(),
      setPaintProperty: vi.fn(),
      setLayoutProperty: vi.fn(),
    };
  }

  it('applies 3-tier priority expression visited > planned > wishlist in light and dark mode', () => {
    const map = createOverlayMap();
    const data = {type: 'FeatureCollection', features: []};

    renderCountryOverlayOnMap(
      map as unknown as Parameters<typeof renderCountryOverlayOnMap>[0],
      data,
      ['US'],
      ['JP', 'US'],
      ['PE', 'JP'],
      false,
    );

    expect(map.setFilter).toHaveBeenCalledWith(COUNTRIES_FILL_LAYER_ID, [
      'in',
      ['get', 'iso_a2'],
      ['literal', ['US', 'JP', 'PE']],
    ]);
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'fill-color',
      [
        'case',
        ['in', ['get', 'iso_a2'], ['literal', ['US']]],
        '#0d9488',
        ['in', ['get', 'iso_a2'], ['literal', ['JP', 'US']]],
        '#d95d39',
        '#d97706',
      ],
    );
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'fill-opacity',
      [
        'case',
        ['in', ['get', 'iso_a2'], ['literal', ['US']]],
        0.24,
        ['in', ['get', 'iso_a2'], ['literal', ['JP', 'US']]],
        0.2,
        0.15,
      ],
    );
    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'visibility',
      'visible',
    );
    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      COUNTRIES_OUTLINE_LAYER_ID,
      'visibility',
      'visible',
    );

    map.setPaintProperty.mockClear();
    renderCountryOverlayOnMap(
      map as unknown as Parameters<typeof renderCountryOverlayOnMap>[0],
      data,
      ['US'],
      ['JP'],
      ['PE'],
      true,
    );
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'fill-color',
      [
        'case',
        ['in', ['get', 'iso_a2'], ['literal', ['US']]],
        '#14b8a6',
        ['in', ['get', 'iso_a2'], ['literal', ['JP']]],
        '#e06a46',
        '#f59e0b',
      ],
    );
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'fill-opacity',
      [
        'case',
        ['in', ['get', 'iso_a2'], ['literal', ['US']]],
        0.3,
        ['in', ['get', 'iso_a2'], ['literal', ['JP']]],
        0.26,
        0.22,
      ],
    );
  });

  it('hides overlay when visited, planned, and wishlist are all empty', () => {
    const map = createOverlayMap();
    const data = {type: 'FeatureCollection', features: []};

    renderCountryOverlayOnMap(
      map as unknown as Parameters<typeof renderCountryOverlayOnMap>[0],
      data,
      [],
      [],
      [],
      false,
    );

    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      COUNTRIES_FILL_LAYER_ID,
      'visibility',
      'none',
    );
    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      COUNTRIES_OUTLINE_LAYER_ID,
      'visibility',
      'none',
    );
  });
});
