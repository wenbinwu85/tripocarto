import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Subject, of} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripMapSearchBarComponent} from './trip-map-search-bar.component';

const MOCK_RESULTS: GeocodingResult[] = [
  {
    name: 'Tokyo',
    displayName: 'Tokyo, Japan',
    lat: 35.6762,
    lng: 139.6503,
    country: 'Japan',
    countryCode: 'JP',
    kind: 'city',
  },
  {
    name: 'Senso-ji',
    displayName: 'Senso-ji, Tokyo, Japan',
    lat: 35.7148,
    lng: 139.7967,
    admin1: 'Tokyo',
    country: 'Japan',
    countryCode: 'JP',
    kind: 'venue',
    suggestedCategory: 'sight',
  },
];

describe('TripMapSearchBarComponent', () => {
  let fixture: ComponentFixture<TripMapSearchBarComponent>;
  let i18n: I18nService;
  let searchAllSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    searchAllSpy = vi.fn().mockReturnValue(of(MOCK_RESULTS));

    await TestBed.configureTestingModule({
      imports: [TripMapSearchBarComponent],
      providers: [
        {
          provide: GeocodingService,
          useValue: {searchAll: searchAllSpy},
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TripMapSearchBarComponent);
    i18n = TestBed.inject(I18nService);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  function getSearchInput(): HTMLInputElement | null {
    return fixture.nativeElement.querySelector('input[type="text"]');
  }

  function typeQuery(value: string): void {
    const input = getSearchInput();
    expect(input).not.toBeNull();
    input!.value = value;
    input!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('debounces input (>= 2 chars), calls geocodingService.searchAll with biasCoord, and renders kind icons', () => {
    const bias = {lat: 35.68, lng: 139.76};
    fixture.componentRef.setInput('biasCoord', bias);
    fixture.detectChanges();

    // Below minimum length: should not call searchAll
    typeQuery('T');
    vi.advanceTimersByTime(350);
    fixture.detectChanges();
    expect(searchAllSpy).not.toHaveBeenCalled();

    // Valid length: debounced by 300ms
    typeQuery('Tokyo');
    vi.advanceTimersByTime(200);
    expect(searchAllSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(searchAllSpy).toHaveBeenCalledTimes(1);
    expect(searchAllSpy).toHaveBeenCalledWith('Tokyo', bias);

    const options = Array.from(
      fixture.nativeElement.querySelectorAll('[role="option"]'),
    ) as HTMLButtonElement[];
    expect(options.length).toBe(2);

    const firstIcon = options[0].querySelector('mat-icon')?.textContent?.trim();
    const secondIcon = options[1]
      .querySelector('mat-icon')
      ?.textContent?.trim();
    expect(firstIcon).toBe('location_city');
    expect(secondIcon).toBe('place');

    expect(options[0].textContent).toContain('Tokyo');
    expect(options[0].textContent).toContain('Japan');
    expect(options[1].textContent).toContain('Senso-ji');
    expect(options[1].textContent).toContain('Tokyo, Japan');
  });

  it('emits placeSelected and clears the dropdown when clicking a result', () => {
    const emitted: GeocodingResult[] = [];
    fixture.componentInstance.placeSelected.subscribe(res => emitted.push(res));

    typeQuery('Senso');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    const options = Array.from(
      fixture.nativeElement.querySelectorAll('[role="option"]'),
    ) as HTMLButtonElement[];
    expect(options.length).toBe(2);

    options[1].click();
    fixture.detectChanges();

    expect(emitted).toEqual([MOCK_RESULTS[1]]);
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();
    expect(getSearchInput()?.value).toBe('');
  });

  it('shows empty state when searchAll returns no results and clears via clear button', () => {
    searchAllSpy.mockReturnValue(of([]));

    typeQuery('zzzzzz');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    const listbox = fixture.nativeElement.querySelector(
      '[role="listbox"]',
    ) as HTMLElement | null;
    expect(listbox).not.toBeNull();
    expect(listbox!.textContent).toContain(i18n.t('mapSearch.noResults'));

    const clearBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('mapSearch.clearAria')}"]`,
    ) as HTMLButtonElement | null;
    expect(clearBtn).not.toBeNull();
    clearBtn!.click();
    fixture.detectChanges();

    expect(getSearchInput()?.value).toBe('');
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();
  });

  it('renders a circular toggle in compact mode, expands popover on click, and collapses on Escape', () => {
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    expect(getSearchInput()).toBeNull();

    const toggleBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('mapSearch.openSearchAria')}"]`,
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn!.classList.contains('rounded-full')).toBe(true);
    expect(toggleBtn!.getAttribute('aria-expanded')).toBe('false');

    toggleBtn!.click();
    fixture.detectChanges();

    expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
    const expandedInput = getSearchInput();
    expect(expandedInput).not.toBeNull();
    expect(document.activeElement).toBe(expandedInput);

    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    fixture.detectChanges();
    expect(getSearchInput()).not.toBeNull();

    const activeEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(activeEscape);
    fixture.detectChanges();

    expect(activeEscape.defaultPrevented).toBe(true);
    expect(getSearchInput()).toBeNull();
    expect(toggleBtn!.getAttribute('aria-expanded')).toBe('false');
  });

  it('cancels pending searchAll on Escape and outside click without reopening dropdown or keeping spinner', () => {
    const pendingEscape$ = new Subject<GeocodingResult[]>();
    searchAllSpy.mockReturnValueOnce(pendingEscape$);

    typeQuery('Kyoto');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(searchAllSpy).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('mat-icon.animate-spin')).not.toBeNull();

    // Dismiss via Escape while request is pending
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-icon.animate-spin')).toBeNull();

    pendingEscape$.next(MOCK_RESULTS);
    pendingEscape$.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();

    // Re-search the same query and dismiss via outside click while pending
    const pendingOutside$ = new Subject<GeocodingResult[]>();
    searchAllSpy.mockReturnValueOnce(pendingOutside$);

    typeQuery('Kyoto');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(searchAllSpy).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('mat-icon.animate-spin')).not.toBeNull();

    document.body.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-icon.animate-spin')).toBeNull();

    pendingOutside$.next(MOCK_RESULTS);
    pendingOutside$.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();

    // Dismiss before debounce expires: searchAll should not be called
    typeQuery('Osaka');
    vi.advanceTimersByTime(150);
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(searchAllSpy).toHaveBeenCalledTimes(2);
  });

  it('dismissOverlay cancels queued search during 300ms debounce and idle Escape does not preventDefault', () => {
    const idleEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(idleEscape);
    expect(idleEscape.defaultPrevented).toBe(false);

    typeQuery('Tokyo');
    vi.advanceTimersByTime(100);

    const dismissed = fixture.componentInstance.dismissOverlay();
    expect(dismissed).toBe(true);

    vi.advanceTimersByTime(350);
    fixture.detectChanges();
    expect(searchAllSpy).not.toHaveBeenCalled();

    // Idle again after debounce cancellation
    expect(fixture.componentInstance.dismissOverlay()).toBe(false);
    const postCancelEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(postCancelEscape);
    expect(postCancelEscape.defaultPrevented).toBe(false);
  });

  it('aligns compact mode to trailing edge and keeps targeting banner unobstructed below expanded popover', () => {
    const cancelSpy = vi.fn();
    fixture.componentInstance.cancelTargeting.subscribe(cancelSpy);

    const label = 'Click map or search to pin hotel for Tokyo';
    fixture.componentRef.setInput('compact', true);
    fixture.componentRef.setInput('pinTargetingLabel', label);
    fixture.detectChanges();

    const outer = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(outer.classList.contains('items-end')).toBe(true);
    expect(outer.classList.contains('items-center')).toBe(false);

    const toggleBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('mapSearch.openSearchAria')}"]`,
    ) as HTMLButtonElement;
    toggleBtn.click();
    fixture.detectChanges();

    const searchContainer = fixture.nativeElement.querySelector(
      '[role="search"]',
    ) as HTMLElement;
    const banner = fixture.nativeElement.querySelector(
      '[role="status"]',
    ) as HTMLElement;

    expect(searchContainer.classList.contains('relative')).toBe(true);
    expect(searchContainer.classList.contains('absolute')).toBe(false);
    expect(
      searchContainer.compareDocumentPosition(banner) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const cancelBtn = Array.from(banner.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes(i18n.t('common.cancel')),
    );
    expect(cancelBtn).toBeDefined();
    cancelBtn!.click();
    fixture.detectChanges();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  it('renders terracotta targeting status banner when pinTargetingLabel is set and emits cancelTargeting', () => {
    const cancelSpy = vi.fn();
    fixture.componentInstance.cancelTargeting.subscribe(cancelSpy);

    const label = 'Click map or search to pin venue for Day 2';
    fixture.componentRef.setInput('pinTargetingLabel', label);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector(
      '[role="status"]',
    ) as HTMLElement | null;
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain(label);
    expect(banner!.classList.contains('bg-[#d95d39]')).toBe(true);

    const cancelBtn = Array.from(banner!.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes(i18n.t('common.cancel')),
    );
    expect(cancelBtn).toBeDefined();
    cancelBtn!.click();
    fixture.detectChanges();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });
});
