import {CdkDragDrop, CdkDropList, CdkDropListGroup} from '@angular/cdk/drag-drop';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {provideRouter, RouterLink} from '@angular/router';
import {Subject, of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  ActivityCategory,
  BucketList,
  BucketListItem,
  Trip,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {DashboardBucketListsComponent} from './dashboard-bucket-lists.component';

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: overrides.id ?? 'trip-1',
    name: overrides.name ?? 'Japan Autumn',
    description: overrides.description ?? '',
    status: overrides.status ?? 'planned',
    color: overrides.color ?? '#d95d39',
    stops: overrides.stops ?? [],
    legs: overrides.legs ?? [],
    notes: overrides.notes ?? '',
    links: overrides.links ?? [],
    photos: overrides.photos ?? [],
    packingList: overrides.packingList ?? [],
    budget: overrides.budget ?? {total: 0, expenses: []},
    documents: overrides.documents ?? [],
  };
}

function makeItem(overrides: Partial<BucketListItem> = {}): BucketListItem {
  return {
    id: overrides.id ?? 'item-1',
    name: overrides.name ?? 'Kyoto Temple',
    lat: overrides.lat ?? 35.0116,
    lng: overrides.lng ?? 135.7681,
    addedAt: overrides.addedAt ?? new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

const MOCK_LISTS: BucketList[] = [
  {
    id: 'bl-1',
    name: 'Dream Destinations',
    color: '#d97706',
    description: 'Iconic places to visit someday',
    items: [
      makeItem({
        id: 'b-1',
        name: 'Machu Picchu, Peru',
        lat: -13.1631,
        lng: -72.545,
        category: 'sight',
        priority: 'high',
        bestSeason: 'May–Sep',
        url: 'https://example.com/machu-picchu',
        notes: 'Book Inca Trail permits early',
        linkedTripId: 'trip-past',
      }),
      makeItem({
        id: 'b-2',
        name: 'Santorini, Greece',
        lat: 36.3932,
        lng: 25.4615,
        visited: true,
        visitedAt: '2026-06-15',
        url: 'javascript:alert(1)',
      }),
    ],
  },
  {
    id: 'bl-2',
    name: 'Japan Spots',
    color: '#0d9488',
    items: [
      makeItem({
        id: 'b-3',
        name: 'Nishiki Market',
        lat: 35.005,
        lng: 135.7649,
        category: 'food',
        notes: 'Try matcha sweets',
      }),
    ],
  },
];

const MOCK_PLANNED_TRIPS: Trip[] = [
  makeTrip({
    id: 'trip-planned',
    name: 'Kansai Loop',
    status: 'planned',
    stops: [
      {
        id: 'stop-tokyo',
        name: 'Tokyo',
        lat: 35.6762,
        lng: 139.6503,
        days: [],
        ideas: [],
      },
      {
        id: 'stop-kyoto',
        name: 'Kyoto',
        lat: 35.0116,
        lng: 135.7681,
        days: [],
        ideas: [],
      },
    ],
  }),
  makeTrip({
    id: 'trip-far',
    name: 'Europe Summer',
    status: 'planned',
    stops: [
      {
        id: 'stop-paris',
        name: 'Paris',
        lat: 48.8566,
        lng: 2.3522,
        days: [],
        ideas: [],
      },
      {
        id: 'stop-rome',
        name: 'Rome',
        lat: 41.9028,
        lng: 12.4964,
        days: [],
        ideas: [],
      },
    ],
  }),
];

const MOCK_ALL_TRIPS: Trip[] = [
  ...MOCK_PLANNED_TRIPS,
  makeTrip({
    id: 'trip-past',
    name: 'Andes 2025',
    status: 'past',
    stops: [],
  }),
];

const MOCK_GEO_RESULTS: GeocodingResult[] = [
  {
    name: 'Fushimi Inari',
    displayName: 'Fushimi Inari, Kyoto, Japan',
    lat: 34.9671,
    lng: 135.7727,
    admin1: 'Kyoto',
    country: 'Japan',
    countryCode: 'JP',
    kind: 'venue',
    suggestedCategory: 'sight',
  },
  {
    name: 'Osaka',
    displayName: 'Osaka, Japan',
    lat: 34.6937,
    lng: 135.5023,
    country: 'Japan',
    countryCode: 'JP',
    kind: 'city',
  },
];

describe('DashboardBucketListsComponent', () => {
  let fixture: ComponentFixture<DashboardBucketListsComponent>;
  let searchAllSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    searchAllSpy = vi.fn().mockReturnValue(of(MOCK_GEO_RESULTS));

    await TestBed.configureTestingModule({
      imports: [DashboardBucketListsComponent],
      providers: [
        provideRouter([]),
        {
          provide: GeocodingService,
          useValue: {searchAll: searchAllSpy},
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardBucketListsComponent);
    fixture.componentRef.setInput('bucketLists', MOCK_LISTS);
    fixture.componentRef.setInput('allBucketLists', MOCK_LISTS);
    fixture.componentRef.setInput('plannedTrips', MOCK_PLANNED_TRIPS);
    fixture.componentRef.setInput('allTrips', MOCK_ALL_TRIPS);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function findButton(labelOrText: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((el): el is HTMLButtonElement => {
      const btn = el as HTMLButtonElement;
      return (
        btn.getAttribute('aria-label') === labelOrText ||
        btn.textContent?.includes(labelOrText) === true
      );
    });
  }

  function typeQuickAdd(value: string): HTMLInputElement {
    const input = fixture.nativeElement.querySelector(
      'input[role="combobox"]',
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    return input;
  }

  it('calls geocodingService.searchAll with 300ms debounce, cancels on Escape/clear/composing guard, emits quickAddPlace, and emits requestMapPin', () => {
    const pending$ = new Subject<GeocodingResult[]>();
    searchAllSpy.mockReturnValueOnce(pending$);

    const quickAddSpy = vi.fn();
    const requestPinSpy = vi.fn();
    fixture.componentInstance.quickAddPlace.subscribe(quickAddSpy);
    fixture.componentInstance.requestMapPin.subscribe(requestPinSpy);

    // Select second list as target
    const targetSelect = fixture.nativeElement.querySelector(
      'select[data-testid="quick-add-target-list"]',
    ) as HTMLSelectElement;
    expect(targetSelect).toBeTruthy();
    targetSelect.value = 'bl-2';
    targetSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    // Too short does not query
    typeQuickAdd('F');
    vi.advanceTimersByTime(350);
    expect(searchAllSpy).not.toHaveBeenCalled();

    // Escape during IME composition must not cancel or preventDefault
    const input = typeQuickAdd('Fushimi');
    const composingEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    input.dispatchEvent(composingEvent);
    expect(composingEvent.defaultPrevented).toBe(false);

    // Real Escape cancels pending debounce and stops propagation
    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    const stopSpy = vi.spyOn(escapeEvent, 'stopPropagation');
    input.dispatchEvent(escapeEvent);
    expect(escapeEvent.defaultPrevented).toBe(true);
    expect(stopSpy).toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(searchAllSpy).not.toHaveBeenCalled();

    // In-flight search canceled on clear
    typeQuickAdd('Fushimi');
    vi.advanceTimersByTime(300);
    expect(searchAllSpy).toHaveBeenCalledTimes(1);
    expect(searchAllSpy).toHaveBeenCalledWith('Fushimi');
    const clearBtn = findButton('Clear map search');
    expect(clearBtn).toBeTruthy();
    clearBtn!.click();
    pending$.next(MOCK_GEO_RESULTS);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[role="option"]').length,
    ).toBe(0);

    // Fresh search displays options with mousedown preventing blur, emits quickAddPlace on click
    typeQuickAdd('Fushimi Inari');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    const options = Array.from(
      fixture.nativeElement.querySelectorAll('[role="option"]'),
    ) as HTMLButtonElement[];
    expect(options.length).toBe(2);

    const mousedown = new MouseEvent('mousedown', {cancelable: true});
    options[0].dispatchEvent(mousedown);
    expect(mousedown.defaultPrevented).toBe(true);

    options[0].click();
    fixture.detectChanges();
    expect(quickAddSpy).toHaveBeenCalledWith({
      listId: 'bl-2',
      result: MOCK_GEO_RESULTS[0],
    });
    expect(input.value).toBe('');
    expect(
      fixture.nativeElement.querySelectorAll('[role="option"]').length,
    ).toBe(0);

    // Pin on map button emits requestMapPin with selected target list
    const pinBtn = findButton('Pin on map');
    expect(pinBtn).toBeTruthy();
    pinBtn!.click();
    expect(requestPinSpy).toHaveBeenCalledWith('bl-2');

    // Quick-Add wrapper provides a dark-mode focus-within background
    expect(input.parentElement?.classList.contains('dark:focus-within:bg-slate-800')).toBe(true);
  });

  it('dismisses Quick-Add dropdown on focusout outside container and on outside document click', () => {
    const input = typeQuickAdd('Osaka');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[role="option"]').length,
    ).toBe(2);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      input.dispatchEvent(
        new FocusEvent('focusout', {bubbles: true, relatedTarget: outside}),
      );
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelectorAll('[role="option"]').length,
      ).toBe(0);

      // Reopen via focus and dismiss with document click
      input.dispatchEvent(new FocusEvent('focus'));
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelectorAll('[role="option"]').length,
      ).toBe(2);

      outside.click();
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelectorAll('[role="option"]').length,
      ).toBe(0);
    } finally {
      outside.remove();
    }
  });

  it('emits statusFilterChange and categoryFilterChange from segmented pills and category select', () => {
    const statusSpy = vi.fn();
    const categorySpy = vi.fn();
    fixture.componentInstance.statusFilterChange.subscribe(statusSpy);
    fixture.componentInstance.categoryFilterChange.subscribe(categorySpy);

    const unvisitedBtn = findButton('Unvisited');
    const visitedBtn = findButton('Visited');
    expect(unvisitedBtn).toBeTruthy();
    expect(visitedBtn).toBeTruthy();

    unvisitedBtn!.click();
    visitedBtn!.click();
    expect(statusSpy.mock.calls).toEqual([['unvisited'], ['visited']]);

    const catSelect = fixture.nativeElement.querySelector(
      'select[aria-label="Filter bucket items by category"]',
    ) as HTMLSelectElement;
    expect(catSelect).toBeTruthy();
    catSelect.value = 'food' as ActivityCategory;
    catSelect.dispatchEvent(new Event('change'));
    expect(categorySpy).toHaveBeenCalledWith('food');
  });

  it('shows drag handles only when unfiltered and not in multi-select mode', () => {
    const handleCount = () =>
      fixture.nativeElement.querySelectorAll('[cdkDragHandle]').length;

    expect(handleCount()).toBe(3);

    fixture.componentRef.setInput('statusFilter', 'unvisited');
    fixture.detectChanges();
    expect(handleCount()).toBe(0);

    fixture.componentRef.setInput('statusFilter', 'all');
    fixture.componentRef.setInput('categoryFilter', 'sight');
    fixture.detectChanges();
    expect(handleCount()).toBe(0);

    fixture.componentRef.setInput('categoryFilter', 'all');
    fixture.componentRef.setInput('searchQuery', 'Peru');
    fixture.detectChanges();
    expect(handleCount()).toBe(0);

    fixture.componentRef.setInput('searchQuery', '');
    fixture.detectChanges();
    expect(handleCount()).toBe(3);

    // Multi-select hides drag handles
    findButton('Select')!.click();
    fixture.detectChanges();
    expect(handleCount()).toBe(0);

    // Leaving multi-select restores drag handles
    findButton('Done')!.click();
    fixture.detectChanges();
    expect(handleCount()).toBe(3);
  });

  it('wraps lists in one cdkDropListGroup and emits moveItem on cross-list drop', () => {
    const groups = fixture.debugElement.queryAll(By.directive(CdkDropListGroup));
    expect(groups.length).toBe(1);

    const dropLists = fixture.debugElement
      .queryAll(By.directive(CdkDropList))
      .map(de => de.injector.get(CdkDropList));
    expect(dropLists.length).toBe(2);
    expect(dropLists[0].data).toBe('bl-1');
    expect(dropLists[1].data).toBe('bl-2');

    const moveSpy = vi.fn();
    fixture.componentInstance.moveItem.subscribe(moveSpy);

    dropLists[1].dropped.emit({
      previousContainer: dropLists[0],
      container: dropLists[1],
      previousIndex: 0,
      currentIndex: 1,
    } as unknown as CdkDragDrop<string>);

    expect(moveSpy).toHaveBeenCalledWith({
      fromListId: 'bl-1',
      toListId: 'bl-2',
      previousIndex: 0,
      currentIndex: 1,
    });
  });

  it('emits toggleListCollapse and toggleListVisibility and reflects hiddenListIds', () => {
    const collapseSpy = vi.fn();
    const visibilitySpy = vi.fn();
    fixture.componentInstance.toggleListCollapse.subscribe(collapseSpy);
    fixture.componentInstance.toggleListVisibility.subscribe(visibilitySpy);

    const hideBtn = findButton('Hide Dream Destinations on map');
    expect(hideBtn).toBeTruthy();
    expect(hideBtn!.textContent).toContain('visibility');
    expect(hideBtn!.textContent).not.toContain('visibility_off');

    hideBtn!.click();
    expect(visibilitySpy).toHaveBeenCalledWith('bl-1');

    fixture.componentRef.setInput('hiddenListIds', new Set(['bl-1']));
    fixture.detectChanges();
    const showBtn = findButton('Show Dream Destinations on map');
    expect(showBtn).toBeTruthy();
    expect(showBtn!.textContent).toContain('visibility_off');

    const collapseBtn = findButton('Collapse Dream Destinations');
    expect(collapseBtn).toBeTruthy();
    expect(collapseBtn!.getAttribute('aria-expanded')).toBe('true');
    collapseBtn!.click();
    expect(collapseSpy).toHaveBeenCalledWith('bl-1');

    fixture.componentRef.setInput('collapsedListIds', new Set(['bl-1']));
    fixture.detectChanges();
    const expandBtn = findButton('Expand Dream Destinations');
    expect(expandBtn).toBeTruthy();
    expect(expandBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('#bucket-item-b-1')).toBeNull();
  });

  it('renders rich item metadata, sanitized external links, linked trip RouterLink pill, and focus/visited outputs', () => {
    const focusSpy = vi.fn();
    const visitedSpy = vi.fn();
    fixture.componentInstance.focusItem.subscribe(focusSpy);
    fixture.componentInstance.toggleVisited.subscribe(visitedSpy);

    const row1 = fixture.nativeElement.querySelector(
      '#bucket-item-b-1',
    ) as HTMLElement;
    expect(row1).toBeTruthy();
    expect(row1.textContent).toContain('photo_camera');
    expect(row1.textContent).toContain('High');
    expect(row1.textContent).toContain('May–Sep');
    expect(row1.textContent).toContain('Book Inca Trail permits early');
    expect(row1.textContent).toContain('In Andes 2025');

    const extLink = row1.querySelector(
      'a[href="https://example.com/machu-picchu"]',
    ) as HTMLAnchorElement;
    expect(extLink).toBeTruthy();
    expect(extLink.getAttribute('target')).toBe('_blank');
    expect(extLink.getAttribute('rel')).toBe('noopener noreferrer');

    const routerLinkDe = fixture.debugElement.query(
      By.css('#bucket-item-b-1 a[href="/trip/trip-past"]'),
    );
    expect(routerLinkDe).toBeTruthy();
    expect(routerLinkDe.injector.get(RouterLink)).toBeTruthy();

    // Unsafe javascript: URL is not rendered
    const row2 = fixture.nativeElement.querySelector(
      '#bucket-item-b-2',
    ) as HTMLElement;
    expect(row2.querySelector('a[href^="javascript:"]')).toBeNull();

    // Focus item click
    const nameBtn = Array.from(row1.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Machu Picchu, Peru'),
    ) as HTMLButtonElement;
    nameBtn.click();
    expect(focusSpy).toHaveBeenCalledWith({
      listId: 'bl-1',
      item: MOCK_LISTS[0].items[0],
    });

    // Toggle visited emits {listId, itemId}
    const visitedBtn = row1.querySelector(
      'button[aria-label="Mark Machu Picchu, Peru as visited"]',
    ) as HTMLButtonElement;
    visitedBtn.click();
    expect(visitedSpy).toHaveBeenCalledWith({listId: 'bl-1', itemId: 'b-1'});
  });

  it('opens inline Smart Promotion panel defaulting Idea stop to nearest stop within 80km or stops[0] and emits promoteToStopIdea', () => {
    const promoteNewSpy = vi.fn();
    const promoteStopSpy = vi.fn();
    const promoteIdeaSpy = vi.fn();
    fixture.componentInstance.promoteToNewTrip.subscribe(promoteNewSpy);
    fixture.componentInstance.promoteToStop.subscribe(promoteStopSpy);
    fixture.componentInstance.promoteToStopIdea.subscribe(promoteIdeaSpy);

    const row3 = fixture.nativeElement.querySelector(
      '#bucket-item-b-3',
    ) as HTMLElement;
    const planBtn = row3.querySelector(
      'button[aria-label="Plan trip from Nishiki Market"]',
    ) as HTMLButtonElement;
    planBtn.click();
    fixture.detectChanges();

    expect(row3.textContent).toContain('New Trip');
    expect(row3.textContent).toContain('+ Stop');
    expect(row3.textContent).toContain('+ Idea');

    // Nearest stop to Nishiki Market in Kansai Loop is Kyoto (within 80km)
    const kansaiSelect = row3.querySelector(
      'select[data-testid="idea-stop-select-trip-planned"]',
    ) as HTMLSelectElement;
    expect(kansaiSelect.value).toBe('stop-kyoto');

    // Far trip falls back to stops[0] (Paris)
    const europeSelect = row3.querySelector(
      'select[data-testid="idea-stop-select-trip-far"]',
    ) as HTMLSelectElement;
    expect(europeSelect.value).toBe('stop-paris');

    // Emit + Idea for Kansai Loop (defaulting to Kyoto)
    const addIdeaBtn = row3.querySelector(
      'button[data-testid="promote-idea-trip-planned"]',
    ) as HTMLButtonElement;
    addIdeaBtn.click();
    fixture.detectChanges();
    expect(promoteIdeaSpy).toHaveBeenCalledWith({
      listId: 'bl-2',
      itemId: 'b-3',
      tripId: 'trip-planned',
      stopId: 'stop-kyoto',
    });

    // Reopen and emit + Stop and + New Trip
    planBtn.click();
    fixture.detectChanges();
    const addStopBtn = row3.querySelector(
      'button[data-testid="promote-stop-trip-planned"]',
    ) as HTMLButtonElement;
    addStopBtn.click();
    expect(promoteStopSpy).toHaveBeenCalledWith({
      listId: 'bl-2',
      itemId: 'b-3',
      tripId: 'trip-planned',
    });

    planBtn.click();
    fixture.detectChanges();
    const newTripBtn = Array.from(row3.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('New Trip'),
    ) as HTMLButtonElement;
    newTripBtn.click();
    expect(promoteNewSpy).toHaveBeenCalledWith({
      listId: 'bl-2',
      itemId: 'b-3',
    });
  });

  it('supports Multi-Select across two lists with sticky action bar and emits createTripFromSelection', () => {
    const createTripSpy = vi.fn();
    fixture.componentInstance.createTripFromSelection.subscribe(createTripSpy);

    findButton('Select')!.click();
    fixture.detectChanges();

    const cb1 = fixture.nativeElement.querySelector(
      '#bucket-item-b-1 input[type="checkbox"]',
    ) as HTMLInputElement;
    const cb3 = fixture.nativeElement.querySelector(
      '#bucket-item-b-3 input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(cb1).toBeTruthy();
    expect(cb3).toBeTruthy();

    cb1.click();
    cb3.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('2 selected');
    const nameInput = fixture.nativeElement.querySelector(
      'input[data-testid="multi-select-trip-name"]',
    ) as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    nameInput.value = 'Grand Escape';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const planTripBtn = findButton('Plan Trip (2)');
    expect(planTripBtn).toBeTruthy();
    planTripBtn!.click();
    fixture.detectChanges();

    expect(createTripSpy).toHaveBeenCalledWith({
      selections: [
        {listId: 'bl-1', itemId: 'b-1'},
        {listId: 'bl-2', itemId: 'b-3'},
      ],
      name: 'Grand Escape',
    });
  });

  it('applies dark-mode hover contrast classes to terracotta and destructive Bucket Studio controls', () => {
    const el = fixture.nativeElement as HTMLElement;

    const pinBtn = findButton('Pin on map');
    expect(pinBtn?.className).toContain('hover:text-[#b84323]');
    expect(pinBtn?.className).toContain('dark:hover:text-[#f28564]');

    const addItemBtn = el.querySelector(
      'button[aria-label="Add location to bucket list"]',
    );
    expect(addItemBtn?.className).toContain('hover:text-[#d95d39]');
    expect(addItemBtn?.className).toContain('dark:hover:text-[#f28564]');

    const row1 = el.querySelector('#bucket-item-b-1') as HTMLElement;
    const focusBtn = Array.from(row1.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Machu Picchu, Peru'),
    );
    expect(focusBtn?.className).toContain('hover:text-[#b84323]');
    expect(focusBtn?.className).toContain('dark:hover:text-[#f28564]');

    const planBtn = row1.querySelector(
      'button[aria-label="Plan trip from Machu Picchu, Peru"]',
    ) as HTMLButtonElement;
    expect(planBtn.className).toContain('hover:text-[#d95d39]');
    expect(planBtn.className).toContain('dark:hover:text-[#f28564]');

    const removeBtn = row1.querySelector(
      'button[aria-label="Remove Machu Picchu, Peru"]',
    );
    expect(removeBtn?.className).toContain('hover:text-red-600');
    expect(removeBtn?.className).toContain('dark:hover:text-red-400');

    const extLink = row1.querySelector(
      'a[href="https://example.com/machu-picchu"]',
    );
    expect(extLink?.className).toContain('hover:text-[#d95d39]');
    expect(extLink?.className).toContain('dark:hover:text-[#f28564]');

    planBtn.click();
    fixture.detectChanges();

    const addStopBtn = row1.querySelector(
      'button[data-testid="promote-stop-trip-planned"]',
    );
    expect(addStopBtn?.className).toContain('hover:text-[#b84323]');
    expect(addStopBtn?.className).toContain('dark:hover:text-[#f28564]');

    const addIdeaBtn = row1.querySelector(
      'button[data-testid="promote-idea-trip-planned"]',
    );
    expect(addIdeaBtn?.className).toContain('hover:text-[#b84323]');
    expect(addIdeaBtn?.className).toContain('dark:hover:text-[#f28564]');
  });
});
