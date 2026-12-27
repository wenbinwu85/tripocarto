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
import {deriveTripSchedule} from '../../../core/utils/trip-schedule.utils';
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

  function flushSearchAll(
    cityResults: {
      name: string;
      admin1?: string;
      country: string;
      latitude: number;
      longitude: number;
    }[],
  ): void {
    const photonReq = httpTesting.expectOne(r =>
      r.url.includes('photon.komoot.io/api/'),
    );
    photonReq.flush({features: []});
    const openMeteoReq = httpTesting.expectOne(r =>
      r.url.includes('geocoding-api.open-meteo.com/v1/search'),
    );
    openMeteoReq.flush({results: cityResults});
  }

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

  it('creates a trip through the 2-step wizard with auto-split StopDays, steppers, packing preset, and budget', () => {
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
      name: 'Japan Spring',
      description: 'Temples and tea houses',
      status: 'planned',
      startDate: '2027-05-01',
      endDate: '2027-05-05', // 5 days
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

    // Search and add Tokyo -> gets all 5 days
    const searchInput = el.querySelector<HTMLInputElement>('#wizardStopSearch');
    expect(searchInput).not.toBeNull();
    searchInput!.value = 'Tokyo';
    searchInput!.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    flushSearchAll([
      {
        name: 'Tokyo',
        admin1: 'Tokyo',
        country: 'Japan',
        latitude: 35.6762,
        longitude: 139.6503,
      },
    ]);
    fixture.detectChanges();

    Array.from(el.querySelectorAll('button'))
      .find(btn => btn.textContent?.includes('Tokyo, Japan'))
      ?.click();
    fixture.detectChanges();
    expect(component.initialStops().map(s => s.daysCount)).toEqual([5]);

    // Search and add Kyoto -> auto-splits 5 days as [3, 2]
    searchInput!.value = 'Kyoto';
    searchInput!.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    flushSearchAll([
      {
        name: 'Kyoto',
        admin1: 'Kyoto',
        country: 'Japan',
        latitude: 35.0116,
        longitude: 135.7681,
      },
    ]);
    fixture.detectChanges();

    Array.from(el.querySelectorAll('button'))
      .find(btn => btn.textContent?.includes('Kyoto, Japan'))
      ?.click();
    fixture.detectChanges();
    expect(component.initialStops().map(s => s.daysCount)).toEqual([3, 2]);

    // Step Kyoto up by +1 -> [3, 3]
    const incKyotoBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Increase days for Kyoto, Japan"]',
    );
    expect(incKyotoBtn).not.toBeNull();
    incKyotoBtn?.click();
    fixture.detectChanges();
    expect(component.initialStops().map(s => s.daysCount)).toEqual([3, 3]);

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
    expect(createdTrip.name).toBe('Japan Spring');
    expect(createdTrip.budget?.total).toBe(2500);
    expect(createdTrip.legs).toEqual([]);
    expect(createdTrip.stops.map(s => s.name)).toEqual([
      'Tokyo, Japan',
      'Kyoto, Japan',
    ]);
    expect(createdTrip.stops.map(s => s.days.length)).toEqual([3, 3]);
    expect(deriveTripSchedule(createdTrip).effectiveEndDate).toBe('2027-05-06');
    expect(createdTrip.packingList?.length).toBe(
      PACKING_PRESET_SPECS.city.length,
    );
    expect(tripService.getTrip(createdTrip.id)).toBeDefined();
  });

  it('defaults undated initial stops to 2 days and supports decrementing to min 1 day', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(TripFormModalComponent);
    const component = fixture.componentInstance;
    const createdSpy = vi.fn<(trip: Trip) => void>();
    component.tripCreated.subscribe(createdSpy);
    fixture.detectChanges();

    component.tripForm.patchValue({name: 'Flexible Trip'});
    fixture.detectChanges();
    component['goToStep2']();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const searchInput = el.querySelector<HTMLInputElement>('#wizardStopSearch');
    searchInput!.value = 'Lisbon';
    searchInput!.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    flushSearchAll([
      {
        name: 'Lisbon',
        country: 'Portugal',
        latitude: 38.7223,
        longitude: -9.1393,
      },
    ]);
    fixture.detectChanges();

    Array.from(el.querySelectorAll('button'))
      .find(btn => btn.textContent?.includes('Lisbon, Portugal'))
      ?.click();
    fixture.detectChanges();
    expect(component.initialStops()[0].daysCount).toBe(2);

    const decBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Decrease days for Lisbon, Portugal"]',
    );
    decBtn?.click();
    fixture.detectChanges();
    expect(component.initialStops()[0].daysCount).toBe(1);
    expect(decBtn?.disabled).toBe(true);

    component.onSubmit();
    const createdTrip = createdSpy.mock.calls[0][0];
    expect(createdTrip.startDate).toBeUndefined();
    expect(createdTrip.stops[0].days.length).toBe(1);
    expect(createdTrip.legs).toEqual([]);
  });

  it('shows derived end/duration and auto-shifts dates when editing startDate (no shift checkbox)', () => {
    const tripService = TestBed.inject(TripService);
    const trip = tripService.addTrip({
      name: 'Editable Trip',
      description: '',
      status: 'planned',
      color: '#2563eb',
      startDate: '2027-06-01',
      endDate: '2027-06-02',
      stops: [
        {
          id: 'stop-1',
          name: 'Oslo, Norway',
          lat: 59.91,
          lng: 10.75,
          days: [
            {id: 'd-1', activities: []},
            {id: 'd-2', activities: []},
          ],
          ideas: [],
        },
      ],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.componentRef.setInput('tripId', trip.id);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#tripEnd')).toBeNull();
    expect(el.textContent).toContain('Derived End & Duration');
    expect(el.textContent).toContain('2 days');
    expect(el.textContent).not.toContain('Shift');

    // Moving startDate past original endDate stays valid because endDate is derived
    fixture.componentInstance.tripForm.patchValue({startDate: '2027-06-10'});
    fixture.detectChanges();
    expect(fixture.componentInstance.tripForm.valid).toBe(true);
    expect(el.textContent).toContain('Jun 11, 2027');

    fixture.componentInstance.onSubmit();
    const updated = tripService.getTrip(trip.id)!;
    const schedule = deriveTripSchedule(updated);
    expect(updated.startDate).toBe('2027-06-10');
    expect(schedule.effectiveStartDate).toBe('2027-06-10');
    expect(schedule.effectiveEndDate).toBe('2027-06-11');
    expect(schedule.allDays.map(d => d.date)).toEqual([
      '2027-06-10',
      '2027-06-11',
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
