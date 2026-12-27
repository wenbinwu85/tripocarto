import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Trip} from '../../../core/models/trip.model';
import {I18nService} from '../../../core/services/i18n.service';
import {TripService} from '../../../core/services/trip.service';
import {PACKING_PRESET_SPECS} from '../../../core/utils/trip-presets';
import {TripFormModalComponent} from './trip-form-modal.component';

describe('TripFormModalComponent', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TripFormModalComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('flags invalid date ranges when endDate is earlier than startDate', () => {
    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.detectChanges();

    const form = fixture.componentInstance.tripForm;
    form.patchValue({
      name: 'Spain',
      startDate: '2027-05-10',
      endDate: '2027-05-05',
    });

    expect(form.hasError('dateRangeInvalid')).toBe(true);
    expect(form.invalid).toBe(true);

    form.patchValue({endDate: '2027-05-15'});
    expect(form.hasError('dateRangeInvalid')).toBe(false);
    expect(form.valid).toBe(true);
  });

  it('rejects whitespace-only trip names', () => {
    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.detectChanges();

    const form = fixture.componentInstance.tripForm;
    form.patchValue({name: '   '});
    expect(form.controls.name.invalid).toBe(true);
  });

  it('suggests switching to Past status when end date is in the past', () => {
    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.detectChanges();

    fixture.componentInstance.tripForm.patchValue({
      name: 'Past Holiday',
      startDate: '2020-01-01',
      endDate: '2020-01-05',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('These dates have already passed.');

    const switchBtn = Array.from(el.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Switch to Past'),
    );
    expect(switchBtn).toBeDefined();
    switchBtn?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.tripForm.controls.status.value).toBe(
      'past',
    );
    expect(el.textContent).not.toContain('These dates have already passed.');
  });

  it('creates a trip through the 2-step wizard with stops, itinerary days, packing preset, and budget', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(TripFormModalComponent);
    const component = fixture.componentInstance;
    const tripService = TestBed.inject(TripService);
    const createdSpy = vi.fn<(trip: Trip) => void>();
    const closeSpy = vi.fn<() => void>();
    component.tripCreated.subscribe(createdSpy);
    component.closeModal.subscribe(closeSpy);
    fixture.detectChanges();

    component.tripForm.patchValue({
      name: 'Kyoto Escape',
      description: 'Temples and tea houses',
      status: 'planned',
      startDate: '2027-05-01',
      endDate: '2027-05-03',
      color: '#d95d39',
      budgetTotal: 2500,
    });
    fixture.detectChanges();

    // Advance to step 2
    const el = fixture.nativeElement as HTMLElement;
    const nextBtn = Array.from(el.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Next: Route'),
    );
    expect(nextBtn).toBeDefined();
    nextBtn?.click();
    fixture.detectChanges();
    expect(component.wizardStep()).toBe(2);

    // Search for an initial stop
    const searchInput = el.querySelector<HTMLInputElement>('#wizardStopSearch');
    expect(searchInput).not.toBeNull();
    searchInput!.value = 'Kyoto';
    searchInput!.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);

    const req = httpTesting.expectOne(r =>
      r.url.includes('geocoding-api.open-meteo.com/v1/search'),
    );
    req.flush({
      results: [
        {
          name: 'Kyoto',
          admin1: 'Kyoto',
          country: 'Japan',
          latitude: 35.0116,
          longitude: 135.7681,
        },
      ],
    });
    fixture.detectChanges();

    const resultBtn = Array.from(el.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Kyoto, Japan'),
    );
    expect(resultBtn).toBeDefined();
    resultBtn?.click();
    fixture.detectChanges();
    expect(component.initialStops().length).toBe(1);

    // Select City Break packing preset
    const presetBtn = Array.from(el.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('City Break'),
    );
    expect(presetBtn).toBeDefined();
    presetBtn?.click();
    fixture.detectChanges();

    // Submit the form
    component.onSubmit();
    fixture.detectChanges();

    expect(createdSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    const createdTrip = createdSpy.mock.calls[0][0];
    expect(createdTrip.name).toBe('Kyoto Escape');
    expect(createdTrip.budget?.total).toBe(2500);
    expect(createdTrip.locations.length).toBe(1);
    expect(createdTrip.locations[0].name).toBe('Kyoto, Japan');
    expect(createdTrip.itinerary?.map(d => d.date)).toEqual([
      '2027-05-01',
      '2027-05-02',
      '2027-05-03',
    ]);
    expect(createdTrip.packingList?.length).toBe(
      PACKING_PRESET_SPECS.city.length,
    );
    expect(tripService.getTrip(createdTrip.id)).toBeDefined();
  });

  it('offers to shift itinerary days and stop dates when editing startDate', () => {
    const tripService = TestBed.inject(TripService);
    const trip = tripService.addTrip({
      name: 'Editable Trip',
      description: '',
      status: 'planned',
      color: '#2563eb',
      startDate: '2027-06-01',
      endDate: '2027-06-02',
      locations: [
        {
          id: 'loc-1',
          name: 'Oslo, Norway',
          lat: 59.91,
          lng: 10.75,
          order: 0,
          arrivalDate: '2027-06-01',
          departureDate: '2027-06-02',
        },
      ],
      notes: '',
      links: [],
      photos: [],
    });
    tripService.generateItineraryDaysFromDates(trip.id);

    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.componentRef.setInput('tripId', trip.id);
    fixture.detectChanges();

    fixture.componentInstance.tripForm.patchValue({
      startDate: '2027-06-04',
      endDate: '2027-06-05',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Shift 3 itinerary days & stop dates (+3d)');

    // Submit with checkbox checked (default true)
    fixture.componentInstance.onSubmit();
    expect(tripService.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-06-04',
      '2027-06-05',
    ]);
    expect(tripService.getTrip(trip.id)!.locations[0].arrivalDate).toBe(
      '2027-06-04',
    );

    // Undo reverts trip startDate/endDate, itinerary days, and stop dates atomically
    expect(tripService.undoLastAction()).toBe(true);
    expect(tripService.getTrip(trip.id)!.startDate).toBe('2027-06-01');
    expect(tripService.getTrip(trip.id)!.endDate).toBe('2027-06-02');
    expect(tripService.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-06-01',
      '2027-06-02',
    ]);
    expect(tripService.getTrip(trip.id)!.locations[0].arrivalDate).toBe(
      '2027-06-01',
    );

    // Reopen and shift while unchecked -> leaves itinerary & stop dates untouched
    const fixture2 = TestBed.createComponent(TripFormModalComponent);
    fixture2.componentRef.setInput('tripId', trip.id);
    fixture2.detectChanges();
    fixture2.componentInstance.tripForm.patchValue({
      startDate: '2027-06-10',
      endDate: '2027-06-11',
    });
    fixture2.componentInstance.shiftScheduleWithDates.set(false);
    fixture2.detectChanges();
    fixture2.componentInstance.onSubmit();

    expect(tripService.getTrip(trip.id)!.startDate).toBe('2027-06-10');
    expect(tripService.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-06-01',
      '2027-06-02',
    ]);
  });

  it('defaults budget currency to USD even in zh-CN locale and persists custom currency', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale('zh-CN');

    const fixture = TestBed.createComponent(TripFormModalComponent);
    const component = fixture.componentInstance;
    const createdSpy = vi.fn<(trip: Trip) => void>();
    component.tripCreated.subscribe(createdSpy);
    fixture.detectChanges();

    expect(component.tripForm.controls.budgetCurrency.value).toBe('USD');

    component.tripForm.patchValue({
      name: '欧洲之行',
      budgetTotal: 3200,
      budgetCurrency: 'EUR',
    });
    fixture.detectChanges();
    component.onSubmit();

    expect(createdSpy).toHaveBeenCalledTimes(1);
    const createdTrip = createdSpy.mock.calls[0][0];
    expect(createdTrip.budget?.currency).toBe('EUR');
    expect(createdTrip.budget?.total).toBe(3200);
    expect(createdTrip.budget?.travelers).toBe(1);
  });
});
