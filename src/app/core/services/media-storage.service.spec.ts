import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  MAX_DOCUMENT_BYTES,
  MAX_PHOTO_RAW_BYTES,
  MediaStorageService,
  computeScaledDimensions,
  formatByteSize,
} from './media-storage.service';

describe('MediaStorageService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes scaled dimensions proportionally without upscaling', () => {
    expect(computeScaledDimensions(3200, 1600, 1600)).toEqual({
      width: 1600,
      height: 800,
    });
    expect(computeScaledDimensions(1000, 2000, 1600)).toEqual({
      width: 800,
      height: 1600,
    });
    expect(computeScaledDimensions(800, 600, 1600)).toEqual({
      width: 800,
      height: 600,
    });
    expect(computeScaledDimensions(1600, 1600, 1600)).toEqual({
      width: 1600,
      height: 1600,
    });
    expect(computeScaledDimensions(0, -5, 1600)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('formats byte sizes in B, KB, and MB', () => {
    expect(formatByteSize(0)).toBe('0 B');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(1536 * 1024)).toBe('1.50 MB');
  });

  it('validates photo and document MIME types and size limits', () => {
    const service = TestBed.inject(MediaStorageService);

    expect(
      service.validatePhotoFile(
        new File([new Uint8Array(10)], 'ok.png', {type: 'image/png'}),
      ),
    ).toBeNull();
    expect(
      service.validatePhotoFile(
        new File([new Uint8Array(10)], 'doc.pdf', {type: 'application/pdf'}),
      ),
    ).toBe('invalidType');

    const bigPhoto = new File([new Uint8Array(1)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    Object.defineProperty(bigPhoto, 'size', {value: MAX_PHOTO_RAW_BYTES + 1});
    expect(service.validatePhotoFile(bigPhoto)).toBe('tooLarge');

    expect(
      service.validateDocumentFile(
        new File([new Uint8Array(10)], 'ticket.pdf', {type: 'application/pdf'}),
      ),
    ).toBeNull();
    expect(
      service.validateDocumentFile(
        new File([new Uint8Array(10)], 'anim.gif', {type: 'image/gif'}),
      ),
    ).toBe('invalidType');

    const bigDoc = new File([new Uint8Array(1)], 'huge.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(bigDoc, 'size', {value: MAX_DOCUMENT_BYTES + 1});
    expect(service.validateDocumentFile(bigDoc)).toBe('tooLarge');
  });

  it('stores blobs, manages object URLs, refreshes stats, deletes, and prunes orphans', async () => {
    const service = TestBed.inject(MediaStorageService);
    const savedA = await service.saveBlob(new Blob(['hello-a'], {type: 'image/png'}), {
      mimeType: 'image/png',
      fileName: 'a.png',
    });
    const savedB = await service.saveBlob(
      new Blob(['%PDF-1.4-test'], {type: 'application/pdf'}),
      {
        mimeType: 'application/pdf',
        fileName: 'b.pdf',
      },
    );

    expect(await service.getRecord(savedA.mediaId)).toMatchObject({
      id: savedA.mediaId,
      fileName: 'a.png',
      mimeType: 'image/png',
    });
    expect(service.mediaCount()).toBe(2);
    expect(service.mediaBytes()).toBe(savedA.sizeBytes + savedB.sizeBytes);

    // Ensure object URL helper caches URLs when available in environment
    if (typeof URL.createObjectURL === 'function') {
      const urlB = await service.ensureObjectUrl(savedB.mediaId);
      expect(urlB).toBeTruthy();
      expect(service.objectUrls()[savedB.mediaId]).toBe(urlB);
      service.revokeObjectUrl(savedB.mediaId);
      expect(service.objectUrls()[savedB.mediaId]).toBeUndefined();
    }

    // Prune keeping only savedA
    const pruned = await service.pruneOrphans(new Set([savedA.mediaId]));
    expect(pruned).toBe(1);
    expect(await service.getRecord(savedB.mediaId)).toBeNull();
    expect(await service.getRecord(savedA.mediaId)).not.toBeNull();
    expect(service.mediaCount()).toBe(1);

    await service.deleteMedia(savedA.mediaId);
    expect(await service.getRecord(savedA.mediaId)).toBeNull();
    expect(service.mediaCount()).toBe(0);
    expect(service.mediaBytes()).toBe(0);
  });
});
