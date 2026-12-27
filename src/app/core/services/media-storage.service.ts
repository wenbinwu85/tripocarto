import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {generateId} from '../utils/trip-reviver.utils';

export const MEDIA_DB_NAME = 'tripocarto-media-v1';
export const MEDIA_STORE_NAME = 'blobs';
export const MEDIA_DB_VERSION = 1;

export const MAX_IMAGE_EDGE_PX = 1600;
export const IMAGE_JPEG_QUALITY = 0.82;
export const MAX_PHOTO_RAW_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_PHOTO_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_DOCUMENT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export type MediaValidationError = 'invalidType' | 'tooLarge' | null;

export interface StoredMediaRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

export interface MediaSaveResult {
  mediaId: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

export interface PreparedPhotoBlob {
  blob: Blob;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  originalSizeBytes: number;
}

export interface StorageEstimateInfo {
  mediaCount: number;
  mediaBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

/**
 * Scales width/height proportionally so the longest edge does not exceed maxEdge.
 * Never upscales images that already fit within maxEdge.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_IMAGE_EDGE_PX,
): {width: number; height: number} {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1;
  const safeMax = Number.isFinite(maxEdge) && maxEdge > 0 ? maxEdge : MAX_IMAGE_EDGE_PX;
  const longest = Math.max(safeW, safeH);
  if (longest <= safeMax) {
    return {width: Math.round(safeW), height: Math.round(safeH)};
  }
  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Formats a byte count into B, KB, or MB for storage health UI readouts.
 */
export function formatByteSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function toJpegFileName(originalName: string): string {
  const trimmed = originalName.trim() || 'photo';
  const dot = trimmed.lastIndexOf('.');
  const base = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  return `${base}.jpg`;
}

@Injectable({providedIn: 'root'})
export class MediaStorageService implements OnDestroy {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly objectUrls = signal<Record<string, string>>({});
  readonly mediaCount = signal(0);
  readonly mediaBytes = signal(0);
  readonly quotaBytes = signal<number | null>(null);
  readonly usageBytes = signal<number | null>(null);

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private readonly memoryFallback = new Map<string, StoredMediaRecord>();
  private useMemoryFallback = false;

  private readonly objectUrlCache = new Map<string, string>();
  private readonly inFlightUrls = new Map<string, Promise<string | null>>();

  ngOnDestroy(): void {
    for (const url of this.objectUrlCache.values()) {
      if (this.isBrowser && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    }
    this.objectUrlCache.clear();
    this.inFlightUrls.clear();
    this.objectUrls.set({});
  }

  validatePhotoFile(file: File): MediaValidationError {
    if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
      return 'invalidType';
    }
    if (file.size > MAX_PHOTO_RAW_BYTES) {
      return 'tooLarge';
    }
    return null;
  }

  validateDocumentFile(file: File): MediaValidationError {
    if (!ALLOWED_DOCUMENT_TYPES.has(file.type)) {
      return 'invalidType';
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      return 'tooLarge';
    }
    return null;
  }

  async preparePhotoBlob(file: File): Promise<PreparedPhotoBlob> {
    const original: PreparedPhotoBlob = {
      blob: file,
      mimeType: file.type || 'image/jpeg',
      fileName: file.name || 'photo.jpg',
      sizeBytes: file.size,
      originalSizeBytes: file.size,
    };

    // Preserve animated GIFs and skip compression if DOM canvas APIs are unavailable
    if (
      !this.isBrowser ||
      file.type === 'image/gif' ||
      typeof document === 'undefined' ||
      typeof Image === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return original;
    }

    const tempUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = tempUrl;
      });

      const {width, height} = computeScaledDimensions(
        img.naturalWidth,
        img.naturalHeight,
        MAX_IMAGE_EDGE_PX,
      );
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return original;

      ctx.drawImage(img, 0, 0, width, height);
      const compressed = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(resolve, 'image/jpeg', IMAGE_JPEG_QUALITY),
      );
      if (!compressed || compressed.size <= 0 || compressed.size >= file.size) {
        return original;
      }

