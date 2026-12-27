import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {MediaStorageService} from '../../../../core/services/media-storage.service';
import {TripService} from '../../../../core/services/trip.service';
import {PhotoFormModalComponent} from './photo-form-modal.component';

describe('PhotoFormModalComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PhotoFormModalComponent],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('switches between Upload File and Image URL modes and adds a URL photo', async () => {
    const fixture = TestBed.createComponent(PhotoFormModalComponent);
    const component = fixture.componentInstance;
    const tripService = TestBed.inject(TripService);
    const closeSpy = vi.fn<() => void>();

    fixture.componentRef.setInput('tripId', '2');
    component.closeModal.subscribe(closeSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const urlTab = Array.from(el.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Image URL'),
    );
    expect(urlTab).toBeDefined();
    urlTab!.click();
    fixture.detectChanges();

    // Invalid URL fails validation
    component.photoForm.patchValue({url: 'ftp://invalid'});
    component.photoForm.controls.url.markAsTouched();
    fixture.detectChanges();
    expect(el.textContent).toContain('valid http:// or https://');

    // Valid URL submits and persists
    component.photoForm.patchValue({
      url: 'https://example.com/kyoto.jpg',
      caption: 'Kyoto Sunset',
    });
    fixture.detectChanges();
    await component.onSubmit();

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(tripService.getTrip('2')!.photos[0]).toMatchObject({
      url: 'https://example.com/kyoto.jpg',
      caption: 'Kyoto Sunset',
    });
    expect(tripService.getTrip('2')!.photos[0].mediaId).toBeUndefined();
  });

  it('validates uploaded files and saves offline photo blobs to TripService', async () => {
    const mediaStorage = TestBed.inject(MediaStorageService);
    const tripService = TestBed.inject(TripService);

    vi.spyOn(mediaStorage, 'preparePhotoBlob').mockResolvedValue({
      blob: new Blob(['compressed'], {type: 'image/jpeg'}),
      mimeType: 'image/jpeg',
      fileName: 'temple.jpg',
      sizeBytes: 1024,
      originalSizeBytes: 4096,
    });
    const saveSpy = vi.spyOn(mediaStorage, 'saveBlob').mockResolvedValue({
      mediaId: 'media-123',
      mimeType: 'image/jpeg',
      fileName: 'temple.jpg',
      sizeBytes: 1024,
    });

    const fixture = TestBed.createComponent(PhotoFormModalComponent);
    const component = fixture.componentInstance;
    const closeSpy = vi.fn<() => void>();
    fixture.componentRef.setInput('tripId', '2');
    component.closeModal.subscribe(closeSpy);
    fixture.detectChanges();

    // Reject invalid MIME type
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#photoFileInput')!;
    const badFile = new File(['x'], 'bad.pdf', {type: 'application/pdf'});
    Object.defineProperty(input, 'files', {value: [badFile], configurable: true});
    input.dispatchEvent(new Event('change'));
    await Promise.resolve();
    fixture.detectChanges();
    expect(el.textContent).toContain('JPG, PNG, WebP, or GIF');

    // Accept valid PNG file and save
    const goodFile = new File(['img-bytes'], 'temple.png', {type: 'image/png'});
    Object.defineProperty(input, 'files', {value: [goodFile], configurable: true});
    input.dispatchEvent(new Event('change'));
    await new Promise(resolve => setTimeout(resolve, 10));
    fixture.detectChanges();
    expect(el.textContent).toContain('4.0 KB → 1.0 KB');

    component.photoForm.patchValue({caption: 'Kiyomizu-dera'});
    await component.onSubmit();

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(tripService.getTrip('2')!.photos[0]).toMatchObject({
      mediaId: 'media-123',
      mimeType: 'image/jpeg',
      sizeBytes: 1024,
      caption: 'Kiyomizu-dera',
    });
    expect(tripService.getTrip('2')!.photos[0].url).toBeUndefined();
  });
});
