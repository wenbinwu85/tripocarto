import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {TRIP_COLOR_SWATCHES} from '../../../../core/utils/trip-presets';
import {BucketListModalComponent} from './bucket-list-modal.component';

describe('BucketListModalComponent', () => {
  let tripService: TripService;
  let i18n: I18nService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [BucketListModalComponent],
    }).compileComponents();
    tripService = TestBed.inject(TripService);
    i18n = TestBed.inject(I18nService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders TRIP_COLOR_SWATCHES buttons and updates form color when a swatch is clicked', () => {
    const fixture = TestBed.createComponent(BucketListModalComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const swatchButtons = Array.from(
      el.querySelectorAll('button[data-color-swatch]'),
    ) as HTMLButtonElement[];

    expect(swatchButtons.length).toBe(TRIP_COLOR_SWATCHES.length);

    const target = TRIP_COLOR_SWATCHES[1]; // Terracotta #d95d39
    swatchButtons[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.listForm.controls.color.value).toBe(
      target.hex,
    );
    expect(swatchButtons[1].getAttribute('aria-pressed')).toBe('true');
    expect(swatchButtons[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('saves optional description via addBucketList and emits closeModal', () => {
    const fixture = TestBed.createComponent(BucketListModalComponent);
    const component = fixture.componentInstance;
    const closeSpy = vi.fn<() => void>();
    component.closeModal.subscribe(closeSpy);
    const addSpy = vi.spyOn(tripService, 'addBucketList');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const nameInput = el.querySelector('#listName') as HTMLInputElement;
    const descInput = el.querySelector(
      '#listDescription',
    ) as HTMLTextAreaElement;
    expect(nameInput).not.toBeNull();
    expect(descInput).not.toBeNull();

    nameInput.value = '  Winter Escapes  ';
    nameInput.dispatchEvent(new Event('input'));
    descInput.value = '  Cozy cabins and alpine towns  ';
    descInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const swatches = Array.from(
      el.querySelectorAll('button[data-color-swatch]'),
    ) as HTMLButtonElement[];
    swatches[2].click(); // Teal #0d9488
    fixture.detectChanges();

    const form = el.querySelector('#bucket-list-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(addSpy).toHaveBeenCalledWith(
      'Winter Escapes',
      TRIP_COLOR_SWATCHES[2].hex,
      'Cozy cabins and alpine towns',
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
    const created = tripService
      .bucketLists()
      .find(l => l.name === 'Winter Escapes');
    expect(created?.description).toBe('Cozy cabins and alpine towns');
    expect(created?.color).toBe(TRIP_COLOR_SWATCHES[2].hex);
  });

  it('pre-populates and updates existing list metadata including clearing description', () => {
    const created = tripService.addBucketList(
      'Foodie Spots',
      '#2563eb',
      'Bakeries and markets',
    ) as BucketList;
    const updateSpy = vi.spyOn(tripService, 'updateBucketList');

    const fixture = TestBed.createComponent(BucketListModalComponent);
    fixture.componentRef.setInput('list', created);
    const closeSpy = vi.fn<() => void>();
    fixture.componentInstance.closeModal.subscribe(closeSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const nameInput = el.querySelector('#listName') as HTMLInputElement;
    const descInput = el.querySelector(
      '#listDescription',
    ) as HTMLTextAreaElement;

    expect(nameInput.value).toBe('Foodie Spots');
    expect(descInput.value).toBe('Bakeries and markets');

    descInput.value = '';
    descInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const form = el.querySelector('#bucket-list-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(updateSpy).toHaveBeenCalledWith(
      created.id,
      'Foodie Spots',
      '#2563eb',
      '',
    );
    const updated = tripService.bucketLists().find(l => l.id === created.id);
    expect(updated?.description).toBeUndefined();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('shows inline delete confirmation, cancels on No, and deletes list on Yes emitting closeModal', () => {
    const existing = tripService.addBucketList('Old List', '#7c3aed')!;
    const deleteSpy = vi.spyOn(tripService, 'deleteBucketList');

    const fixture = TestBed.createComponent(BucketListModalComponent);
    fixture.componentRef.setInput('list', existing);
    const closeSpy = vi.fn<() => void>();
    fixture.componentInstance.closeModal.subscribe(closeSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const findButton = (label: string) =>
      Array.from(el.querySelectorAll('button')).find(
        b => b.textContent?.trim() === label,
      );

    findButton(i18n.t('common.delete'))?.click();
    fixture.detectChanges();
    expect(el.textContent).toContain(i18n.t('bucketModal.deleteConfirm'));
    expect(deleteSpy).not.toHaveBeenCalled();

    findButton(i18n.t('common.no'))?.click();
    fixture.detectChanges();
    expect(el.textContent).not.toContain(i18n.t('bucketModal.deleteConfirm'));
    expect(deleteSpy).not.toHaveBeenCalled();

    findButton(i18n.t('common.delete'))?.click();
    fixture.detectChanges();
    findButton(i18n.t('common.yes'))?.click();
    fixture.detectChanges();

    expect(deleteSpy).toHaveBeenCalledWith(existing.id);
    expect(tripService.bucketLists().some(l => l.id === existing.id)).toBe(
      false,
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects whitespace-only list names and disables submit', () => {
    const fixture = TestBed.createComponent(BucketListModalComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const nameInput = el.querySelector('#listName') as HTMLInputElement;
    nameInput.value = '   ';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const submitBtn = el.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(fixture.componentInstance.listForm.controls.name.invalid).toBe(true);
    expect(submitBtn.disabled).toBe(true);
  });

  it('keeps color swatches, custom color label, and delete confirmation buttons at >= 40px targets without sm: shrinking', () => {
    const existing = tripService.addBucketList('Touch Target List', '#2563eb')!;
    const fixture = TestBed.createComponent(BucketListModalComponent);
    fixture.componentRef.setInput('list', existing);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const swatches = Array.from(
      el.querySelectorAll('button[data-color-swatch]'),
    ) as HTMLButtonElement[];
    for (const swatch of swatches) {
      expect(swatch.className).toContain('h-10');
      expect(swatch.className).toContain('w-10');
      expect(swatch.className).not.toContain('sm:h-8');
      expect(swatch.className).not.toContain('sm:w-8');
    }

    const customColorLabel = el.querySelector('input#color')?.parentElement;
    expect(customColorLabel?.className).toContain('min-h-10');
    expect(customColorLabel?.className).not.toContain('sm:min-h-8');

    const findButton = (label: string) =>
      Array.from(el.querySelectorAll('button')).find(
        b => b.textContent?.trim() === label,
      );
    const deleteBtn = findButton(i18n.t('common.delete'));
    expect(deleteBtn?.className).toContain('hover:text-red-700');
    expect(deleteBtn?.className).toContain('dark:hover:text-red-400');
    deleteBtn?.click();
    fixture.detectChanges();

    const noBtn = findButton(i18n.t('common.no'));
    const yesBtn = findButton(i18n.t('common.yes'));
    expect(noBtn?.className).toContain('min-h-10');
    expect(noBtn?.className).not.toContain('sm:min-h-9');
    expect(yesBtn?.className).toContain('min-h-10');
    expect(yesBtn?.className).not.toContain('sm:min-h-9');
  });
});
