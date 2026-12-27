import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList, Trip} from '../models/trip.model';
import {
  TripStorageService,
  V2_BUCKETS_KEY,
  V2_META_KEY,
  V2_TRIP_KEY_PREFIX,
} from './trip-storage.service';

function makeTrip(id: string, name: string): Trip {
  return {
    id,
    name,
    description: `Desc for ${name}`,
    status: 'planned',
    color: '#2563eb',
    locations: [],
    notes: '',
    links: [],
    photos: [],
  };
}

function makeBucket(id: string, name: string): BucketList {
  return {
    id,
    name,
    color: '#d95d39',
    items: [],
  };
}

describe('TripStorageService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('writes only dirty trip keys and does not rewrite untouched trips or buckets', () => {
    const storage = TestBed.inject(TripStorageService);
    const trip1 = makeTrip('t1', 'Rome');
    const trip2 = makeTrip('t2', 'Tokyo');
    const buckets = [makeBucket('b1', 'Asia')];

    storage.scheduleFullSync([trip1, trip2], buckets);
    storage.flush();

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    storage.scheduleTripSave({...trip1, name: 'Rome Updated'});
    storage.flush();

    const writtenKeys = setItemSpy.mock.calls.map(call => call[0]);
    expect(writtenKeys).toEqual([`${V2_TRIP_KEY_PREFIX}t1`]);
    expect(writtenKeys).not.toContain(`${V2_TRIP_KEY_PREFIX}t2`);
    expect(writtenKeys).not.toContain(V2_BUCKETS_KEY);
    expect(writtenKeys).not.toContain(V2_META_KEY);
  });

  it('coalesces rapid writes within the 150ms debounce window', () => {
    vi.useFakeTimers();
    const storage = TestBed.inject(TripStorageService);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    storage.scheduleTripSave(makeTrip('t1', 'Draft 1'));
    expect(storage.status()).toBe('saving');
    storage.scheduleTripSave(makeTrip('t1', 'Draft 2'));
    storage.scheduleTripSave(makeTrip('t1', 'Final'));

    vi.advanceTimersByTime(100);
    expect(setItemSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60);
    const tripWrites = setItemSpy.mock.calls.filter(
      call => call[0] === `${V2_TRIP_KEY_PREFIX}t1`,
    );
    expect(tripWrites.length).toBe(1);
    expect(tripWrites[0][1]).toContain('Final');
    expect(storage.status()).toBe('saved');
    expect(storage.lastSavedAt()).not.toBeNull();
  });

  it('recovers from malformed v2 meta and skips corrupted individual trip records', () => {
    localStorage.setItem(
      V2_META_KEY,
      JSON.stringify({
        schemaVersion: 2,
        tripIds: ['good', 'bad'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V2_TRIP_KEY_PREFIX}good`,
      JSON.stringify(makeTrip('good', 'Oslo')),
    );
    localStorage.setItem(`${V2_TRIP_KEY_PREFIX}bad`, '{not-json');
    localStorage.setItem(V2_BUCKETS_KEY, '{broken');

    const storage = TestBed.inject(TripStorageService);
    const loaded = storage.loadInitialData();

    expect(loaded.trips.map(t => t.id)).toEqual(['good']);
    expect(loaded.bucketLists.length).toBe(2); // defaults restored for broken buckets

    // Broken meta falls back to defaults cleanly
    TestBed.resetTestingModule();
    localStorage.clear();
    localStorage.setItem(V2_META_KEY, '{broken-meta');
    TestBed.configureTestingModule({});
    const freshStorage = TestBed.inject(TripStorageService);
    const fallback = freshStorage.loadInitialData();
    expect(fallback.trips.length).toBe(2);
    expect(fallback.bucketLists.length).toBe(2);
  });

  it('surfaces QuotaExceededError in status and errorMessage', () => {
    const storage = TestBed.inject(TripStorageService);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });

    storage.scheduleTripSave(makeTrip('t1', 'Overflow'));
    storage.flush();

    expect(storage.status()).toBe('error');
    expect(storage.errorMessage()).toContain('Browser storage is full');
  });

  it('syncs external cross-tab v2 storage events without writing back', () => {
    const storage = TestBed.inject(TripStorageService);
    storage.loadInitialData();

    const syncSpy = vi.fn();
    storage.registerExternalSyncHandler(syncSpy);

    const externalTrip = makeTrip('ext-1', 'External Reykjavik');
    localStorage.setItem(
      V2_META_KEY,
      JSON.stringify({
        schemaVersion: 2,
        tripIds: ['ext-1'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V2_TRIP_KEY_PREFIX}ext-1`,
      JSON.stringify(externalTrip),
    );
    localStorage.setItem(
      V2_BUCKETS_KEY,
      JSON.stringify([makeBucket('eb1', 'Nordics')]),
    );

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    window.dispatchEvent(
      new StorageEvent('storage', {key: V2_META_KEY}),
    );

    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0][0].trips.map((t: Trip) => t.id)).toEqual([
      'ext-1',
    ]);
    expect(
      syncSpy.mock.calls[0][0].bucketLists.map((b: BucketList) => b.id),
    ).toEqual(['eb1']);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Non-v2 storage keys are ignored
    window.dispatchEvent(new StorageEvent('storage', {key: 'other_key'}));
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('recomputes bytesUsed accurately for v2 keys only', () => {
    localStorage.setItem('unrelated_key', 'x'.repeat(500));
    const storage = TestBed.inject(TripStorageService);
    storage.scheduleFullSync([makeTrip('t1', 'Athens')], []);
    storage.flush();

    let expectedBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('tripocarto:v2:')) continue;
      const val = localStorage.getItem(key) ?? '';
      expectedBytes += (key.length + val.length) * 2;
    }

    expect(storage.bytesUsed()).toBe(expectedBytes);
    expect(storage.bytesUsed()).toBeGreaterThan(0);
  });
});
