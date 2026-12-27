import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {BucketList, Trip} from '../models/trip.model';
import {
  createDefaultBucketLists,
  createDefaultTrips,
} from '../utils/default-data.utils';
import {
  isRecord,
  reviveBucketList,
  reviveTrip,
} from '../utils/trip-reviver.utils';
import {I18nService} from './i18n.service';

export const V3_KEY_PREFIX = 'tripocarto:v3:';
export const V3_META_KEY = 'tripocarto:v3:meta';
export const V3_BUCKETS_KEY = 'tripocarto:v3:buckets';
export const V3_TRIP_KEY_PREFIX = 'tripocarto:v3:trip:';

const SAVE_DEBOUNCE_MS = 150;

interface StorageMetaV3 {
  schemaVersion: 3;
  tripIds: string[];
  updatedAt: string;
}

export interface LoadedTripData {
  trips: Trip[];
  bucketLists: BucketList[];
}

export type ExternalSyncHandler = (data: {
  trips: Trip[];
  bucketLists: BucketList[];
}) => void;

@Injectable({providedIn: 'root'})
export class TripStorageService implements OnDestroy {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly i18n = inject(I18nService);

  readonly status = signal<'saved' | 'saving' | 'error'>('saved');
  readonly errorMessage = signal<string | null>(null);
  readonly lastSavedAt = signal<Date | null>(null);
  readonly bytesUsed = signal<number>(0);

  private dirtyTrips = new Map<string, Trip>();
  private deletedTripIds = new Set<string>();
  private dirtyBucketLists: BucketList[] | null = null;
  private knownTripIds: string[] = [];
  private metaDirty = false;
  private pendingFullReplace = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private externalSyncHandler: ExternalSyncHandler | null = null;

