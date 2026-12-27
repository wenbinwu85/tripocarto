import {ComponentFixture, TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {
  ActivityCategory,
  BucketList,
  BucketPriority,
} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {
  BucketDraftPinState,
  DashboardBucketDraftCardComponent,
} from './dashboard-bucket-draft-card.component';

interface EmittedDraftPayload {
  listId: string | null;
  name: string;
  lat: number;
  lng: number;
  countryCode?: string;
  countryName?: string;
  category?: ActivityCategory;
  priority: BucketPriority;
  notes?: string;
}

function makeSampleLists(): BucketList[] {
  return [
    {
      id: 'bl-1',
      name: 'Dream Destinations',
      color: '#d97706',
      items: [],
    },
    {
      id: 'bl-2',
      name: 'Weekend Getaways',
      color: '#0d9488',
      items: [],
    },
  ];
}

describe('DashboardBucketDraftCardComponent', () => {
  let fixture: ComponentFixture<DashboardBucketDraftCardComponent>;
  let i18n: I18nService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DashboardBucketDraftCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardBucketDraftCardComponent);
    i18n = TestBed.inject(I18nService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  function renderCard(options: {
    draftPin: BucketDraftPinState;
    bucketLists?: BucketList[];
    defaultListId?: string | null;
  }): void {
    fixture.componentRef.setInput('draftPin', options.draftPin);
    fixture.componentRef.setInput(
      'bucketLists',
      options.bucketLists ?? makeSampleLists(),
    );
    fixture.componentRef.setInput(
      'defaultListId',
      options.defaultListId ?? null,
    );
    fixture.detectChanges();
  }

  function getNameInput(): HTMLInputElement {
    const el = fixture.nativeElement.querySelector(
      `input[aria-label="${i18n.t('draftPin.nameAria')}"]`,
    );
    expect(el).not.toBeNull();
    return el as HTMLInputElement;
  }

  function getNotesInput(): HTMLInputElement {
    const el = fixture.nativeElement.querySelector(
      `input[aria-label="${i18n.t('bucketItemModal.notesLabel')}"]`,
    );
    expect(el).not.toBeNull();
    return el as HTMLInputElement;
  }

  function getListSelect(): HTMLSelectElement {
    const el = fixture.nativeElement.querySelector(
      `select[aria-label="${i18n.t('bucketItemModal.addTitle')}"]`,
    );
    expect(el).not.toBeNull();
    return el as HTMLSelectElement;
  }

  function findButtonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ).find(btn => (btn as HTMLButtonElement).textContent?.includes(text)) as
      | HTMLButtonElement
      | undefined;
  }

  function getSaveButton(): HTMLButtonElement {
    const btn = findButtonByText(i18n.t('bucketItemModal.addTitle'));
    expect(btn).toBeDefined();
    return btn!;
  }

  function getNewTripButton(): HTMLButtonElement {
    const btn = findButtonByText(`+ ${i18n.t('dashboard.newTrip')}`);
    expect(btn).toBeDefined();
    return btn!;
  }

  it('shows resolving spinner/placeholder when isResolving is true and falls back to draftPin.pinnedSpot when empty and not resolving', () => {
    renderCard({
      draftPin: {
        lat: 35.0116,
        lng: 135.7681,
        name: '',
        isResolving: true,
      },
    });

    expect(getNameInput().value).toBe('');
    expect(getNameInput().placeholder).toBe(i18n.t('draftPin.resolvingPlace'));
    expect(fixture.nativeElement.querySelector('.animate-spin')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      i18n.t('draftPin.resolvingPlace'),
    );

    // Offline reverse-geocode failure at same coords: empty name + isResolving: false
    fixture.componentRef.setInput('draftPin', {
      lat: 35.0116,
      lng: 135.7681,
      name: '',
      isResolving: false,
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.animate-spin')).toBeNull();
    expect(getNameInput().value).toBe(i18n.t('draftPin.pinnedSpot'));

    // Switching locale updates untouched fallback name
    i18n.setLocale('zh-CN');
    fixture.detectChanges();
    expect(getNameInput().value).toBe(i18n.t('draftPin.pinnedSpot'));

    i18n.setLocale('en');
    fixture.detectChanges();
    expect(getNameInput().value).toBe('Pinned spot');

    // Manual whitespace clear still emits "Pinned spot"
    const nameInput = getNameInput();
    nameInput.value = '   ';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const saved: EmittedDraftPayload[] = [];
    fixture.componentInstance.saveToList.subscribe(payload =>
      saved.push(payload),
    );
    getSaveButton().click();

    expect(saved).toEqual([
      {
        listId: 'bl-1',
        name: 'Pinned spot',
        lat: 35.0116,
        lng: 135.7681,
        category: 'sight',
        priority: 'normal',
      },
    ]);
  });

  it('handles bucketLists: [] cleanly by displaying defaultListName and emitting listId: null', () => {
    renderCard({
      draftPin: {
        lat: -13.1631,
        lng: -72.545,
        name: 'Machu Picchu',
        countryCode: 'PE',
        countryName: 'Peru',
        suggestedCategory: 'sight',
        isResolving: false,
      },
      bucketLists: [],
      defaultListId: 'missing-id',
    });

    const select = getListSelect();
    expect(select.value).toBe('');
    expect(select.options).toHaveLength(1);
    expect(select.options[0].textContent?.trim()).toBe(
      i18n.t('bucket.defaultListName'),
    );

    const saved: EmittedDraftPayload[] = [];
    fixture.componentInstance.saveToList.subscribe(payload =>
      saved.push(payload),
    );
    getSaveButton().click();

    expect(saved).toEqual([
      {
        listId: null,
        name: 'Machu Picchu',
        lat: -13.1631,
        lng: -72.545,
        countryCode: 'PE',
        countryName: 'Peru',
        category: 'sight',
        priority: 'normal',
      },
    ]);
  });

  it('defaults target list select to defaultListId when valid, else bucketLists[0].id', () => {
    renderCard({
      draftPin: {
        lat: 35.6762,
        lng: 139.6503,
        name: 'Tokyo Tower',
      },
      defaultListId: 'bl-2',
    });
    expect(getListSelect().value).toBe('bl-2');

    // Missing/unknown defaultListId falls back to bucketLists[0].id
    fixture.componentRef.setInput('defaultListId', 'non-existent');
    fixture.detectChanges();
    expect(getListSelect().value).toBe('bl-1');

    // Null defaultListId falls back to bucketLists[0].id
    fixture.componentRef.setInput('defaultListId', null);
    fixture.detectChanges();
    expect(getListSelect().value).toBe('bl-1');
  });

  it('preserves user-edited name, category, priority, and notes when reverse-geocoding finishes at the same coordinates, and resets on new coordinates', () => {
    renderCard({
      draftPin: {
        lat: 34.9858,
        lng: 135.7588,
        name: '',
        isResolving: true,
      },
    });

    const nameInput = getNameInput();
    nameInput.value = 'My Ramen Counter';
    nameInput.dispatchEvent(new Event('input'));

    findButtonByText(i18n.t('activityCat.food'))?.click();
    findButtonByText(i18n.t('bucket.priorityHigh'))?.click();

    const notesInput = getNotesInput();
    notesInput.value = 'Cash only, arrive before 6pm';
    notesInput.dispatchEvent(new Event('input'));

    const listSelect = getListSelect();
    listSelect.value = 'bl-2';
    listSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    // Reverse-geocoding resolves at the exact same coordinates
    fixture.componentRef.setInput('draftPin', {
      lat: 34.9858,
      lng: 135.7588,
      name: 'Kyoto Station',
      countryCode: 'JP',
      countryName: 'Japan',
      suggestedCategory: 'transit',
      isResolving: false,
    });
    fixture.detectChanges();

    expect(getNameInput().value).toBe('My Ramen Counter');
    expect(
      findButtonByText(i18n.t('activityCat.food'))?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      findButtonByText(i18n.t('bucket.priorityHigh'))?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(getNotesInput().value).toBe('Cash only, arrive before 6pm');
    expect(getListSelect().value).toBe('bl-2');

    // Moving pin to new coordinates resets all editable fields
    fixture.componentRef.setInput('draftPin', {
      lat: 48.8566,
      lng: 2.3522,
      name: 'Paris',
      countryCode: 'FR',
      countryName: 'France',
      suggestedCategory: 'activity',
      isResolving: false,
    });
    fixture.detectChanges();

    expect(getNameInput().value).toBe('Paris');
    expect(
      findButtonByText(i18n.t('activityCat.activity'))?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(
      findButtonByText(i18n.t('bucket.priorityNormal'))?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(getNotesInput().value).toBe('');
    expect(getListSelect().value).toBe('bl-1');
  });

  it('adopts late reverse-geocoded name and suggestedCategory when user has not edited them', () => {
    renderCard({
      draftPin: {
        lat: 35.0116,
        lng: 135.7681,
        name: '',
        isResolving: true,
      },
    });

    fixture.componentRef.setInput('draftPin', {
      lat: 35.0116,
      lng: 135.7681,
      name: 'Nishiki Market',
      countryCode: 'JP',
      countryName: 'Japan',
      suggestedCategory: 'food',
      isResolving: false,
    });
    fixture.detectChanges();

    expect(getNameInput().value).toBe('Nishiki Market');
    expect(
      findButtonByText(i18n.t('activityCat.food'))?.getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('emits createTrip with all captured fields on + New Trip click', () => {
    renderCard({
      draftPin: {
        lat: 36.3932,
        lng: 25.4615,
        name: 'Santorini',
        countryCode: 'GR',
        countryName: 'Greece',
        suggestedCategory: 'sight',
        isResolving: false,
      },
      defaultListId: 'bl-2',
    });

    findButtonByText(i18n.t('activityCat.lodging'))?.click();
    findButtonByText(i18n.t('bucket.prioritySomeday'))?.click();

    const notesInput = getNotesInput();
    notesInput.value = '  Sunset terrace in Oia  ';
    notesInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const created: EmittedDraftPayload[] = [];
    fixture.componentInstance.createTrip.subscribe(payload =>
      created.push(payload),
    );
    getNewTripButton().click();

    expect(created).toEqual([
      {
        listId: 'bl-2',
        name: 'Santorini',
        lat: 36.3932,
        lng: 25.4615,
        countryCode: 'GR',
        countryName: 'Greece',
        category: 'lodging',
        priority: 'someday',
        notes: 'Sunset terrace in Oia',
      },
    ]);
  });

  it('emits dismiss on close button click and non-prevented Escape key (preventing default)', () => {
    renderCard({
      draftPin: {
        lat: 35.6762,
        lng: 139.6503,
        name: 'Tokyo',
      },
    });

    let dismissCount = 0;
    fixture.componentInstance.dismiss.subscribe(() => dismissCount++);

    const closeBtn = fixture.nativeElement.querySelector(
      `button[aria-label="${i18n.t('draftPin.dismissAria')}"]`,
    ) as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();
    expect(dismissCount).toBe(1);

    // Pre-prevented Escape event must be ignored
    const preventedEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    preventedEvent.preventDefault();
    document.dispatchEvent(preventedEvent);
    expect(dismissCount).toBe(1);

    // Active Escape event emits dismiss and calls preventDefault()
    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(escEvent);
    expect(dismissCount).toBe(2);
    expect(escEvent.defaultPrevented).toBe(true);
  });

  it('ignores Escape without calling preventDefault when escapeDisabled is true or IME isComposing is true', () => {
    renderCard({
      draftPin: {
        lat: 35.6762,
        lng: 139.6503,
        name: 'Tokyo',
      },
    });

    let dismissCount = 0;
    fixture.componentInstance.dismiss.subscribe(() => dismissCount++);

    // escapeDisabled: true
    fixture.componentRef.setInput('escapeDisabled', true);
    fixture.detectChanges();
    const modalEscEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(modalEscEvent);
    expect(dismissCount).toBe(0);
    expect(modalEscEvent.defaultPrevented).toBe(false);

    // isComposing: true (even when escapeDisabled is false)
    fixture.componentRef.setInput('escapeDisabled', false);
    fixture.detectChanges();
    const composingEscEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
      isComposing: true,
    });
    document.dispatchEvent(composingEscEvent);
    expect(dismissCount).toBe(0);
    expect(composingEscEvent.defaultPrevented).toBe(false);

    // Neither flag set -> Escape emits dismiss and prevents default
    const activeEscEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(activeEscEvent);
    expect(dismissCount).toBe(1);
    expect(activeEscEvent.defaultPrevented).toBe(true);
  });

  it('renders read-only monospace coordinate pill with country badge and zero raw lat/lng inputs', () => {
    renderCard({
      draftPin: {
        lat: 35.0116,
        lng: 135.7681,
        name: 'Kyoto',
        countryCode: 'JP',
        countryName: 'Japan',
      },
    });

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('35.0116° N');
    expect(text).toContain('135.7681° E');
    expect(text).toContain('Japan');
    expect(
      fixture.nativeElement.querySelectorAll('input[type="number"]'),
    ).toHaveLength(0);
  });
});
