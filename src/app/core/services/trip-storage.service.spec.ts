import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {BucketList, DEFAULT_CURRENCY, Trip} from '../models/trip.model';
import {
  TripStorageService,
  V3_BUCKETS_KEY,
  V3_META_KEY,
  V3_TRIP_KEY_PREFIX,
} from './trip-storage.service';

function makeTrip(id: string, name: string, overrides?: Partial<Trip>): Trip {
  return {
    id,
    name,
    description: `Desc for ${name}`,
    status: 'planned',
    color: '#2563eb',
    stops: [],
    legs: [],
    notes: '',
    links: [],
    photos: [],
    packingList: [],
    budget: {total: 0, expenses: [], currency: DEFAULT_CURRENCY, travelers: 1},
    documents: [],
    ...overrides,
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
    expect(writtenKeys).toEqual([`${V3_TRIP_KEY_PREFIX}t1`]);
    expect(writtenKeys).not.toContain(`${V3_TRIP_KEY_PREFIX}t2`);
    expect(writtenKeys).not.toContain(V3_BUCKETS_KEY);
    expect(writtenKeys).not.toContain(V3_META_KEY);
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
      call => call[0] === `${V3_TRIP_KEY_PREFIX}t1`,
    );
    expect(tripWrites.length).toBe(1);
    expect(tripWrites[0][1]).toContain('Final');
    expect(storage.status()).toBe('saved');
    expect(storage.lastSavedAt()).not.toBeNull();
  });

  it('ignores legacy v2 localStorage keys cleanly and seeds v3 defaults', () => {
    localStorage.setItem(
      'tripocarto:v2:meta',
      JSON.stringify({schemaVersion: 2, tripIds: ['legacy'], updatedAt: new Date().toISOString()}),
    );
    localStorage.setItem(
      'tripocarto:v2:trip:legacy',
      JSON.stringify({id: 'legacy', name: 'Old v2 Trip', locations: []}),
    );

    const storage = TestBed.inject(TripStorageService);
    const loaded = storage.loadInitialData();

    expect(loaded.trips.map(t => t.id)).toEqual(['1', '2']);
    expect(loaded.trips[0].stops.length).toBeGreaterThan(0);
    expect(storage.bytesUsed()).toBe(0);
  });

  it('preserves manual activity array order across save and reload', () => {
    const storage = TestBed.inject(TripStorageService);
    const trip = makeTrip('manual-order', 'Tokyo Custom Order', {
      stops: [
        {
          id: 's1',
          name: 'Tokyo',
          lat: 35.6762,
          lng: 139.6503,
          days: [
            {
              id: 'd1',
              activities: [
                {id: 'a-late', title: 'Dinner', category: 'food', time: '19:00', durationMinutes: 90},
                {id: 'a-untimed', title: 'Flexible stroll', category: 'note'},
                {id: 'a-early', title: 'Morning Coffee', category: 'food', time: '08:00', durationMinutes: 30},
              ],
            },
          ],
          ideas: [
            {id: 'i-late', title: 'Bar', category: 'food', time: '22:00', durationMinutes: 60},
            {id: 'i-early', title: 'Bakery', category: 'food', time: '07:30', durationMinutes: 20},
          ],
        },
      ],
    });

    storage.scheduleFullSync([trip], []);
    storage.flush();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(TripStorageService).loadInitialData();
    const stop = reloaded.trips[0].stops[0];
    expect(stop.days[0].activities.map(a => a.id)).toEqual([
      'a-late',
      'a-untimed',
      'a-early',
    ]);
    expect(stop.ideas.map(i => i.id)).toEqual(['i-late', 'i-early']);
  });

  it('recovers from malformed v3 meta and skips corrupted individual trip records', () => {
    localStorage.setItem(
      V3_META_KEY,
      JSON.stringify({
        schemaVersion: 3,
        tripIds: ['good', 'bad'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V3_TRIP_KEY_PREFIX}good`,
      JSON.stringify(makeTrip('good', 'Oslo')),
    );
    localStorage.setItem(`${V3_TRIP_KEY_PREFIX}bad`, '{not-json');
    localStorage.setItem(V3_BUCKETS_KEY, '{broken');

    const storage = TestBed.inject(TripStorageService);
    const loaded = storage.loadInitialData();

    expect(loaded.trips.map(t => t.id)).toEqual(['good']);
    expect(loaded.bucketLists.length).toBe(2);

    TestBed.resetTestingModule();
    localStorage.clear();
    localStorage.setItem(V3_META_KEY, '{broken-meta');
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

  it('syncs external cross-tab v3 storage events without writing back', () => {
    const storage = TestBed.inject(TripStorageService);
    storage.loadInitialData();

    const syncSpy = vi.fn();
    storage.registerExternalSyncHandler(syncSpy);

    const externalTrip = makeTrip('ext-1', 'External Reykjavik');
    localStorage.setItem(
      V3_META_KEY,
      JSON.stringify({
        schemaVersion: 3,
        tripIds: ['ext-1'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V3_TRIP_KEY_PREFIX}ext-1`,
      JSON.stringify(externalTrip),
    );
    localStorage.setItem(
      V3_BUCKETS_KEY,
      JSON.stringify([makeBucket('eb1', 'Nordics')]),
    );

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    window.dispatchEvent(new StorageEvent('storage', {key: V3_META_KEY}));

    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0][0].trips.map((t: Trip) => t.id)).toEqual([
      'ext-1',
    ]);
    expect(
      syncSpy.mock.calls[0][0].bucketLists.map((b: BucketList) => b.id),
    ).toEqual(['eb1']);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Non-v3 storage keys (including legacy v2 keys) are ignored
    window.dispatchEvent(new StorageEvent('storage', {key: 'tripocarto:v2:meta'}));
    window.dispatchEvent(new StorageEvent('storage', {key: 'other_key'}));
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('recomputes bytesUsed accurately for v3 keys only', () => {
    localStorage.setItem('unrelated_key', 'x'.repeat(500));
    localStorage.setItem('tripocarto:v2:meta', 'y'.repeat(500));
    const storage = TestBed.inject(TripStorageService);
    storage.scheduleFullSync([makeTrip('t1', 'Athens')], []);
    storage.flush();

    let expectedBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('tripocarto:v3:')) continue;
      const val = localStorage.getItem(key) ?? '';
      expectedBytes += (key.length + val.length) * 2;
    }

    expect(storage.bytesUsed()).toBe(expectedBytes);
    expect(storage.bytesUsed()).toBeGreaterThan(0);
  });

  it('revives legacy v3 bucket lists without new optional fields and persists enriched v3 fields cleanly', () => {
    localStorage.setItem(
      V3_META_KEY,
      JSON.stringify({
        schemaVersion: 3,
        tripIds: ['t-linked'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V3_TRIP_KEY_PREFIX}t-linked`,
      JSON.stringify(makeTrip('t-linked', 'Peru Journey')),
    );
    localStorage.setItem(
      V3_BUCKETS_KEY,
      JSON.stringify([
        {
          id: 'legacy-list',
          name: 'Legacy List',
          color: '#0d9488',
          items: [
            {
              id: 'legacy-item',
              name: 'Old Spot',
              lat: 48.8566,
              lng: 2.3522,
              addedAt: '2025-01-01T00:00:00.000Z',
              visited: false,
            },
          ],
        },
        {
          id: 'enriched-list',
          name: 'Enriched List',
          color: '#d97706',
          description: '  Iconic places  ',
          items: [
            {
              id: 'bad-fields',
              name: '  Machu Picchu  ',
              lat: -13.1631,
              lng: -72.545,
              addedAt: '2025-06-01T00:00:00.000Z',
              visited: false,
              visitedAt: '2025-06-10',
              category: 'invalid-cat',
              priority: 'urgent',
              countryCode: ' pe ',
              countryName: '  Peru  ',
              bestSeason: '  May–Sep  ',
              url: 'javascript:alert(1)',
              notes: '  Book early  ',
              linkedTripId: 't-linked',
            },
            {
              id: 'valid-fields',
              name: 'Santorini',
              lat: 36.3932,
              lng: 25.4615,
              addedAt: '2025-06-02T00:00:00.000Z',
              visited: true,
              visitedAt: '2025-09-12',
              category: 'sight',
              priority: 'high',
              countryCode: 'gr',
              countryName: 'Greece',
              bestSeason: 'Sep–Oct',
              url: ' https://example.com/santorini ',
            },
          ],
        },
      ]),
    );

    const storage = TestBed.inject(TripStorageService);
    const loaded = storage.loadInitialData();
    const legacy = loaded.bucketLists.find(b => b.id === 'legacy-list')!;
    expect(legacy.description).toBeUndefined();
    expect(legacy.items[0].visited).toBe(false);
    expect(legacy.items[0].visitedAt).toBeUndefined();
    expect(legacy.items[0].category).toBeUndefined();
    expect(legacy.items[0].priority).toBeUndefined();
    expect(legacy.items[0].linkedTripId).toBeUndefined();

    const enriched = loaded.bucketLists.find(b => b.id === 'enriched-list')!;
    expect(enriched.description).toBe('Iconic places');

    const bad = enriched.items.find(i => i.id === 'bad-fields')!;
    expect(bad.name).toBe('Machu Picchu');
    expect(bad.visited).toBe(false);
    expect(bad.visitedAt).toBeUndefined();
    expect(bad.category).toBeUndefined();
    expect(bad.priority).toBeUndefined();
    expect(bad.countryCode).toBe('PE');
    expect(bad.countryName).toBe('Peru');
    expect(bad.bestSeason).toBe('May–Sep');
    expect(bad.url).toBeUndefined();
    expect(bad.notes).toBe('Book early');
    expect(bad.linkedTripId).toBe('t-linked');

    const valid = enriched.items.find(i => i.id === 'valid-fields')!;
    expect(valid.visited).toBe(true);
    expect(valid.visitedAt).toBe('2025-09-12');
    expect(valid.category).toBe('sight');
    expect(valid.priority).toBe('high');
    expect(valid.countryCode).toBe('GR');
    expect(valid.countryName).toBe('Greece');
    expect(valid.bestSeason).toBe('Sep–Oct');
    expect(valid.url).toBe('https://example.com/santorini');

    // Persist enriched lists and verify round-trip
    storage.scheduleBucketListsSave(loaded.bucketLists);
    storage.flush();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reloaded = TestBed.inject(TripStorageService).loadInitialData();
    const reloadedEnriched = reloaded.bucketLists.find(
      b => b.id === 'enriched-list',
    )!;
    expect(reloadedEnriched.description).toBe('Iconic places');
    expect(reloadedEnriched.items[1].url).toBe('https://example.com/santorini');
    expect(reloadedEnriched.items[1].visitedAt).toBe('2025-09-12');
  });

  it('prunes dangling linkedTripId when a referenced trip record is corrupted or missing on reload', () => {
    localStorage.setItem(
      V3_META_KEY,
      JSON.stringify({
        schemaVersion: 3,
        tripIds: ['alive', 'corrupt', 'missing'],
        updatedAt: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      `${V3_TRIP_KEY_PREFIX}alive`,
      JSON.stringify(makeTrip('alive', 'Alive Trip')),
    );
    localStorage.setItem(`${V3_TRIP_KEY_PREFIX}corrupt`, '{not-json');
    localStorage.setItem(
      V3_BUCKETS_KEY,
      JSON.stringify([
        {
          id: 'bl-links',
          name: 'Linked Bucket',
          color: '#d97706',
          items: [
            {
              id: 'i-alive',
              name: 'Alive Spot',
              lat: 10,
              lng: 20,
              addedAt: '2025-01-01T00:00:00.000Z',
              linkedTripId: 'alive',
            },
            {
              id: 'i-corrupt',
              name: 'Corrupt Trip Spot',
              lat: 11,
              lng: 21,
              addedAt: '2025-01-01T00:00:00.000Z',
              linkedTripId: 'corrupt',
            },
            {
              id: 'i-missing',
              name: 'Missing Trip Spot',
              lat: 12,
              lng: 22,
              addedAt: '2025-01-01T00:00:00.000Z',
              linkedTripId: 'missing',
            },
          ],
        },
      ]),
    );

    const storage = TestBed.inject(TripStorageService);
    const loaded = storage.loadInitialData();
    const items = loaded.bucketLists[0].items;
    expect(items.find(i => i.id === 'i-alive')!.linkedTripId).toBe('alive');
    expect(items.find(i => i.id === 'i-corrupt')!.linkedTripId).toBeUndefined();
    expect(items.find(i => i.id === 'i-missing')!.linkedTripId).toBeUndefined();
  });
});