      return {
        blob: compressed,
        mimeType: 'image/jpeg',
        fileName: toJpegFileName(file.name),
        sizeBytes: compressed.size,
        originalSizeBytes: file.size,
      };
    } catch {
      return original;
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
  }

  async saveBlob(
    blob: Blob,
    metadata: {mimeType: string; fileName: string},
  ): Promise<MediaSaveResult> {
    const id = generateId();
    const record: StoredMediaRecord = {
      id,
      blob,
      mimeType: metadata.mimeType || blob.type || 'application/octet-stream',
      fileName: metadata.fileName || id,
      sizeBytes: blob.size,
      createdAt: new Date().toISOString(),
    };

    const db = await this.openDb();
    if (!db) {
      this.memoryFallback.set(id, record);
    } else {
      await this.putInDb(db, record);
    }

    if (
      record.mimeType.startsWith('image/') &&
      this.isBrowser &&
      typeof URL.createObjectURL === 'function'
    ) {
      const objectUrl = URL.createObjectURL(record.blob);
      this.objectUrlCache.set(id, objectUrl);
      this.objectUrls.update(map => ({...map, [id]: objectUrl}));
    }

    await this.refreshStorageStats();
    return {
      mediaId: id,
      mimeType: record.mimeType,
      fileName: record.fileName,
      sizeBytes: record.sizeBytes,
    };
  }

  async savePhotoFile(file: File): Promise<MediaSaveResult> {
    const err = this.validatePhotoFile(file);
    if (err) {
      throw new Error(err);
    }
    const prepared = await this.preparePhotoBlob(file);
    return this.saveBlob(prepared.blob, {
      mimeType: prepared.mimeType,
      fileName: prepared.fileName,
    });
  }

  async saveDocumentFile(file: File): Promise<MediaSaveResult> {
    const err = this.validateDocumentFile(file);
    if (err) {
      throw new Error(err);
    }
    if (file.type.startsWith('image/')) {
      const prepared = await this.preparePhotoBlob(file);
      return this.saveBlob(prepared.blob, {
        mimeType: prepared.mimeType,
        fileName: prepared.fileName,
      });
    }
    return this.saveBlob(file, {
      mimeType: file.type || 'application/pdf',
      fileName: file.name || 'document.pdf',
    });
  }

  async getRecord(mediaId: string): Promise<StoredMediaRecord | null> {
    const db = await this.openDb();
    if (!db) {
      return this.memoryFallback.get(mediaId) ?? null;
    }
    return this.getFromDb(db, mediaId);
  }

  async ensureObjectUrl(mediaId: string): Promise<string | null> {
    if (!mediaId) return null;
    const cached = this.objectUrlCache.get(mediaId);
    if (cached) return cached;

    const existing = this.inFlightUrls.get(mediaId);
    if (existing) return existing;

    const promise = this.getRecord(mediaId)
      .then(record => {
        if (!record) return null;
        if (!this.isBrowser || typeof URL.createObjectURL !== 'function') {
          return null;
        }
        const url = URL.createObjectURL(record.blob);
        this.objectUrlCache.set(mediaId, url);
        this.objectUrls.update(map => ({...map, [mediaId]: url}));
        return url;
      })
      .catch(() => null)
      .finally(() => {
        this.inFlightUrls.delete(mediaId);
      });

    this.inFlightUrls.set(mediaId, promise);
    return promise;
  }

  revokeObjectUrl(mediaId: string): void {
    const url = this.objectUrlCache.get(mediaId);
    if (url) {
      if (this.isBrowser && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
      this.objectUrlCache.delete(mediaId);
      this.objectUrls.update(map => {
        if (!(mediaId in map)) return map;
        const next = {...map};
        delete next[mediaId];
        return next;
      });
    }
  }

  async deleteMedia(mediaId: string): Promise<void> {
    this.revokeObjectUrl(mediaId);
    const db = await this.openDb();
    if (!db) {
      this.memoryFallback.delete(mediaId);
    } else {
      await this.deleteFromDb(db, mediaId);
    }
    await this.refreshStorageStats();
  }

  async pruneOrphans(referencedIds: ReadonlySet<string>): Promise<number> {
    const records = await this.getAllRecords();
    const toDelete = records.filter(rec => !referencedIds.has(rec.id));
    if (toDelete.length === 0) {
      await this.refreshStorageStats();
      return 0;
    }

    const db = await this.openDb();
    for (const rec of toDelete) {
      this.revokeObjectUrl(rec.id);
      if (!db) {
        this.memoryFallback.delete(rec.id);
      } else {
        await this.deleteFromDb(db, rec.id);
      }
    }

    await this.refreshStorageStats();
    return toDelete.length;
  }

  async refreshStorageStats(): Promise<StorageEstimateInfo> {
    const records = await this.getAllRecords();
    const count = records.length;
    const totalBytes = records.reduce(
      (sum, rec) => sum + (Number.isFinite(rec.sizeBytes) ? rec.sizeBytes : 0),
      0,
    );

    let quotaBytes: number | null = null;
    let usageBytes: number | null = null;
    if (
      this.isBrowser &&
      typeof navigator !== 'undefined' &&
      typeof navigator.storage?.estimate === 'function'
    ) {
      try {
        const estimate = await navigator.storage.estimate();
        quotaBytes =
          typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)
            ? estimate.quota
            : null;
        usageBytes =
          typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)
            ? estimate.usage
            : null;
      } catch {
        // Ignore storage estimate permission/support errors
      }
    }

    this.mediaCount.set(count);
    this.mediaBytes.set(totalBytes);
    this.quotaBytes.set(quotaBytes);
    this.usageBytes.set(usageBytes);

    return {mediaCount: count, mediaBytes: totalBytes, quotaBytes, usageBytes};
  }

  private async getAllRecords(): Promise<StoredMediaRecord[]> {
    const db = await this.openDb();
    if (!db) {
      return [...this.memoryFallback.values()];
    }
    return new Promise<StoredMediaRecord[]>(resolve => {
      try {
        const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
        const store = tx.objectStore(MEDIA_STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () =>
          resolve(Array.isArray(req.result) ? (req.result as StoredMediaRecord[]) : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (
      !this.isBrowser ||
      this.useMemoryFallback ||
      typeof indexedDB === 'undefined'
    ) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>(resolve => {
      try {
        const request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
            db.createObjectStore(MEDIA_STORE_NAME, {keyPath: 'id'});
          }
        };
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          this.useMemoryFallback = true;
          this.dbPromise = null;
          resolve(null);
        };
      } catch {
        this.useMemoryFallback = true;
        this.dbPromise = null;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private putInDb(db: IDBDatabase, record: StoredMediaRecord): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed'));
    });
  }

  private getFromDb(
    db: IDBDatabase,
    id: string,
  ): Promise<StoredMediaRecord | null> {
    return new Promise<StoredMediaRecord | null>(resolve => {
      try {
        const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
        const store = tx.objectStore(MEDIA_STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () =>
          resolve((req.result as StoredMediaRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private deleteFromDb(db: IDBDatabase, id: string): Promise<void> {
    return new Promise<void>(resolve => {
      try {
        const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MEDIA_STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
