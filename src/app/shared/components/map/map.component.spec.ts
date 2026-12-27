import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {type WritableSignal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Trip} from '../../../core/models/trip.model';
import {
  DEFAULT_STOP_FOCUS_ZOOM,
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from './map.component';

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
  setHTML(): this {
    return this;
  }

  on(): this {
    return this;
  }

  isOpen(): boolean {
    return false;
  }
}

class FakeMarker {
  setLngLat(): this {
    return this;
  }

  setPopup(): this {
    return this;
  }

  addTo(): this {
    return this;
  }

  remove(): void {
    // No-op for unit tests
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
    color: '#d95d39',
    locations: [
      {
        id: 'stop-1',
        name: 'Columbus, OH',
        lat: 39.9612,
        lng: -82.9988,
        order: 0,
      },
      {
        id: 'stop-2',
        name: 'St. Louis, MO',
        lat: 38.627,
        lng: -90.1994,
        order: 1,
      },
    ],
    notes: '',
    links: [],
    photos: [],
    itinerary: [],
    ...overrides,
  };
}

describe('MapComponent stop focus behavior', () => {
  let fixture: ComponentFixture<MapComponent>;
  let harness: MapComponentHarness;
  let fakeMap: FakeMap;
  let currentZoom: number;

  beforeEach(async () => {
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
});
