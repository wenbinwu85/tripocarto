import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Subject, of, throwError} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketListItem} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {BucketListFormModalComponent} from './bucket-list-form-modal.component';

const MOCK_RESULTS: GeocodingResult[] = [
  {
    name: 'Tsukiji Outer Market',
    displayName: 'Tsukiji Outer Market, Tokyo, Japan',
    lat: 35.6655,
    lng: 139.7707,
    admin1: 'Tokyo',
    country: 'Japan',
    countryCode: 'JP',
    kind: 'venue',
    suggestedCategory: 'food',
  },
  {
    name: 'Kyoto',
    displayName: 'Kyoto, Japan',
    lat: 35.0116,
    lng: 135.7681,
    country: 'Japan',
    countryCode: 'JP',
    kind: 'city',
  },
];

describe('BucketListFormModalComponent', () => {
  let fixture: ComponentFixture<BucketListFormModalComponent>;
  let tripService: TripService;
  let i18n: I18nService;
  let searchAllSpy: ReturnType<typeof vi.fn>;
  let listId: string;

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    searchAllSpy = vi.fn().mockReturnValue(of(MOCK_RESULTS));

    await TestBed.configureTestingModule({
      imports: [BucketListFormModalComponent],
      providers: [
        {
          provide: GeocodingService,
          useValue: {searchAll: searchAllSpy},
        },
      ],
    }).compileComponents();

    tripService = TestBed.inject(TripService);
    i18n = TestBed.inject(I18nService);
    listId = tripService.bucketLists()[0].id;
    fixture = TestBed.createComponent(BucketListFormModalComponent);
    fixture.componentRef.setInput('listId', listId);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  function typeSearch(value: string): void {
    const input = fixture.nativeElement.querySelector(
      '#bucketPlaceSearch',
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function findButtonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b): b is HTMLButtonElement =>
      (b as HTMLButtonElement).textContent?.includes(text) ?? false,
    ) as HTMLButtonElement | undefined;
  }

  it('uses debounced cancelable geocodingService.searchAll and populates fields including country and suggestedCategory', () => {
    const pending$ = new Subject<GeocodingResult[]>();
    searchAllSpy.mockReturnValueOnce(pending$);

    // Too short: never triggers searchAll
    typeSearch('T');
    vi.advanceTimersByTime(350);
    expect(searchAllSpy).not.toHaveBeenCalled();

    // Clearing before debounce cancels pending timer
    typeSearch('Tok');
    vi.advanceTimersByTime(200);
    typeSearch('');
    vi.advanceTimersByTime(200);
    expect(searchAllSpy).not.toHaveBeenCalled();

    // In-flight search is canceled when query is cleared
    typeSearch('Tsukiji');
    vi.advanceTimersByTime(300);
    expect(searchAllSpy).toHaveBeenCalledTimes(1);
    expect(searchAllSpy).toHaveBeenCalledWith('Tsukiji');

    typeSearch('');
    pending$.next(MOCK_RESULTS);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[role="option"]').length,
    ).toBe(0);

    // Fresh search populates dropdown and fills all fields on click
    typeSearch('Tsukiji Market');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    const options = Array.from(
      fixture.nativeElement.querySelectorAll('[role="option"]'),
    ) as HTMLButtonElement[];
    expect(options.length).toBe(2);
    expect(options[0].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'place',
    );
    expect(options[1].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'location_city',
    );

    options[0].click();
    fixture.detectChanges();

    const form = fixture.componentInstance.locationForm;
    expect(form.controls.name.value).toBe('Tsukiji Outer Market, Tokyo, Japan');
    expect(form.controls.lat.value).toBe(35.6655);
    expect(form.controls.lng.value).toBe(139.7707);
    expect(form.controls.category.value).toBe('food');

    const submitForm = fixture.nativeElement.querySelector(
      '#bucket-item-form',
    ) as HTMLFormElement;
    const addSpy = vi.spyOn(tripService, 'addBucketListItem');
    submitForm.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(addSpy).toHaveBeenCalledWith(
      listId,
      expect.objectContaining({
        name: 'Tsukiji Outer Market, Tokyo, Japan',
        lat: 35.6655,
        lng: 139.7707,
        category: 'food',
        countryCode: 'JP',
        countryName: 'Japan',
      }),
    );
  });

  it('handles searchAll errors gracefully and shows no-results feedback', () => {
    searchAllSpy.mockReturnValueOnce(throwError(() => new Error('offline')));

    typeSearch('Nowhere');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      i18n.t('mapSearch.noResults'),
    );
  });

  it('keeps lat and lng inputs inside a collapsed details element with a read-only coords pill above it', () => {
    const el = fixture.nativeElement as HTMLElement;
    const details = el.querySelector('details') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);

    const latInput = el.querySelector('#bucketLat') as HTMLInputElement;
    const lngInput = el.querySelector('#bucketLng') as HTMLInputElement;
    expect(details.contains(latInput)).toBe(true);
    expect(details.contains(lngInput)).toBe(true);

    const coordsPill = el.querySelector('[data-coords-pill]') as HTMLElement;
    expect(coordsPill).not.toBeNull();
    expect(coordsPill.textContent).toContain(i18n.t('locationModal.coordsEmpty'));
    expect(
      coordsPill.compareDocumentPosition(details) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fixture.componentInstance.locationForm.patchValue({
      lat: 35.6655,
      lng: 139.7707,
    });
    fixture.detectChanges();
    expect(coordsPill.textContent).toContain('35.6655, 139.7707');
  });

  it('saves notes, category (with toggle unset), priority, bestSeason, and sanitized url', () => {
    const addSpy = vi.spyOn(tripService, 'addBucketListItem');
    const closeSpy = vi.fn<() => void>();
    fixture.componentInstance.closeModal.subscribe(closeSpy);

    const el = fixture.nativeElement as HTMLElement;
    const form = fixture.componentInstance.locationForm;
    form.patchValue({
      name: 'Naoshima Island',
      lat: 34.4596,
      lng: 133.9959,
    });

    // Click category pill to select, click again to unset, then select sight
    const foodBtn = findButtonByText(i18n.t('activityCat.food'));
    foodBtn?.click();
    fixture.detectChanges();
    expect(form.controls.category.value).toBe('food');
    foodBtn?.click();
    fixture.detectChanges();
    expect(form.controls.category.value).toBeNull();

    findButtonByText(i18n.t('activityCat.sight'))?.click();
    findButtonByText(i18n.t('bucket.priorityHigh'))?.click();
    fixture.detectChanges();

    const seasonInput = el.querySelector(
      '#bucketBestSeason',
    ) as HTMLInputElement;
    seasonInput.value = 'Apr–Oct';
    seasonInput.dispatchEvent(new Event('input'));

    const urlInput = el.querySelector('#bucketUrl') as HTMLInputElement;
    urlInput.value = 'https://benesse-artsite.jp/en/';
    urlInput.dispatchEvent(new Event('input'));

    const notesInput = el.querySelector('#bucketNotes') as HTMLTextAreaElement;
    notesInput.value = 'Book Chichu Art Museum tickets ahead.';
    notesInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const submitForm = el.querySelector('#bucket-item-form') as HTMLFormElement;
    submitForm.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(addSpy).toHaveBeenCalledWith(
      listId,
      expect.objectContaining({
        name: 'Naoshima Island',
        lat: 34.4596,
        lng: 133.9959,
        category: 'sight',
        priority: 'high',
        bestSeason: 'Apr–Oct',
        url: 'https://benesse-artsite.jp/en/',
        notes: 'Book Chichu Art Museum tickets ahead.',
      }),
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects javascript: URL with inline error and disables submit', () => {
    const el = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.locationForm.patchValue({
      name: 'Unsafe Link Spot',
      lat: 40.7128,
      lng: -74.006,
    });

    const urlInput = el.querySelector('#bucketUrl') as HTMLInputElement;
    urlInput.value = 'javascript:alert(1)';
    urlInput.dispatchEvent(new Event('input'));
    urlInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(
      fixture.componentInstance.locationForm.controls.url.hasError(
        'invalidUrl',
      ),
    ).toBe(true);
    expect(el.textContent).toContain(i18n.t('bucketItemModal.urlInvalid'));
    expect(urlInput.getAttribute('aria-invalid')).toBe('true');

    const submitBtn = el.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it('pre-populates existing metadata on edit and preserves visited, visitedAt, and linkedTripId', () => {
    const editItem: BucketListItem = {
      id: 'item-edit-1',
      name: 'Machu Picchu, Peru',
      lat: -13.1631,
      lng: -72.545,
      addedAt: new Date('2026-01-10T00:00:00.000Z'),
      visited: true,
      visitedAt: '2026-05-12',
      linkedTripId: 'trip-peru-1',
      countryCode: 'PE',
      countryName: 'Peru',
      category: 'sight',
      priority: 'high',
      bestSeason: 'May–Sep',
      url: 'https://example.com/machu-picchu',
      notes: 'Dawn entry slot',
    };

    const editFixture = TestBed.createComponent(BucketListFormModalComponent);
    editFixture.componentRef.setInput('listId', listId);
    editFixture.componentRef.setInput('item', editItem);
    const updateSpy = vi.spyOn(tripService, 'updateBucketListItem');
    const closeSpy = vi.fn<() => void>();
    editFixture.componentInstance.closeModal.subscribe(closeSpy);
    editFixture.detectChanges();

    const el = editFixture.nativeElement as HTMLElement;
    expect((el.querySelector('#bucketLocName') as HTMLInputElement).value).toBe(
      'Machu Picchu, Peru',
    );
    expect(
      (el.querySelector('#bucketBestSeason') as HTMLInputElement).value,
    ).toBe('May–Sep');
    expect((el.querySelector('#bucketUrl') as HTMLInputElement).value).toBe(
      'https://example.com/machu-picchu',
    );
    expect(
      (el.querySelector('#bucketNotes') as HTMLTextAreaElement).value,
    ).toBe('Dawn entry slot');
    expect(
      editFixture.componentInstance.locationForm.controls.category.value,
    ).toBe('sight');
    expect(
      editFixture.componentInstance.locationForm.controls.priority.value,
    ).toBe('high');

    const notesInput = el.querySelector('#bucketNotes') as HTMLTextAreaElement;
    notesInput.value = 'Updated permit reminder';
    notesInput.dispatchEvent(new Event('input'));
    editFixture.detectChanges();

    (el.querySelector('#bucket-item-form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    editFixture.detectChanges();

    expect(updateSpy).toHaveBeenCalledWith(
      listId,
      expect.objectContaining({
        id: 'item-edit-1',
        addedAt: editItem.addedAt,
        visited: true,
        visitedAt: '2026-05-12',
        linkedTripId: 'trip-peru-1',
        countryCode: 'PE',
        countryName: 'Peru',
        category: 'sight',
        priority: 'high',
        bestSeason: 'May–Sep',
        url: 'https://example.com/machu-picchu',
        notes: 'Updated permit reminder',
      }),
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('clears stale country metadata when name is manually edited after picking a search result', () => {
    typeSearch('Kyoto');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    const options = Array.from(
      fixture.nativeElement.querySelectorAll('[role="option"]'),
    ) as HTMLButtonElement[];
    options[1].click(); // Kyoto, Japan
    fixture.detectChanges();

    const nameInput = fixture.nativeElement.querySelector(
      '#bucketLocName',
    ) as HTMLInputElement;
    nameInput.value = 'Custom Hideaway';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const addSpy = vi.spyOn(tripService, 'addBucketListItem');
    (
      fixture.nativeElement.querySelector('#bucket-item-form') as HTMLFormElement
    ).dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(addSpy).toHaveBeenCalledWith(
      listId,
      expect.objectContaining({
        name: 'Custom Hideaway',
        countryCode: undefined,
        countryName: undefined,
      }),
    );
  });

  it('dismisses the search dropdown on Escape, focusout, and outside click without emitting closeModal', () => {
    const closeSpy = vi.fn<() => void>();
    fixture.componentInstance.closeModal.subscribe(closeSpy);

    const el = fixture.nativeElement as HTMLElement;
    const searchInput = el.querySelector(
      '#bucketPlaceSearch',
    ) as HTMLInputElement;
    const nameInput = el.querySelector('#bucketLocName') as HTMLInputElement;

    // Open dropdown
    typeSearch('Kyoto');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).not.toBeNull();

    // First Escape closes only the dropdown, NOT the modal
    const escWhileOpen = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    searchInput.dispatchEvent(escWhileOpen);
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(closeSpy).not.toHaveBeenCalled();

    // Pressing Escape again when dropdown is closed closes the modal
    searchInput.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    closeSpy.mockClear();

    // Escape during pending debounce cancels timer without closing modal
    typeSearch('Tokyo');
    searchInput.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    vi.advanceTimersByTime(350);
    fixture.detectChanges();
    expect(searchAllSpy).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(closeSpy).not.toHaveBeenCalled();

    // Reopen dropdown via focus after a search, then dismiss via outside click
    typeSearch('Tsukiji');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).not.toBeNull();

    const notesInput = el.querySelector('#bucketNotes') as HTMLTextAreaElement;
    notesInput.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(closeSpy).not.toHaveBeenCalled();

    // Reopen via focus, then dismiss via focusout to another field
    searchInput.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).not.toBeNull();

    searchInput.dispatchEvent(
      new FocusEvent('focusout', {bubbles: true, relatedTarget: nameInput}),
    );
    fixture.detectChanges();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(closeSpy).not.toHaveBeenCalled();

    // Option clicks are preserved with mousedown preventDefault
    searchInput.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const firstOption = el.querySelector(
      '[role="option"]',
    ) as HTMLButtonElement;
    const mousedown = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    firstOption.dispatchEvent(mousedown);
    expect(mousedown.defaultPrevented).toBe(true);
    firstOption.click();
    fixture.detectChanges();
    expect(nameInput.value).toBe('Tsukiji Outer Market, Tokyo, Japan');
  });

  it('caps >100-char search displayName on selection so submit stays enabled, and flags manual overflow', () => {
    const longVenue: GeocodingResult = {
      name: 'Historic Botanical Conservatory Pavilion',
      displayName:
        'Historic Botanical Conservatory Pavilion, Extraordinarily Long District Name, Very Long Metropolitan Region, Wonderfully Named Country',
      lat: 35.68,
      lng: 139.71,
      country: 'Japan',
      countryCode: 'JP',
      kind: 'venue',
      suggestedCategory: 'sight',
    };
    expect(longVenue.displayName.length).toBeGreaterThan(100);
    searchAllSpy.mockReturnValueOnce(of([longVenue]));

    typeSearch('Historic');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    const option = fixture.nativeElement.querySelector(
      '[role="option"]',
    ) as HTMLButtonElement;
    option.click();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const nameControl = fixture.componentInstance.locationForm.controls.name;
    const submitBtn = el.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;

    expect(nameControl.value).toBe(
      'Historic Botanical Conservatory Pavilion, Japan',
    );
    expect((nameControl.value ?? '').length).toBeLessThanOrEqual(100);
    expect(nameControl.valid).toBe(true);
    expect(submitBtn.disabled).toBe(false);

    // Programmatic overflow shows inline maxlength indicator & disables submit
    nameControl.setValue('A'.repeat(105));
    fixture.detectChanges();
    const nameInput = el.querySelector('#bucketLocName') as HTMLInputElement;
    const counter = el.querySelector('#bucketLocName-count') as HTMLElement;
    expect(nameControl.hasError('maxlength')).toBe(true);
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(counter.textContent).toContain('105/100');
    expect(counter.className).toContain('text-red-600');
    expect(submitBtn.disabled).toBe(true);
  });

  it('keeps category pills and advanced coordinates summary at min-h-10 without shrinking at sm:', () => {
    const el = fixture.nativeElement as HTMLElement;
    const summary = el.querySelector('details summary') as HTMLElement;
    expect(summary.className).toContain('min-h-10');
    expect(summary.className).not.toContain('sm:min-h-8');

    const sightBtn = findButtonByText(i18n.t('activityCat.sight'));
    expect(sightBtn?.className).toContain('min-h-10');
    expect(sightBtn?.className).not.toContain('sm:min-h-8');
  });
});

