import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {Component, input, output} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {provideRouter} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {Trip} from '../../core/models/trip.model';
import {I18nService} from '../../core/services/i18n.service';
import {TripService} from '../../core/services/trip.service';
import {TripDetailsComponent} from './trip-details.component';

@Component({
  selector: 'app-map',
  template: '',
})
class StubMapComponent {
  readonly trips = input<Trip[]>([]);
  readonly focusedTripId = input<string | null>(null);
  readonly fitPadding = input<MapFitPadding>({
    topLeft: [50, 50],
    bottomRight: [50, 50],
  });
  readonly focusedCoordinate = input<FocusedCoordinate | null>(null);
  readonly highlightedLocationIds = input<string[]>([]);
  readonly showActivityPins = input<boolean>(false);
  readonly activeItineraryDayId = input<string | null>(null);
  readonly hintText = input<string | null>(null);
  readonly mapClick = output<{lat: number; lng: number}>();
}

describe('TripDetailsComponent stop focus zoom', () => {
  let fixture: ComponentFixture<TripDetailsComponent>;
  let tripService: TripService;
  let tripId: string;
  let stopLat: number;
  let stopLng: number;
  let venueLat: number;
  let venueLng: number;

  beforeEach(async () => {
    localStorage.clear();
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

    const created = tripService.addTrip({
      name: 'Midwest Test Trip',
      description: 'Testing stop zoom',
      status: 'planned',
      startDate: '2026-12-27',
      endDate: '2026-12-28',
      color: '#d95d39',
      locations: [],
      notes: '',
      links: [],
      photos: [],
    });
    tripId = created.id;

    stopLat = 39.9612;
    stopLng = -82.9988;
    venueLat = 39.97189;
    venueLng = -83.00433;

    tripService.addLocation(tripId, {
      name: 'Columbus, OH',
      lat: stopLat,
      lng: stopLng,
      order: 0,
    });
    const stopId = tripService.getTrip(tripId)!.locations[0].id;

    tripService.addItineraryDay(tripId, '2026-12-27');
    const dayId = tripService.getTrip(tripId)!.itinerary![0].id;
    tripService.addItineraryActivity(tripId, dayId, {
      time: '16:00',
      title: 'North Market Downtown',
      locationId: stopId,
      placeName: 'North Market Downtown, Columbus, OH',
      lat: venueLat,
      lng: venueLng,
    });

    fixture = TestBed.createComponent(TripDetailsComponent);
    fixture.componentRef.setInput('id', tripId);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  it('zooms closely for timeline stop, itinerary linked stop, and venue pin while keeping mapTrips stable', () => {
    const stubMap = fixture.debugElement.query(By.directive(StubMapComponent))
      .componentInstance as StubMapComponent;
    const initialTripsRef = stubMap.trips();
    const el = fixture.nativeElement as HTMLElement;

    // 1. Click stop in Route Timeline
    const timelineStopBtn = el.querySelector(
      'button[title="Focus Columbus, OH on map"]',
    ) as HTMLButtonElement | null;
    expect(timelineStopBtn).not.toBeNull();
    timelineStopBtn!.click();
    fixture.detectChanges();

    expect(stubMap.focusedCoordinate()).toEqual({
      lat: stopLat,
      lng: stopLng,
      zoom: 13,
      seq: 1,
    });
    expect(stubMap.trips()).toBe(initialTripsRef);

    // 2. Open Itinerary drawer and click linked stop pill
    fixture.componentInstance.activeTab.set('itinerary');
    fixture.componentInstance.isTabsExpanded.set(true);
    fixture.detectChanges();
    expect(stubMap.trips()).toBe(initialTripsRef);

    const focusStopButtons = Array.from(
      el.querySelectorAll('button[title="Focus Columbus, OH on map"]'),
    ) as HTMLButtonElement[];
    expect(focusStopButtons.length).toBeGreaterThanOrEqual(2);
    const itineraryLinkedStopBtn = focusStopButtons[focusStopButtons.length - 1];
    itineraryLinkedStopBtn.click();
    fixture.detectChanges();

    expect(stubMap.focusedCoordinate()).toEqual({
      lat: stopLat,
      lng: stopLng,
      zoom: 13,
      seq: 2,
    });
    expect(stubMap.trips()).toBe(initialTripsRef);

    // 3. Click venue pin pill in Itinerary
    fixture.componentInstance.activeTab.set('itinerary');
    fixture.componentInstance.isTabsExpanded.set(true);
    fixture.detectChanges();
    const venueBtn = el.querySelector(
      'button[title="Focus North Market Downtown, Columbus, OH on map"]',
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
});
