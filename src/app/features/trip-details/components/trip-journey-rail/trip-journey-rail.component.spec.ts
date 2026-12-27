import {signal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {of, Subject} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  ActivityCategory,
  Trip,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {RoutingService} from '../../../../core/services/routing.service';
import {TripService} from '../../../../core/services/trip.service';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';
import {
  CapturedPinEvent,
  OpenQuickAddRequest,
  TripJourneyRailComponent,
} from './trip-journey-rail.component';

function buildJapanTestTrip(): Trip {
  return {
    id: 'trip-jp',
    name: 'Japan Test',
    description: '',
    status: 'planned',
    startDate: '2027-04-10',
    color: '#d95d39',
    stops: [
      {
        id: 's-tokyo',
        name: 'Tokyo',
        lat: 35.6762,
        lng: 139.6503,
        countryCode: 'JP',
        countryName: 'Japan',
        stay: {
          name: 'Shinjuku Granbell Hotel',
          lat: 35.696,
          lng: 139.7042,
        },
        days: [
          {
            id: 'd-t1',
            title: 'Asakusa & Ueno',
            activities: [
              {
                id: 'a-sensoji',
                title: 'Senso-ji Temple',
                category: 'sight',
                time: '09:00',
                durationMinutes: 90,
                place: {
                  name: 'Senso-ji',
                  lat: 35.7148,
                  lng: 139.7967,
                },
              },
              {
                id: 'a-ueno',
                title: 'Ueno Park',
                category: 'sight',
                time: '11:00',
                durationMinutes: 60,
                place: {
                  name: 'Ueno Park',
                  lat: 35.714,
                  lng: 139.774,
                },
              },
            ],
          },
          {
            id: 'd-t2',
            activities: [
              {
                id: 'a-meiji',
                title: 'Meiji Shrine',
                category: 'sight',
                time: '10:00',
                durationMinutes: 60,
                place: {
                  name: 'Meiji Shrine',
                  lat: 35.6764,
                  lng: 139.6993,
                },
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-nezu',
            title: 'Nezu Museum',
            category: 'sight',
            time: '14:00',
            durationMinutes: 60,
          },
        ],
      },
      {
        id: 's-nikko',
        name: 'Nikko',
        lat: 36.7199,
        lng: 139.6982,
        countryCode: 'JP',
        countryName: 'Japan',
        days: [],
        ideas: [],
      },
      {
        id: 's-kyoto',
        name: 'Kyoto',
        lat: 35.0116,
        lng: 135.7681,
        countryCode: 'JP',
        countryName: 'Japan',
        days: [
          {
            id: 'd-k1',
            activities: [
              {
                id: 'a-fushimi',
                title: 'Fushimi Inari',
                category: 'sight',
                time: '08:00',
                durationMinutes: 120,
                place: {
                  name: 'Fushimi Inari Taisha',
                  lat: 34.9671,
                  lng: 135.7727,
                },
              },
              {
                id: 'a-far-jump',
                title: 'Remote Island',
                category: 'sight',
                time: '15:00',
                durationMinutes: 60,
                place: {
                  name: 'Naha',
                  lat: 26.2124,
                  lng: 127.6809,
                },
              },
            ],
          },
        ],
        ideas: [],
      },
    ],
    legs: [],
    notes: '',
    links: [],
    photos: [],
    packingList: [],
    budget: {total: 0, expenses: []},
    documents: [
      {
        id: 'doc-jr',
        type: 'Train',
        title: 'JR Rail Pass',
        referenceNumber: 'JR-123',
      },
    ],
  };
}

function buildEmptyTrip(): Trip {
  return {
    id: 'trip-empty',
    name: 'Blank Trip',
    description: '',
    status: 'planned',
    color: '#2563eb',
    stops: [],
    legs: [],
    notes: '',
    links: [],
    photos: [],
    packingList: [],
    budget: {total: 0, expenses: []},
    documents: [],
  };
}

describe('TripJourneyRailComponent', () => {
  let fixture: ComponentFixture<TripJourneyRailComponent>;
  let tripService: TripService;
  let i18n: I18nService;
  let searchAllSpy: ReturnType<typeof vi.fn>;
  let searchVenuesSpy: ReturnType<typeof vi.fn>;
  let getCachedLegRouteSpy: ReturnType<typeof vi.fn>;
  let getLegRouteSpy: ReturnType<typeof vi.fn>;

  const activeDayId = signal<string | null>(null);
  const showActivityPins = signal(true);
  const expandedStops = signal<ReadonlySet<string>>(
    new Set(['s-tokyo', 's-nikko', 's-kyoto']),
  );

  function syncTripInputs(tripId: string, extras?: {
    capturedPin?: CapturedPinEvent | null;
    openQuickAddRequest?: OpenQuickAddRequest | null;
    showBucketOverlay?: boolean;
    hasUnvisitedBucketItems?: boolean;
  }): void {
    const trip = tripService.getTrip(tripId)!;
    const schedule = deriveTripSchedule(trip);
    fixture.componentRef.setInput('trip', trip);
    fixture.componentRef.setInput('schedule', schedule);
    fixture.componentRef.setInput('showActivityPins', showActivityPins());
    fixture.componentRef.setInput('activeDayId', activeDayId());
    fixture.componentRef.setInput('expandedStopIds', expandedStops());
    if (extras && 'capturedPin' in extras) {
      fixture.componentRef.setInput('capturedPin', extras.capturedPin ?? null);
    }
    if (extras && 'openQuickAddRequest' in extras) {
      fixture.componentRef.setInput(
        'openQuickAddRequest',
        extras.openQuickAddRequest ?? null,
      );
    }
    if (extras && 'showBucketOverlay' in extras) {
      fixture.componentRef.setInput(
        'showBucketOverlay',
        extras.showBucketOverlay ?? false,
      );
    }
    if (extras && 'hasUnvisitedBucketItems' in extras) {
      fixture.componentRef.setInput(
        'hasUnvisitedBucketItems',
        extras.hasUnvisitedBucketItems ?? false,
      );
    }
    fixture.detectChanges();
  }

  function findButtonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find(btn => (btn as HTMLButtonElement).textContent?.includes(text)) as
      | HTMLButtonElement
      | undefined;
  }

  beforeEach(async () => {
    localStorage.clear();
    activeDayId.set(null);
    showActivityPins.set(true);
    expandedStops.set(new Set(['s-tokyo', 's-nikko', 's-kyoto']));

    searchAllSpy = vi.fn().mockReturnValue(of([]));
    searchVenuesSpy = vi.fn().mockReturnValue(of([]));
    getCachedLegRouteSpy = vi.fn().mockReturnValue(null);
    getLegRouteSpy = vi.fn().mockReturnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [TripJourneyRailComponent],
      providers: [
        {
          provide: GeocodingService,
          useValue: {
            searchAll: searchAllSpy,
            searchVenues: searchVenuesSpy,
          },
        },
        {
          provide: RoutingService,
          useValue: {
            getCachedLegRoute: getCachedLegRouteSpy,
            getLegRoute: getLegRouteSpy,
          },
        },
      ],
    }).compileComponents();

    tripService = TestBed.inject(TripService);
    i18n = TestBed.inject(I18nService);
    fixture = TestBed.createComponent(TripJourneyRailComponent);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  function seedTrip(template: Trip): Trip {
    const {id: _ignored, ...rest} = template;
    void _ignored;
    return tripService.addTrip(rest);
  }

  it('renders Stop Chapters in By Stop view with stay spans, hotel anchor, Ideas tray, and nested Day Cards', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id);

    const text = fixture.nativeElement.textContent as string;
    expect(fixture.nativeElement.querySelector('#stop-chapter-s-tokyo')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#stop-chapter-s-nikko')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#stop-chapter-s-kyoto')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#journey-day-d-t1')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#journey-activity-a-sensoji')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#journey-activity-i-nezu')).not.toBeNull();

    expect(text).toContain('Tokyo');
    expect(text).toContain('2n');
    expect(text).toContain('Pass-through');
    expect(text).toContain('Shinjuku Granbell Hotel');
    expect(text).toContain('Nezu Museum');
    expect(text).toContain('Senso-ji Temple');
  });

  it('renders intra-day travel hop pill under 40 km and suppresses jumps over 40 km', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id);

    const tokyoDay = fixture.nativeElement.querySelector('#journey-day-d-t1') as HTMLElement;
    const kyotoDay = fixture.nativeElement.querySelector('#journey-day-d-k1') as HTMLElement;

    expect(tokyoDay.textContent).toContain('directions_walk');
    expect(kyotoDay.textContent).not.toContain('directions_walk');
    expect(kyotoDay.textContent).not.toContain('directions_car');
  });

  it('steps stop day count via - / + and rescues removed day activities into stop.ideas', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id);

    const setDayCountSpy = vi.spyOn(tripService, 'setStopDayCount');
    const decBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('tripModal.decreaseStopDaysAria', {name: 'Tokyo'})}"]`,
    ) as HTMLButtonElement;
    expect(decBtn).not.toBeNull();

    decBtn.click();
    expect(setDayCountSpy).toHaveBeenCalledWith(seeded.id, 's-tokyo', 1);

    syncTripInputs(seeded.id);
    const updatedTokyo = tripService.getTrip(seeded.id)!.stops[0];
    expect(updatedTokyo.days.length).toBe(1);
    expect(updatedTokyo.ideas.some(idea => idea.id === 'a-meiji')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Meiji Shrine');
  });

  it('opens inline Leg Editor, saves carrier/mode/time to trip.legs, and reflects it in the Transfer Transit Card', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id);

    const kyotoChapter = fixture.nativeElement.querySelector(
      '#stop-chapter-s-kyoto',
    )!.parentElement as HTMLElement;
    const connectorBtn = Array.from(
      kyotoChapter.querySelectorAll('button'),
    ).find(btn => btn.textContent?.includes(i18n.t('leg.addTravelLeg'))) as HTMLButtonElement;
    expect(connectorBtn).toBeDefined();

    connectorBtn.click();
    fixture.detectChanges();

    const trainBtn = Array.from(
      kyotoChapter.querySelectorAll('button'),
    ).find(btn => btn.textContent?.includes(i18n.t('transport.train'))) as HTMLButtonElement;
    trainBtn.click();

    const timeInput = kyotoChapter.querySelector('input[type="time"]') as HTMLInputElement;
    timeInput.value = '09:15';
    timeInput.dispatchEvent(new Event('input'));

    const durationInput = kyotoChapter.querySelector('input[type="number"]') as HTMLInputElement;
    durationInput.value = '140';
    durationInput.dispatchEvent(new Event('input'));

    const carrierInput = kyotoChapter.querySelector(
      `input[placeholder="${i18n.t('leg.carrierPlaceholder')}"]`,
    ) as HTMLInputElement;
    carrierInput.value = 'Shinkansen Hikari';
    carrierInput.dispatchEvent(new Event('input'));

    const saveBtn = Array.from(
      kyotoChapter.querySelectorAll('button'),
    ).find(btn => btn.textContent?.trim() === i18n.t('common.save')) as HTMLButtonElement;
    saveBtn.click();

    syncTripInputs(seeded.id);
    const updatedTrip = tripService.getTrip(seeded.id)!;
    expect(updatedTrip.legs).toHaveLength(1);
    expect(updatedTrip.legs[0].carrier).toBe('Shinkansen Hikari');
    expect(updatedTrip.legs[0].mode).toBe('train');
    expect(updatedTrip.legs[0].departureTime).toBe('09:15');

    const kyotoDay1 = fixture.nativeElement.querySelector('#journey-day-d-k1') as HTMLElement;
    expect(kyotoDay1.textContent).toContain('Nikko → Kyoto');
    expect(kyotoDay1.textContent).toContain('Shinkansen Hikari');
    expect(kyotoDay1.textContent).toContain('09:15');
  });

  it('switches to All Days view with Stop badges, pass-through chips, saved ideas footer, and Edit leg sync', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    tripService.upsertRouteLeg(seeded.id, 's-nikko', 's-kyoto', {
      mode: 'train',
      carrier: 'Shinkansen',
      departureTime: '10:00',
      durationMinutes: 120,
    });
    syncTripInputs(seeded.id);

    const allDaysTab = findButtonByText(i18n.t('journey.viewAllDays'))!;
    allDaysTab.click();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(fixture.nativeElement.querySelector('#stop-chapter-s-tokyo')).toBeNull();
    expect(fixture.nativeElement.querySelector('#journey-day-d-t1')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#journey-day-d-k1')).not.toBeNull();
    expect(text).toContain('Pass-through');
    expect(text).toContain(i18n.t('journey.viewSavedIdeas', {count: 1}));

    const kyotoDay = fixture.nativeElement.querySelector('#journey-day-d-k1') as HTMLElement;
    const editLegBtn = Array.from(kyotoDay.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes(i18n.t('leg.editLeg')),
    ) as HTMLButtonElement;
    editLegBtn.click();
    fixture.detectChanges();

    // Switching to Edit leg jumps back to By Stop and opens the inline Leg Editor
    expect(fixture.nativeElement.querySelector('#stop-chapter-s-kyoto')).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        `input[placeholder="${i18n.t('leg.carrierPlaceholder')}"]`,
      ),
    ).not.toBeNull();
  });

  it('renders empty-route prompt on a 0-stop trip, adds unassigned days, displays activities, and confirms deletion of non-empty unassigned days (Review Focus #1)', () => {
    const empty = seedTrip(buildEmptyTrip());
    syncTripInputs(empty.id);

    expect(fixture.nativeElement.textContent).toContain(
      i18n.t('journey.emptyRoutePrompt'),
    );

    const addDayBtn = findButtonByText(i18n.t('journey.addDay'))!;
    addDayBtn.click();
    syncTripInputs(empty.id);

    const createdDay = tripService.getTrip(empty.id)!.unassignedDays![0];
    expect(createdDay).toBeDefined();

    tripService.addActivity(
      empty.id,
      {kind: 'day', dayId: createdDay.id},
      {title: 'Apply for visa', category: 'note'},
    );
    syncTripInputs(empty.id);

    const dayCard = fixture.nativeElement.querySelector(
      `#journey-day-${createdDay.id}`,
    ) as HTMLElement;
    expect(dayCard.textContent).toContain('Apply for visa');

    // Clicking Remove Day shows inline confirm instead of deleting immediately
    const removeBtn = dayCard.querySelector(
      `button[aria-label="${i18n.t('itinerary.removeDayAria')}"]`,
    ) as HTMLButtonElement;
    removeBtn.click();
    fixture.detectChanges();

    expect(dayCard.textContent).toContain(i18n.t('journey.confirmDeleteDay'));
    expect(tripService.getTrip(empty.id)!.unassignedDays).toHaveLength(1);

    // Cancel preserves the day
    const cancelBtn = Array.from(dayCard.querySelectorAll('[role="alertdialog"] button')).find(
      btn => btn.textContent?.trim() === i18n.t('common.cancel'),
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();
    expect(dayCard.querySelector('[role="alertdialog"]')).toBeNull();
    expect(tripService.getTrip(empty.id)!.unassignedDays).toHaveLength(1);

    // Confirm removes the day
    removeBtn.click();
    fixture.detectChanges();
    const confirmDeleteBtn = Array.from(
      dayCard.querySelectorAll('[role="alertdialog"] button'),
    ).find(btn => btn.textContent?.trim() === i18n.t('common.delete')) as HTMLButtonElement;
    confirmDeleteBtn.click();
    syncTripInputs(empty.id);
    expect(tripService.getTrip(empty.id)!.unassignedDays).toBeUndefined();
  });

  it('opens Quick-Add form on openQuickAddRequest and expands collapsed stop (Ruling R3)', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    expandedStops.set(new Set());
    const toggleSpy = vi.fn();
    fixture.componentInstance.toggleStopExpand.subscribe(toggleSpy);
    syncTripInputs(seeded.id);

    syncTripInputs(seeded.id, {
      openQuickAddRequest: {dayId: 'd-t1', seq: 1},
    });
    expect(toggleSpy).toHaveBeenCalledWith('s-tokyo');

    expandedStops.set(new Set(['s-tokyo']));
    syncTripInputs(seeded.id, {
      openQuickAddRequest: {dayId: 'd-t1', seq: 1},
    });
    const dayCard = fixture.nativeElement.querySelector('#journey-day-d-t1') as HTMLElement;
    expect(
      dayCard.querySelector(`input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`),
    ).not.toBeNull();
  });

  it('auto-fills title and category when picking a venue and saves on Enter, and applies capturedPin for activity and hotel', () => {
    vi.useFakeTimers();
    const seeded = seedTrip(buildJapanTestTrip());
    const venueSubject = new Subject<GeocodingResult[]>();
    searchVenuesSpy.mockReturnValue(venueSubject.asObservable());
    syncTripInputs(seeded.id);

    const dayCard = fixture.nativeElement.querySelector('#journey-day-d-t1') as HTMLElement;
    const addActivityBtn = Array.from(dayCard.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes(i18n.t('itinerary.addActivity')),
    ) as HTMLButtonElement;
    addActivityBtn.click();
    fixture.detectChanges();

    const input = dayCard.querySelector(
      `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
    ) as HTMLInputElement;
    input.value = 'Ichiran';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);

    venueSubject.next([
      {
        name: 'Ichiran Ramen Shibuya',
        displayName: 'Ichiran Ramen Shibuya, Tokyo, Japan',
        lat: 35.6619,
        lng: 139.701,
        kind: 'venue',
        suggestedCategory: 'food' as ActivityCategory,
      },
    ]);
    fixture.detectChanges();

    const option = dayCard.querySelector('[role="option"]') as HTMLButtonElement;
    option.click();
    fixture.detectChanges();

    expect(input.value).toBe('Ichiran Ramen Shibuya');
    expect(dayCard.textContent).toContain('Ichiran Ramen Shibuya');

    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    syncTripInputs(seeded.id);

    const saved = tripService
      .getTrip(seeded.id)!
      .stops[0].days[0].activities.find(a => a.title === 'Ichiran Ramen Shibuya');
    expect(saved).toBeDefined();
    expect(saved?.category).toBe('food');
    expect(saved?.place?.lat).toBeCloseTo(35.6619, 4);

    // Captured pin updates stop hotel directly
    syncTripInputs(seeded.id, {
      capturedPin: {
        target: {kind: 'hotel', stopId: 's-kyoto'},
        place: {name: 'The Celestine Gion', lat: 34.999, lng: 135.774},
        seq: 1,
      },
    });
    expect(tripService.getTrip(seeded.id)!.stops[2].stay?.name).toBe(
      'The Celestine Gion',
    );

    // Captured pin for activity opens Quick-Add / fills place & category on target day
    syncTripInputs(seeded.id, {
      capturedPin: {
        target: {kind: 'activity', dayId: 'd-t1'},
        place: {name: 'Skytree', lat: 35.7101, lng: 139.8107},
        suggestedCategory: 'sight',
        seq: 2,
      },
    });
    const pinnedInput = dayCard.querySelector(
      `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
    ) as HTMLInputElement;
    expect(pinnedInput).not.toBeNull();
    expect(pinnedInput.value).toBe('Skytree');
    expect(dayCard.textContent).toContain('Skytree');

    // Close the Quick-Add form and toggle By Stop -> All Days -> By Stop; activity capturedPin must NOT replay
    const cancelBtn = Array.from(dayCard.querySelectorAll('button')).find(btn =>
      btn.textContent?.trim() === i18n.t('common.cancel'),
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();

    findButtonByText(i18n.t('journey.viewAllDays'))!.click();
    fixture.detectChanges();
    findButtonByText(i18n.t('journey.viewByStop'))!.click();
    fixture.detectChanges();

    const remountedDay = fixture.nativeElement.querySelector(
      '#journey-day-d-t1',
    ) as HTMLElement;
    expect(
      remountedDay.querySelector(
        `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
      ),
    ).toBeNull();
  });

  it('does not replay consumed hotel capturedPin after clearing hotel and toggling views', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id, {
      capturedPin: {
        target: {kind: 'hotel', stopId: 's-kyoto'},
        place: {name: 'The Celestine Gion', lat: 34.999, lng: 135.774},
        seq: 10,
      },
    });
    expect(tripService.getTrip(seeded.id)!.stops[2].stay?.name).toBe(
      'The Celestine Gion',
    );

    // Clear the hotel and refresh inputs while keeping the stale capturedPin prop
    tripService.updateStop(seeded.id, 's-kyoto', {stay: undefined});
    syncTripInputs(seeded.id);
    expect(tripService.getTrip(seeded.id)!.stops[2].stay).toBeUndefined();

    // Switch By Stop -> All Days -> By Stop (destroys & recreates JourneyStopChapterComponent)
    findButtonByText(i18n.t('journey.viewAllDays'))!.click();
    fixture.detectChanges();
    findButtonByText(i18n.t('journey.viewByStop'))!.click();
    fixture.detectChanges();

    expect(tripService.getTrip(seeded.id)!.stops[2].stay).toBeUndefined();
  });

  it('does not reopen Quick-Add form on collapse/expand or view switch after consuming openQuickAddRequest', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    expandedStops.set(new Set(['s-tokyo']));
    syncTripInputs(seeded.id, {
      openQuickAddRequest: {dayId: 'd-t1', seq: 5},
    });

    const dayCard = fixture.nativeElement.querySelector('#journey-day-d-t1') as HTMLElement;
    expect(
      dayCard.querySelector(
        `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
      ),
    ).not.toBeNull();

    // Close the Quick-Add form
    const cancelBtn = Array.from(dayCard.querySelectorAll('button')).find(btn =>
      btn.textContent?.trim() === i18n.t('common.cancel'),
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();

    // Collapse and re-expand the stop while parent still holds openQuickAddRequest
    expandedStops.set(new Set());
    syncTripInputs(seeded.id);
    expandedStops.set(new Set(['s-tokyo']));
    syncTripInputs(seeded.id);

    const expandedDay = fixture.nativeElement.querySelector(
      '#journey-day-d-t1',
    ) as HTMLElement;
    expect(
      expandedDay.querySelector(
        `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
      ),
    ).toBeNull();

    // Also verify switching All Days -> By Stop does not reopen Quick-Add
    findButtonByText(i18n.t('journey.viewAllDays'))!.click();
    fixture.detectChanges();
    findButtonByText(i18n.t('journey.viewByStop'))!.click();
    fixture.detectChanges();

    const remountedDay = fixture.nativeElement.querySelector(
      '#journey-day-d-t1',
    ) as HTMLElement;
    expect(
      remountedDay.querySelector(
        `input[placeholder="${i18n.t('journey.searchOrTypePlaceholder')}"]`,
      ),
    ).toBeNull();
  });

  it('does not reopen Leg Editor when toggling By Stop -> All Days -> By Stop after closing it', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    tripService.upsertRouteLeg(seeded.id, 's-nikko', 's-kyoto', {
      mode: 'train',
      carrier: 'Shinkansen',
      departureTime: '10:00',
      durationMinutes: 120,
    });
    syncTripInputs(seeded.id);

    // Open Leg Editor from All Days Transfer Transit Card
    findButtonByText(i18n.t('journey.viewAllDays'))!.click();
    fixture.detectChanges();
    const kyotoDay = fixture.nativeElement.querySelector('#journey-day-d-k1') as HTMLElement;
    const editLegBtn = Array.from(kyotoDay.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes(i18n.t('leg.editLeg')),
    ) as HTMLButtonElement;
    editLegBtn.click();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector(
        `input[placeholder="${i18n.t('leg.carrierPlaceholder')}"]`,
      ),
    ).not.toBeNull();

    // Close the editor via Cancel
    const cancelBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find(btn => btn.textContent?.trim() === i18n.t('common.cancel'))!;
    cancelBtn.click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(
        `input[placeholder="${i18n.t('leg.carrierPlaceholder')}"]`,
      ),
    ).toBeNull();

    // Toggle By Stop -> All Days -> By Stop; editor must remain closed
    findButtonByText(i18n.t('journey.viewAllDays'))!.click();
    fixture.detectChanges();
    findButtonByText(i18n.t('journey.viewByStop'))!.click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(
        `input[placeholder="${i18n.t('leg.carrierPlaceholder')}"]`,
      ),
    ).toBeNull();
  });

  it('displays "4 days" instead of nights on an undated 4-day stop', () => {
    const undated: Trip = {
      ...buildJapanTestTrip(),
      startDate: undefined,
      stops: [
        {
          id: 's-paris',
          name: 'Paris',
          lat: 48.8566,
          lng: 2.3522,
          countryCode: 'FR',
          countryName: 'France',
          days: [
            {id: 'd-p1', activities: []},
            {id: 'd-p2', activities: []},
            {id: 'd-p3', activities: []},
            {id: 'd-p4', activities: []},
          ],
          ideas: [],
        },
      ],
      legs: [],
    };
    const seeded = seedTrip(undated);
    expandedStops.set(new Set(['s-paris']));
    syncTripInputs(seeded.id);

    const chapter = fixture.nativeElement.querySelector(
      '#stop-chapter-s-paris',
    ) as HTMLElement;
    expect(chapter.textContent).toContain('4 days');
    expect(chapter.textContent).not.toContain('4n');
    expect(chapter.textContent).not.toContain('3n');
  });

  it('adds a new stop via inline bottom Quick-Add Stop bar and emits stopAdded', () => {
    vi.useFakeTimers();
    const seeded = seedTrip(buildJapanTestTrip());
    const stopAddedSpy = vi.fn();
    fixture.componentInstance.stopAdded.subscribe(stopAddedSpy);
    searchAllSpy.mockReturnValue(
      of([
        {
          name: 'Osaka',
          displayName: 'Osaka, Japan',
          lat: 34.6937,
          lng: 135.5023,
          country: 'Japan',
          countryCode: 'JP',
          kind: 'city',
        },
      ]),
    );
    syncTripInputs(seeded.id);

    const stopInput = fixture.nativeElement.querySelector(
      `input[placeholder="${i18n.t('journey.addStopPlaceholder')}"]`,
    ) as HTMLInputElement;
    stopInput.value = 'Osaka';
    stopInput.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    fixture.detectChanges();

    const option = fixture.nativeElement.querySelector(
      '[role="option"]',
    ) as HTMLButtonElement;
    expect(option).not.toBeNull();
    option.click();
    syncTripInputs(seeded.id);

    const updated = tripService.getTrip(seeded.id)!;
    expect(updated.stops).toHaveLength(4);
    expect(updated.stops[3].name).toBe('Osaka');
    expect(updated.stops[3].days).toHaveLength(2);
    expect(stopAddedSpy).toHaveBeenCalledTimes(1);
  });

  it('hides Bucket toggle when hasUnvisitedBucketItems is false and renders it beside Venue pins when true', () => {
    const seeded = seedTrip(buildJapanTestTrip());
    syncTripInputs(seeded.id, {hasUnvisitedBucketItems: false});

    const toggleLabel = i18n.t('nav.toggleBucketPinsTitle');
    expect(
      fixture.nativeElement.querySelector(
        `button[aria-label="${toggleLabel}"]`,
      ),
    ).toBeNull();

    syncTripInputs(seeded.id, {
      hasUnvisitedBucketItems: true,
      showBucketOverlay: false,
    });

    const bucketBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${toggleLabel}"]`,
    ) as HTMLButtonElement | null;
    const venuePinsBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('itinerary.togglePinsAria')}"]`,
    ) as HTMLButtonElement | null;

    expect(bucketBtn).not.toBeNull();
    expect(venuePinsBtn).not.toBeNull();
    expect(bucketBtn!.parentElement).toBe(venuePinsBtn!.parentElement);
    expect(bucketBtn!.textContent).toContain(i18n.t('bucket.pinBadge'));
    expect(bucketBtn!.getAttribute('aria-pressed')).toBe('false');
    expect(bucketBtn!.className).toContain('min-h-10');
    expect(bucketBtn!.className).not.toContain('sm:min-h-7');

    const emitted: boolean[] = [];
    fixture.componentInstance.showBucketOverlayChange.subscribe(val =>
      emitted.push(val),
    );
    bucketBtn!.click();
    expect(emitted).toEqual([true]);

    syncTripInputs(seeded.id, {
      hasUnvisitedBucketItems: true,
      showBucketOverlay: true,
    });
    expect(bucketBtn!.getAttribute('aria-pressed')).toBe('true');
    bucketBtn!.click();
    expect(emitted).toEqual([true, false]);
  });

  it('renders Bucket toggle even when trip has no geocoded venue pins', () => {
    const empty = seedTrip(buildEmptyTrip());
    syncTripInputs(empty.id, {hasUnvisitedBucketItems: true});

    const bucketBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('nav.toggleBucketPinsTitle')}"]`,
    ) as HTMLButtonElement | null;
    expect(bucketBtn).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        `button[aria-label="${i18n.t('itinerary.togglePinsAria')}"]`,
      ),
    ).toBeNull();
  });
});