  private readonly onPageHide = () => this.flush();
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.flush();
    }
  };
  private readonly onStorageEvent = (event: StorageEvent) => {
    if (!event.key || !event.key.startsWith(V3_KEY_PREFIX)) return;
    if (!this.externalSyncHandler) return;
    const reloaded = this.readV3Data();
    if (reloaded) {
      this.knownTripIds = reloaded.trips.map(t => t.id);
      this.recomputeBytesUsed();
      this.externalSyncHandler(reloaded);
    }
  };

  constructor() {
    if (this.isBrowser) {
      window.addEventListener('pagehide', this.onPageHide);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      window.addEventListener('storage', this.onStorageEvent);
    }
  }

  ngOnDestroy(): void {
    this.flush();
    if (this.isBrowser) {
      window.removeEventListener('pagehide', this.onPageHide);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      window.removeEventListener('storage', this.onStorageEvent);
    }
  }

  registerExternalSyncHandler(handler: ExternalSyncHandler): void {
    this.externalSyncHandler = handler;
  }

  loadInitialData(): LoadedTripData {
    const activeLocale = this.i18n.locale();
    if (!this.isBrowser) {
      return {
        trips: createDefaultTrips(activeLocale),
        bucketLists: createDefaultBucketLists(activeLocale),
      };
    }

    const v3 = this.readV3Data();
    if (v3) {
      this.knownTripIds = v3.trips.map(t => t.id);
      this.recomputeBytesUsed();
      return v3;
    }

    const defaults = {
      trips: createDefaultTrips(activeLocale),
      bucketLists: createDefaultBucketLists(activeLocale),
    };
    this.knownTripIds = defaults.trips.map(t => t.id);
    this.recomputeBytesUsed();
    return defaults;
  }

  scheduleTripSave(trip: Trip): void {
    if (!this.isBrowser) return;
    this.deletedTripIds.delete(trip.id);
    this.dirtyTrips.set(trip.id, trip);
    if (!this.knownTripIds.includes(trip.id)) {
      this.knownTripIds = [...this.knownTripIds, trip.id];
      this.metaDirty = true;
    }
    this.scheduleFlush();
  }

  scheduleTripDelete(tripId: string): void {
    if (!this.isBrowser) return;
    this.dirtyTrips.delete(tripId);
    this.deletedTripIds.add(tripId);
    if (this.knownTripIds.includes(tripId)) {
      this.knownTripIds = this.knownTripIds.filter(id => id !== tripId);
      this.metaDirty = true;
    }
    this.scheduleFlush();
  }

  scheduleBucketListsSave(bucketLists: BucketList[]): void {
    if (!this.isBrowser) return;
    this.dirtyBucketLists = bucketLists;
    this.scheduleFlush();
  }

  scheduleFullSync(trips: Trip[], bucketLists: BucketList[]): void {
    if (!this.isBrowser) return;
    this.pendingFullReplace = true;
    this.dirtyTrips.clear();
    this.deletedTripIds.clear();

    const nextIds = trips.map(t => t.id);
    const nextIdSet = new Set(nextIds);
    for (const prevId of this.knownTripIds) {
      if (!nextIdSet.has(prevId)) {
        this.deletedTripIds.add(prevId);
      }
    }
    for (const trip of trips) {
      this.dirtyTrips.set(trip.id, trip);
    }
    this.knownTripIds = nextIds;
    this.dirtyBucketLists = bucketLists;
    this.metaDirty = true;
    this.scheduleFlush();
  }

  flush(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (!this.isBrowser) return;
    const hasWork =
      this.dirtyTrips.size > 0 ||
      this.deletedTripIds.size > 0 ||
      this.dirtyBucketLists !== null ||
      this.metaDirty ||
      this.pendingFullReplace;

    if (!hasWork) return;

    try {
      if (this.pendingFullReplace) {
        const keepKeys = new Set(
          this.knownTripIds.map(id => `${V3_TRIP_KEY_PREFIX}${id}`),
        );
        const existingKeysToDelete: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key?.startsWith(V3_TRIP_KEY_PREFIX) && !keepKeys.has(key)) {
            existingKeysToDelete.push(key);
          }
        }
        for (const key of existingKeysToDelete) {
          localStorage.removeItem(key);
        }
      }

      for (const tripId of this.deletedTripIds) {
        localStorage.removeItem(`${V3_TRIP_KEY_PREFIX}${tripId}`);
      }

      for (const [tripId, trip] of this.dirtyTrips) {
        localStorage.setItem(
          `${V3_TRIP_KEY_PREFIX}${tripId}`,
          JSON.stringify(trip),
        );
      }

      if (this.dirtyBucketLists !== null) {
        localStorage.setItem(
          V3_BUCKETS_KEY,
          JSON.stringify(this.dirtyBucketLists),
        );
      }

      if (this.metaDirty) {
        const meta: StorageMetaV3 = {
          schemaVersion: 3,
          tripIds: this.knownTripIds,
          updatedAt: new Date().toISOString(),
        };
        localStorage.setItem(V3_META_KEY, JSON.stringify(meta));
      }

      this.dirtyTrips.clear();
      this.deletedTripIds.clear();
      this.dirtyBucketLists = null;
      this.metaDirty = false;
      this.pendingFullReplace = false;

      this.errorMessage.set(null);
      this.lastSavedAt.set(new Date());
      this.status.set('saved');
      this.recomputeBytesUsed();
    } catch (err) {
      this.status.set('error');
      this.errorMessage.set(this.formatStorageError(err));
    }
  }

  private scheduleFlush(): void {
    this.status.set('saving');
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.flush();
    }, SAVE_DEBOUNCE_MS);
  }

  private readV3Data(): {trips: Trip[]; bucketLists: BucketList[]} | null {
    try {
      const rawMeta = localStorage.getItem(V3_META_KEY);
      if (!rawMeta) return null;
      const parsedMeta: unknown = JSON.parse(rawMeta);
      if (
        !isRecord(parsedMeta) ||
        parsedMeta['schemaVersion'] !== 3 ||
        !Array.isArray(parsedMeta['tripIds'])
      ) {
        return null;
      }

      const trips: Trip[] = [];
      for (const id of parsedMeta['tripIds']) {
        if (typeof id !== 'string') continue;
        const rawTrip = localStorage.getItem(`${V3_TRIP_KEY_PREFIX}${id}`);
        if (!rawTrip) continue;
        try {
          const revived = reviveTrip(JSON.parse(rawTrip));
          if (revived) trips.push(revived);
        } catch {
          // Skip a single corrupted trip record without losing the others
        }
      }

      const validTripIds = new Set(trips.map(t => t.id));
      const activeLocale = this.i18n.locale();
      let bucketLists = createDefaultBucketLists(activeLocale);
      const rawBuckets = localStorage.getItem(V3_BUCKETS_KEY);
      if (rawBuckets) {
        try {
          const parsedBuckets: unknown = JSON.parse(rawBuckets);
          if (Array.isArray(parsedBuckets)) {
            const revivedBuckets = parsedBuckets
              .map(raw => reviveBucketList(raw, validTripIds))
              .filter((b): b is BucketList => b !== null);
            bucketLists =
              parsedBuckets.length > 0 && revivedBuckets.length === 0
                ? createDefaultBucketLists(activeLocale)
                : revivedBuckets;
          }
        } catch {
          bucketLists = createDefaultBucketLists(activeLocale);
        }
      }

      return {trips, bucketLists};
    } catch {
      return null;
    }
  }

  private recomputeBytesUsed(): void {
    if (!this.isBrowser) return;
    try {
      let bytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(V3_KEY_PREFIX)) continue;
        const val = localStorage.getItem(key) ?? '';
        bytes += (key.length + val.length) * 2;
      }
      this.bytesUsed.set(bytes);
    } catch {
      // Ignore measurement errors
    }
  }

  private formatStorageError(err: unknown): string {
    if (
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22)
    ) {
      return this.i18n.t('storage.quotaExceeded');
    }
    return this.i18n.t('storage.saveFailed');
  }
}
