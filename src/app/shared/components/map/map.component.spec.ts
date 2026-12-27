import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {type WritableSignal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Trip} from '../../../core/models/trip.model';
import {I18nService} from '../../../core/services/i18n.service';
import {ActivityPinItem} from '../../../core/utils/activity-map.utils';
import {deriveTripSchedule} from '../../../core/utils/trip-schedule.utils';
import {
  buildActivityPopupHtml,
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
  getStyle: ReturnType<typeof vi.fn<() => undefined>>;
  getSource: ReturnType<typeof vi.fn<() => undefined>>;
  getLayer: ReturnType<typeof vi.fn<() => undefined>>;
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

  setHTML(html: string): this {
    this.html = html;
    return this;
  }

  on(): this {
    return this;
  }

  isOpen(): boolean {
    return false;
  }
}

const createdMarkers: FakeMarker[] = [];

class FakeMarker {
  element?: HTMLElement;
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

  setPopup(): this {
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

  it('buildLocationsSignature hashes stop coords, order, stay coords, and leg modes', () => {
    const base = createSampleTrip();
    const baseSig = buildLocationsSignature([base], []);

    // Non-route metadata change keeps signature identical
    const notesChanged = createSampleTrip({notes: 'Different notes'});
    expect(buildLocationsSignature([notesChanged], [])).toBe(baseSig);

    // Stay coordinate change invalidates signature
    const stayMoved = createSampleTrip();
    stayMoved.stops[0].stay = {
      ...stayMoved.stops[0].stay!,
      lat: 39.99,
    };
    expect(buildLocationsSignature([stayMoved], [])).not.toBe(baseSig);

    // Leg mode change invalidates signature
    const legChanged = createSampleTrip();
    legChanged.legs[0].mode = 'flight';
    expect(buildLocationsSignature([legChanged], [])).not.toBe(baseSig);

    // Stop reorder invalidates signature
    const reordered = createSampleTrip();
    reordered.stops = [reordered.stops[1], reordered.stops[0]];
    expect(buildLocationsSignature([reordered], [])).not.toBe(baseSig);
  });

  it('buildCameraStopsSignature ignores stay and leg mode edits while invalidating on stop or bucket coords and order', () => {
    const base = createSampleTrip();
    const baseSig = buildCameraStopsSignature([base], []);

    const stayMoved = createSampleTrip();
    stayMoved.stops[0].stay = {
      ...stayMoved.stops[0].stay!,
      lat: 39.99,
    };
    expect(buildCameraStopsSignature([stayMoved], [])).toBe(baseSig);

    const legChanged = createSampleTrip();
    legChanged.legs[0].mode = 'flight';
    expect(buildCameraStopsSignature([legChanged], [])).toBe(baseSig);

    const stopMoved = createSampleTrip();
    stopMoved.stops[0].lat = 40.0;
    expect(buildCameraStopsSignature([stopMoved], [])).not.toBe(baseSig);

    const reordered = createSampleTrip();
    reordered.stops = [reordered.stops[1], reordered.stops[0]];
    expect(buildCameraStopsSignature([reordered], [])).not.toBe(baseSig);
  });
});
