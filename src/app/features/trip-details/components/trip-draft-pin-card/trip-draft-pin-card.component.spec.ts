import {ComponentFixture, TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {ActivityCategory, Trip, TripStop} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';
import {
  DraftPinState,
  TripDraftPinCardComponent,
} from './trip-draft-pin-card.component';

function makeTrip(stops: TripStop[], startDate?: string): Trip {
  return {
    id: 'trip-1',
    name: 'Japan',
    description: '',
    status: 'planned',
    startDate,
    color: '#d95d39',
    stops,
    legs: [],
    notes: '',
    links: [],
    photos: [],
    packingList: [],
    budget: {total: 0, expenses: []},
    documents: [],
  };
}

function makeSampleStops(): TripStop[] {
  return [
    {
      id: 'stop-tokyo',
      name: 'Tokyo',
      lat: 35.6762,
      lng: 139.6503,
      countryCode: 'JP',
      countryName: 'Japan',
      days: [
        {id: 'day-t1', activities: []},
        {id: 'day-t2', activities: []},
      ],
      ideas: [],
    },
    {
      id: 'stop-kyoto',
      name: 'Kyoto',
      lat: 35.0116,
      lng: 135.7681,
      countryCode: 'JP',
      countryName: 'Japan',
      days: [
        {id: 'day-k1', activities: []},
        {id: 'day-k2', activities: []},
      ],
      ideas: [],
    },
  ];
}

describe('TripDraftPinCardComponent', () => {
  let fixture: ComponentFixture<TripDraftPinCardComponent>;
  let i18n: I18nService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TripDraftPinCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TripDraftPinCardComponent);
    i18n = TestBed.inject(I18nService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  function renderCard(options: {
    draftPin: DraftPinState;
    stops?: TripStop[];
    activeDayId?: string | null;
    startDate?: string;
  }): void {
    const stops = options.stops ?? makeSampleStops();
    const trip = makeTrip(stops, options.startDate);
    const schedule = deriveTripSchedule(trip);
    fixture.componentRef.setInput('draftPin', options.draftPin);
    fixture.componentRef.setInput('stops', stops);
    fixture.componentRef.setInput('schedule', schedule);
    fixture.componentRef.setInput('activeDayId', options.activeDayId ?? null);
    fixture.detectChanges();
  }

  function getNameInput(): HTMLInputElement {
    const el = fixture.nativeElement.querySelector('input[type="text"]');
    expect(el).not.toBeNull();
    return el as HTMLInputElement;
  }

  function findButtonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find(btn => (btn as HTMLButtonElement).textContent?.includes(text)) as
      | HTMLButtonElement
      | undefined;
  }

  function findActionButtonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find(btn => {
      const el = btn as HTMLButtonElement;
      return !el.closest('[role="group"]') && el.textContent?.includes(text);
    }) as HTMLButtonElement | undefined;
  }

  function getDaySelect(): HTMLSelectElement | null {
    return fixture.nativeElement.querySelector(
      `select[aria-label="${i18n.t('draftPin.targetDayAria')}"]`,
    );
  }

  function getStopSelect(): HTMLSelectElement | null {
    return fixture.nativeElement.querySelector(
      `select[aria-label="${i18n.t('draftPin.targetStopAria')}"]`,
    );
  }

  it('pre-fills editable name from draftPin.name and falls back to draftPin.pinnedSpot when empty and not resolving', () => {
    renderCard({
      draftPin: {
        lat: 35.7148,
        lng: 139.7967,
        name: 'Senso-ji Temple',
        suggestedCategory: 'sight',
        isResolving: false,
      },
    });
    expect(getNameInput().value).toBe('Senso-ji Temple');

    // Offline reverse-geocode failure: empty name with isResolving: false
    fixture.componentRef.setInput('draftPin', {
      lat: 35.72,
      lng: 139.8,
      name: '',
      isResolving: false,
    });
    fixture.detectChanges();
    expect(getNameInput().value).toBe(i18n.t('draftPin.pinnedSpot'));

    // Also commits fallback name if user clears the input manually
    const nameInput = getNameInput();
    nameInput.value = '   ';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const stopsEmitted: {name: string; lat: number; lng: number; initialDays: number}[] = [];
    fixture.componentInstance.addStop.subscribe(payload => stopsEmitted.push(payload));
    findButtonByText(i18n.t('draftPin.addStop'))?.click();
    expect(stopsEmitted).toHaveLength(1);
    expect(stopsEmitted[0].name).toBe(i18n.t('draftPin.pinnedSpot'));
  });

  it('shows resolving placeholder while isResolving is true and adopts late resolved name if user did not edit', () => {
    renderCard({
      draftPin: {
        lat: 35.7148,
        lng: 139.7967,
        name: '',
        isResolving: true,
      },
    });
    expect(getNameInput().value).toBe('');
    expect(getNameInput().placeholder).toBe(i18n.t('draftPin.resolvingPlace'));

    fixture.componentRef.setInput('draftPin', {
      lat: 35.7148,
      lng: 139.7967,
      name: 'Asakusa Shrine',
      suggestedCategory: 'sight',
      isResolving: false,
    });
    fixture.detectChanges();
    expect(getNameInput().value).toBe('Asakusa Shrine');
  });

  it('preserves user-typed name when reverse-geocode resolves for the same coordinates', () => {
    renderCard({
      draftPin: {
        lat: 35.7148,
        lng: 139.7967,
        name: '',
        isResolving: true,
      },
    });
    const nameInput = getNameInput();
    nameInput.value = 'My Coffee Spot';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    fixture.componentRef.setInput('draftPin', {
      lat: 35.7148,
      lng: 139.7967,
      name: 'Generic Street',
      isResolving: false,
    });
    fixture.detectChanges();
    expect(getNameInput().value).toBe('My Coffee Spot');
  });

  it('renders a read-only coordinate readout and no raw lat/lng inputs', () => {
    renderCard({
      draftPin: {
        lat: 35.7148,
        lng: 139.7967,
        name: 'Senso-ji',
        countryName: 'Japan',
      },
    });
    expect(fixture.nativeElement.textContent).toContain('35.7148° N');
    expect(fixture.nativeElement.textContent).toContain('139.7967° E');
    expect(fixture.nativeElement.querySelectorAll('input[type="number"]')).toHaveLength(0);
  });

  it('defaults + Activity day select to activeDayId, else first day of nearest stop, else first day, or null ("New Day 1") when 0 days', () => {
    // 1. activeDayId takes precedence even when pin is near Kyoto
    renderCard({
      draftPin: {lat: 35.02, lng: 135.77, name: 'Fushimi Inari'},
      activeDayId: 'day-t2',
    });
    expect(getDaySelect()?.value).toBe('day-t2');

    // 2. Without activeDayId, defaults to first day of nearest stop (Kyoto -> day-k1)
    fixture.componentRef.setInput('activeDayId', null);
    fixture.detectChanges();
    expect(getDaySelect()?.value).toBe('day-k1');

    // 3. Far from all stops (> 80km), falls back to first day of trip (day-t1)
    fixture.componentRef.setInput('draftPin', {
      lat: 43.0618,
      lng: 141.3545,
      name: 'Sapporo',
    });
    fixture.detectChanges();
    expect(getDaySelect()?.value).toBe('day-t1');

    // 4. Trip with 0 days defaults to null and displays "New Day 1"
    renderCard({
      draftPin: {lat: 35.6762, lng: 139.6503, name: 'Tokyo Tower'},
      stops: [],
      activeDayId: null,
    });
    const emptyDaySelect = getDaySelect();
    expect(emptyDaySelect).not.toBeNull();
    expect(emptyDaySelect!.value).toBe('');
    expect(emptyDaySelect!.options[0].textContent?.trim()).toBe(
      i18n.t('draftPin.newDayOne'),
    );

    const activities: {
      dayId: string | null;
      title: string;
      category: ActivityCategory;
      time?: string;
      durationMinutes?: number;
      place: {name: string; lat: number; lng: number};
    }[] = [];
    fixture.componentInstance.addActivity.subscribe(payload =>
      activities.push(payload),
    );
    findActionButtonByText(i18n.t('draftPin.addToDay'))?.click();
    expect(activities).toEqual([
      {
        dayId: null,
        title: 'Tokyo Tower',
        category: 'sight',
        place: {name: 'Tokyo Tower', lat: 35.6762, lng: 139.6503},
      },
    ]);
  });

  it('emits addActivity with selected day, optional time, and optional duration', () => {
    renderCard({
      draftPin: {
        lat: 35.7148,
        lng: 139.7967,
        name: 'Ramen Nagi',
        suggestedCategory: 'food',
      },
      activeDayId: 'day-t1',
    });

    const daySelect = getDaySelect()!;
    daySelect.value = 'day-t2';
    daySelect.dispatchEvent(new Event('change'));

    const timeInput = fixture.nativeElement.querySelector(
      'input[type="time"]',
    ) as HTMLInputElement;
    timeInput.value = '12:30';
    timeInput.dispatchEvent(new Event('input'));

    const durationSelect = fixture.nativeElement.querySelector(
      `select[aria-label="${i18n.t('draftPin.durationAria')}"]`,
    ) as HTMLSelectElement;
    durationSelect.value = '60';
    durationSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const emitted: {
      dayId: string | null;
      title: string;
      category: ActivityCategory;
      time?: string;
      durationMinutes?: number;
      place: {name: string; lat: number; lng: number};
    }[] = [];
    fixture.componentInstance.addActivity.subscribe(payload => emitted.push(payload));
    findActionButtonByText(i18n.t('draftPin.addToDay'))?.click();

    expect(emitted).toEqual([
      {
        dayId: 'day-t2',
        title: 'Ramen Nagi',
        category: 'food',
        time: '12:30',
        durationMinutes: 60,
        place: {name: 'Ramen Nagi', lat: 35.7148, lng: 139.7967},
      },
    ]);
  });

  it('emits addStop with editable name, coords, country metadata, and stepper initialDays (default 2)', () => {
    renderCard({
      draftPin: {
        lat: 34.6937,
        lng: 135.5023,
        name: 'Osaka',
        countryCode: 'JP',
        countryName: 'Japan',
      },
    });

    const nameInput = getNameInput();
    nameInput.value = 'Osaka Downtown';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const emitted: {
      name: string;
      lat: number;
      lng: number;
      countryCode?: string;
      countryName?: string;
      initialDays: number;
    }[] = [];
    fixture.componentInstance.addStop.subscribe(payload => emitted.push(payload));

    // Default initialDays is 2
    findButtonByText(i18n.t('draftPin.addStop'))?.click();
    expect(emitted[0]).toEqual({
      name: 'Osaka Downtown',
      lat: 34.6937,
      lng: 135.5023,
      countryCode: 'JP',
      countryName: 'Japan',
      initialDays: 2,
    });

    // Increment stepper twice -> 4
    const incBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('tripModal.increaseStopDaysAria', {name: 'Osaka Downtown'})}"]`,
    ) as HTMLButtonElement;
    incBtn.click();
    incBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      i18n.t('journey.daysCount', {count: 4}),
    );

    findButtonByText(i18n.t('draftPin.addStop'))?.click();
    expect(emitted[1].initialDays).toBe(4);
  });

  it('emits addIdea targeting nearest stop (or selected stop) and hides + Ideas when stops.length === 0', () => {
    renderCard({
      draftPin: {
        lat: 35.01,
        lng: 135.76,
        name: 'Nishiki Market',
        placeName: 'Nishiki Market, Kyoto',
        suggestedCategory: 'food',
      },
    });

    expect(getStopSelect()?.value).toBe('stop-kyoto');

    const emitted: {
      stopId: string;
      title: string;
      category: ActivityCategory;
      place: {name: string; lat: number; lng: number};
    }[] = [];
    fixture.componentInstance.addIdea.subscribe(payload => emitted.push(payload));

    findButtonByText(i18n.t('draftPin.addToIdeas'))?.click();
    expect(emitted[0]).toEqual({
      stopId: 'stop-kyoto',
      title: 'Nishiki Market',
      category: 'food',
      place: {name: 'Nishiki Market, Kyoto', lat: 35.01, lng: 135.76},
    });

    // Switch target stop manually
    const stopSelect = getStopSelect()!;
    stopSelect.value = 'stop-tokyo';
    stopSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    findButtonByText(i18n.t('draftPin.addToIdeas'))?.click();
    expect(emitted[1].stopId).toBe('stop-tokyo');

    // Hidden when stops.length === 0
    renderCard({
      draftPin: {lat: 35.01, lng: 135.76, name: 'Solo Spot'},
      stops: [],
    });
    expect(findButtonByText(i18n.t('draftPin.addToIdeas'))).toBeUndefined();
    expect(getStopSelect()).toBeNull();
  });

  it('shows Set as [Stop] Hotel button when category is lodging and stops exist, and emits setStopHotel', () => {
    renderCard({
      draftPin: {
        lat: 35.01,
        lng: 135.77,
        name: 'Hyatt Regency Kyoto',
        suggestedCategory: 'sight',
      },
    });

    const expectedHotelLabel = i18n.t('stay.setAsHotel', {stop: 'Kyoto'});
    expect(findButtonByText(expectedHotelLabel)).toBeUndefined();

    // Select lodging category pill
    findButtonByText(i18n.t('activityCat.lodging'))?.click();
    fixture.detectChanges();

    const hotelBtn = findButtonByText(expectedHotelLabel);
    expect(hotelBtn).toBeDefined();

    const emitted: {stopId: string; stay: {name: string; lat: number; lng: number}}[] = [];
    fixture.componentInstance.setStopHotel.subscribe(payload => emitted.push(payload));
    hotelBtn!.click();

    expect(emitted).toEqual([
      {
        stopId: 'stop-kyoto',
        stay: {name: 'Hyatt Regency Kyoto', lat: 35.01, lng: 135.77},
      },
    ]);

    // Hidden when there are no stops even if category is lodging
    renderCard({
      draftPin: {
        lat: 35.01,
        lng: 135.77,
        name: 'Hyatt Regency Kyoto',
        suggestedCategory: 'lodging',
      },
      stops: [],
    });
    expect(findButtonByText(expectedHotelLabel)).toBeUndefined();
  });

  it('emits dismiss on close button click and Escape key', () => {
    renderCard({
      draftPin: {lat: 35.6762, lng: 139.6503, name: 'Tokyo'},
    });

    let dismissCount = 0;
    fixture.componentInstance.dismiss.subscribe(() => dismissCount++);

    const closeBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('draftPin.dismissAria')}"]`,
    ) as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();
    expect(dismissCount).toBe(1);

    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(dismissCount).toBe(2);
  });
});
