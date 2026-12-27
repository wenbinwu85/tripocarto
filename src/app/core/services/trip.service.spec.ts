import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {I18nService} from './i18n.service';
import {MediaStorageService} from './media-storage.service';
import {TripService} from './trip.service';
import {
  V2_BUCKETS_KEY,
  V2_META_KEY,
  V2_TRIP_KEY_PREFIX,
} from './trip-storage.service';

describe('TripService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('loads default demo trips including upcoming Japan Adventure dates', () => {
    const service = TestBed.inject(TripService);
    const japan = service.getTrip('2');
    expect(japan?.startDate).toBe('2027-04-10');
    expect(japan?.endDate).toBe('2027-04-24');
    expect(service.totalCountriesVisited()).toBe(3);
  });

  it('creates, updates, and deletes trips with trimmed fields and timestamps', () => {
    const service = TestBed.inject(TripService);
    const created = service.addTrip({
      name: '  Iceland Ring Road  ',
      description: '  Waterfalls and glaciers  ',
      status: 'planned',
      color: '#06b6d4',
      locations: [],
      notes: '',
      links: [],
      photos: [],
    });

    expect(created.name).toBe('Iceland Ring Road');
    expect(created.description).toBe('Waterfalls and glaciers');
    expect(created.createdAt).toBeDefined();
    expect(created.updatedAt).toBeDefined();
    expect(service.getTrip(created.id)).toBeDefined();

    service.updateTrip({...created, name: '  Iceland 2027  '});
    expect(service.getTrip(created.id)?.name).toBe('Iceland 2027');

    service.deleteTrip(created.id);
    expect(service.getTrip(created.id)).toBeUndefined();
    expect(service.toast()?.canUndo).toBe(true);

    expect(service.undoLastAction()).toBe(true);
    expect(service.getTrip(created.id)?.name).toBe('Iceland 2027');
  });

  it('duplicates a trip with fresh IDs, unpacked items, and remapped locationIds', () => {
    const service = TestBed.inject(TripService);
    const original = service.addTrip({
      name: 'Autumn Alps',
      description: 'Mountain rails',
      status: 'past',
      color: '#10b981',
      locations: [{id: 'orig-loc', name: 'Zurich', lat: 47.37, lng: 8.54, order: 0}],
      notes: 'Bring warm layers',
      links: [],
      photos: [],
      packingList: [{id: 'orig-pack', name: 'Jacket', category: 'Clothing', packed: true}],
      itinerary: [
        {
          id: 'orig-day',
          date: '2026-10-01',
          activities: [
            {
              id: 'orig-act',
              title: 'Old Town Walk',
              locationId: 'orig-loc',
            },
          ],
        },
      ],
    });

    const copy = service.duplicateTrip(original.id);
    expect(copy).toBeDefined();
    expect(copy!.id).not.toBe(original.id);
    expect(copy!.name).toBe('Autumn Alps (Copy)');
    expect(copy!.status).toBe('planned');
    expect(copy!.locations[0].id).not.toBe('orig-loc');
    expect(copy!.packingList![0].id).not.toBe('orig-pack');
    expect(copy!.packingList![0].packed).toBe(false);
    expect(copy!.itinerary![0].id).not.toBe('orig-day');
    expect(copy!.itinerary![0].activities[0].id).not.toBe('orig-act');
    expect(copy!.itinerary![0].activities[0].locationId).toBe(
      copy!.locations[0].id,
    );
  });

  it('toggles trip status between planned and past', () => {
    const service = TestBed.inject(TripService);
    expect(service.getTrip('2')?.status).toBe('planned');
    service.toggleTripStatus('2');
    expect(service.getTrip('2')?.status).toBe('past');
    service.toggleTripStatus('2');
    expect(service.getTrip('2')?.status).toBe('planned');
  });

  it('normalizes location ordering across add, update, reorder, and remove', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Order Test',
      description: '',
      status: 'planned',
      color: '#3b82f6',
      locations: [
        {id: 'loc-a', name: 'A', lat: 10, lng: 10, order: 5},
        {id: 'loc-b', name: 'B', lat: 20, lng: 20, order: 2},
        {id: 'loc-c', name: 'C', lat: 30, lng: 30, order: 9},
      ],
      notes: '',
      links: [],
      photos: [],
    });

    let locs = service.getTrip(trip.id)!.locations;
    expect(locs.map(l => l.name)).toEqual(['B', 'A', 'C']);
    expect(locs.map(l => l.order)).toEqual([0, 1, 2]);

    service.reorderLocations(trip.id, 2, 0);
    locs = service.getTrip(trip.id)!.locations;
    expect(locs.map(l => l.name)).toEqual(['C', 'B', 'A']);
    expect(locs.map(l => l.order)).toEqual([0, 1, 2]);

    service.updateLocation(trip.id, locs[0].id, {name: '  Updated C  '});
    expect(service.getTrip(trip.id)!.locations[0].name).toBe('Updated C');

    service.removeLocation(trip.id, locs[1].id);
    locs = service.getTrip(trip.id)!.locations;
    expect(locs.map(l => l.name)).toEqual(['Updated C', 'A']);
    expect(locs.map(l => l.order)).toEqual([0, 1]);
  });

  it('generates itinerary days from dates, prevents duplicates, and edits/sorts activities', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Short Escape',
      description: '',
      status: 'planned',
      color: '#2563eb',
      startDate: '2027-07-01',
      endDate: '2027-07-03',
      locations: [],
      notes: '',
      links: [],
      photos: [],
    });

    expect(service.addItineraryDay(trip.id, '2027-07-02')).toBe(true);
    expect(service.addItineraryDay(trip.id, '2027-07-02')).toBe(false);
    // Only the 2 missing days should be generated
    expect(service.generateItineraryDaysFromDates(trip.id)).toBe(2);

    let itinerary = service.getTrip(trip.id)!.itinerary!;
    expect(itinerary.map(d => d.date)).toEqual([
      '2027-07-01',
      '2027-07-02',
      '2027-07-03',
    ]);

    const dayId = itinerary[0].id;
    service.addItineraryActivity(trip.id, dayId, {title: 'Dinner', time: '19:00'});
    service.addItineraryActivity(trip.id, dayId, {title: 'Open Walk'});
    service.addItineraryActivity(trip.id, dayId, {title: 'Breakfast', time: '08:30'});

    itinerary = service.getTrip(trip.id)!.itinerary!;
    expect(itinerary[0].activities.map(a => a.title)).toEqual([
      'Breakfast',
      'Dinner',
      'Open Walk',
    ]);

    const dinnerId = itinerary[0].activities[1].id;
    service.updateItineraryActivity(trip.id, dayId, dinnerId, {
      title: '  Early Dinner  ',
      time: '07:30',
      description: '  Cafe near station  ',
    });
    itinerary = service.getTrip(trip.id)!.itinerary!;
    expect(itinerary[0].activities[0].title).toBe('Early Dinner');
    expect(itinerary[0].activities[0].description).toBe('Cafe near station');

    service.removeItineraryDay(trip.id, dayId);
    expect(service.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-07-02',
      '2027-07-03',
    ]);
  });

  it('deduplicates bulk packing items and supports edit, reset, and clear packed', () => {
    const service = TestBed.inject(TripService);
    const trip = service.getTrip('1')!;

    service.addPackingItem(trip.id, {
      name: 'Passport',
      category: 'Documents',
      packed: true,
    });
    const added = service.addPackingItemsBulk(trip.id, [
      {name: '  passport  ', category: 'Documents'},
      {name: 'Adapter', category: 'Electronics'},
      {name: 'adapter', category: 'Electronics'},
      {name: 'Sunglasses', category: 'Accessories'},
    ]);
    expect(added).toBe(2);

    const adapter = service
      .getTrip(trip.id)!
      .packingList!.find(i => i.name === 'Adapter')!;
    service.updatePackingItem(trip.id, adapter.id, {
      name: '  EU Adapter  ',
      category: 'Tech',
      packed: true,
    });
    expect(
      service.getTrip(trip.id)!.packingList!.find(i => i.id === adapter.id),
    ).toMatchObject({name: 'EU Adapter', category: 'Tech', packed: true});

    service.resetPackingList(trip.id);
    expect(
      service.getTrip(trip.id)!.packingList!.every(i => !i.packed),
    ).toBe(true);

    service.togglePackingItem(trip.id, adapter.id);
    service.clearPackedItems(trip.id);
    expect(
      service.getTrip(trip.id)!.packingList!.map(i => i.name),
    ).toEqual(['Passport', 'Sunglasses']);
  });

  it('validates budget totals, inline edits expenses, and edits documents', () => {
    const service = TestBed.inject(TripService);
    service.updateTripBudgetTotal('1', -500);
    expect(service.getTrip('1')?.budget?.total).toBe(0);

    service.updateTripBudgetTotal('1', 1200);
    expect(service.getTrip('1')?.budget?.total).toBe(1200);

    service.addTripExpense('1', {
      amount: 0,
      category: 'Food',
      description: 'Zero',
      date: '2023-06-01',
    });
    service.addTripExpense('1', {
      amount: 25,
      category: 'Food',
      description: '   ',
      date: '2023-06-01',
    });
    service.addTripExpense('1', {
      amount: 42.5,
      category: 'Food',
      description: '  Pizza  ',
      date: '2023-06-01',
    });

    let expenses = service.getTrip('1')!.budget!.expenses;
    expect(expenses.length).toBe(1);
    service.updateTripExpense('1', expenses[0].id, {
      description: '  Neapolitan Pizza  ',
      amount: 55,
    });
    // Invalid patch is ignored
    service.updateTripExpense('1', expenses[0].id, {amount: -10});
    expenses = service.getTrip('1')!.budget!.expenses;
    expect(expenses[0].description).toBe('Neapolitan Pizza');
    expect(expenses[0].amount).toBe(55);

    service.addTripDocument('1', {
      title: 'Hotel Booking',
      type: 'Hotel',
      referenceNumber: ' HTL-123 ',
    });
    const doc = service.getTrip('1')!.documents![0];
    service.updateTripDocument('1', doc.id, {
      title: '  Boutique Hotel  ',
      url: ' https://example.com/booking ',
      notes: ' Check-in 3pm ',
    });
    expect(service.getTrip('1')!.documents![0]).toMatchObject({
      title: 'Boutique Hotel',
      referenceNumber: 'HTL-123',
      url: 'https://example.com/booking',
      notes: 'Check-in 3pm',
    });
  });

  it('promotes a bucket item to a new trip or into an existing trip', () => {
    const service = TestBed.inject(TripService);
    const list = service.bucketLists()[0];
    const item = list.items[0];
    const initialTripsCount = service.trips().length;

    const created = service.promoteBucketItemToTrip(list.id, item.id);
    expect(created).toBeDefined();
    expect(service.trips().length).toBe(initialTripsCount + 1);
    expect(created!.status).toBe('planned');
    expect(created!.locations.length).toBe(1);
    expect(created!.locations[0].name).toBe(item.name);

    const existingBefore = service.getTrip('2')!.locations.length;
    const updated = service.promoteBucketItemToTrip(list.id, item.id, '2');
    expect(updated?.id).toBe('2');
    expect(service.getTrip('2')!.locations.length).toBe(existingBefore + 1);
  });

  it('exports v2 JSON, supports merge vs replace import, and recovers from malformed storage', () => {
    const service = TestBed.inject(TripService);
    const snapshot = service.exportData();
    const parsedSnapshot = JSON.parse(snapshot) as {version: number};
    expect(parsedSnapshot.version).toBe(2);

    const extra = service.addTrip({
      name: 'Extra Trip',
      description: '',
      status: 'planned',
      color: '#ec4899',
      locations: [],
      notes: '',
      links: [],
      photos: [],
    });

    expect(service.importData('not json').ok).toBe(false);
    expect(service.importData('{}').ok).toBe(false);

    // Merge keeps existing extra trip and restores snapshot trips
    service.deleteTrip('1');
    const mergeRes = service.importData(snapshot, 'merge');
    expect(mergeRes.ok).toBe(true);
    expect(service.getTrip('1')).toBeDefined();
    expect(service.getTrip(extra.id)).toBeDefined();

    // Replace removes extra trip
    const replaceRes = service.importData(snapshot, 'replace');
    expect(replaceRes.ok).toBe(true);
    expect(service.getTrip('1')).toBeDefined();
    expect(service.getTrip(extra.id)).toBeUndefined();

    service.resetDemoData();
    expect(service.trips().length).toBe(2);

    // Malformed v2 storage recovery
    TestBed.resetTestingModule();
    localStorage.clear();
    localStorage.setItem(V2_META_KEY, '{broken-meta');
    localStorage.setItem(`${V2_TRIP_KEY_PREFIX}1`, '{broken-trip');
    localStorage.setItem(V2_BUCKETS_KEY, '"not-an-array"');
    TestBed.configureTestingModule({});
    const freshV2 = TestBed.inject(TripService);
    expect(freshV2.trips().length).toBe(2);
    expect(freshV2.bucketLists().length).toBe(2);
  });

  it('localizes duplicate suffix and toast messages in zh-CN mode', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale('zh-CN');

    const service = TestBed.inject(TripService);
    const copy = service.duplicateTrip('2');
    expect(copy?.name).toBe('日本漫游计划（副本）');
    expect(service.toast()?.message).toBe('已复制“日本漫游计划”');

    service.deleteTrip(copy!.id);
    expect(service.toast()?.message).toBe(`已删除“${copy!.name}”`);
    expect(service.toast()?.canUndo).toBe(true);

    service.undoLastAction();
    expect(service.toast()?.message).toContain('已恢复：');
  });

  it('counts countries accurately using ISO countryCode and full-width Chinese commas', () => {
    const service = TestBed.inject(TripService);
    expect(service.totalCountriesVisited()).toBe(3); // GB, FR, IT

    service.addTrip({
      name: 'Asia Past',
      description: '',
      status: 'past',
      color: '#0d9488',
      locations: [
        {
          id: 'c1',
          name: '巴黎',
          lat: 48.85,
          lng: 2.35,
          order: 0,
          countryCode: 'FR', // deduped with Euro Trip FR
        },
        {
          id: 'c2',
          name: '大阪，日本',
          lat: 34.69,
          lng: 135.5,
          order: 1, // no countryCode, full-width comma fallback
        },
        {
          id: 'c3',
          name: 'Reykjavik',
          lat: 64.14,
          lng: -21.94,
          order: 2,
          countryCode: 'is', // lowercased ISO normalized
        },
      ],
      notes: '',
      links: [],
      photos: [],
    });

    // GB, FR, IT + JP + IS = 5 (大阪，日本 resolves to JP)
    expect(service.totalCountriesVisited()).toBe(5);

    // Adding English 'Tokyo, Japan' does not double-count Japan
    service.addTrip({
      name: 'Japan Repeat',
      description: '',
      status: 'past',
      color: '#d95d39',
      locations: [
        {id: 'c4', name: 'Tokyo, Japan', lat: 35.67, lng: 139.65, order: 0},
      ],
      notes: '',
      links: [],
      photos: [],
    });
    expect(service.totalCountriesVisited()).toBe(5);
  });

  it('reorders itinerary activities within a day and across days without forced time sort', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'DnD Test',
      description: '',
      status: 'planned',
      color: '#2563eb',
      locations: [],
      notes: '',
      links: [],
      photos: [],
    });
    service.addItineraryDay(trip.id, '2027-08-01');
    service.addItineraryDay(trip.id, '2027-08-02');
    const [day1, day2] = service.getTrip(trip.id)!.itinerary!;

    service.addItineraryActivity(trip.id, day1.id, {title: 'First', time: '09:00'});
    service.addItineraryActivity(trip.id, day1.id, {title: 'Second', time: '14:00'});
    service.addItineraryActivity(trip.id, day2.id, {title: 'Day2 A', time: '10:00'});

    // Same-day reorder: move Second above First
    service.reorderItineraryActivities(trip.id, day1.id, day1.id, 1, 0);
    expect(
      service.getTrip(trip.id)!.itinerary![0].activities.map(a => a.title),
    ).toEqual(['Second', 'First']);

    // Cross-day move: move First from day1 index 1 to day2 index 0
    service.reorderItineraryActivities(trip.id, day1.id, day2.id, 1, 0);
    const updated = service.getTrip(trip.id)!.itinerary!;
    expect(updated[0].activities.map(a => a.title)).toEqual(['Second']);
    expect(updated[1].activities.map(a => a.title)).toEqual(['First', 'Day2 A']);
  });

  it('shifts itinerary days and stop stay dates by delta with Undo support', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Shift Test',
      description: '',
      status: 'planned',
      color: '#d95d39',
      startDate: '2027-06-01',
      endDate: '2027-06-03',
      locations: [
        {
          id: 's1',
          name: 'Lisbon, Portugal',
          lat: 38.72,
          lng: -9.14,
          order: 0,
          arrivalDate: '2027-06-01',
          departureDate: '2027-06-03',
          transportMode: 'flight',
        },
      ],
      notes: '',
      links: [],
      photos: [],
    });
    service.generateItineraryDaysFromDates(trip.id);

    const shiftedCount = service.shiftTripScheduleDates(trip.id, 5);
    expect(shiftedCount).toBe(4); // 3 itinerary days + 1 dated stop
    expect(service.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-06-06',
      '2027-06-07',
      '2027-06-08',
    ]);
    expect(service.getTrip(trip.id)!.locations[0]).toMatchObject({
      arrivalDate: '2027-06-06',
      departureDate: '2027-06-08',
      transportMode: 'flight',
    });
    expect(service.toast()?.canUndo).toBe(true);

    service.undoLastAction();
    expect(service.getTrip(trip.id)!.itinerary!.map(d => d.date)).toEqual([
      '2027-06-01',
      '2027-06-02',
      '2027-06-03',
    ]);
    expect(service.getTrip(trip.id)!.locations[0].arrivalDate).toBe('2027-06-01');
  });

  it('persists new Train, Visa, and Insurance document types', () => {
    const service = TestBed.inject(TripService);
    service.addTripDocument('1', {title: 'Eurostar', type: 'Train'});
    service.addTripDocument('1', {title: 'Schengen Visa', type: 'Visa'});
    service.addTripDocument('1', {title: 'Travel Guard', type: 'Insurance'});

    expect(service.getTrip('1')!.documents!.map(d => d.type)).toEqual([
      'Train',
      'Visa',
      'Insurance',
    ]);
  });

  it('supports multi-currency budget settings, traveler clamping, foreign expenses, and duplicate preservation', () => {
    const service = TestBed.inject(TripService);
    const trip = service.getTrip('2')!;
    expect(trip.budget?.currency).toBe('USD');
    expect(trip.budget?.travelers).toBe(1);

    // Clamps travelers to [1, 99]
    service.updateTripBudgetSettings('2', {travelers: 0});
    expect(service.getTrip('2')?.budget?.travelers).toBe(1);
    service.updateTripBudgetSettings('2', {travelers: 150});
    expect(service.getTrip('2')?.budget?.travelers).toBe(99);
    service.updateTripBudgetSettings('2', {travelers: 2, total: 3500});
    expect(service.getTrip('2')?.budget).toMatchObject({
      total: 3500,
      currency: 'USD',
      travelers: 2,
    });

    // Foreign expense stores normalized currency & exchangeRate
    service.addTripExpense('2', {
      amount: 8500,
      category: 'Food',
      description: 'Ramen',
      date: '2027-04-12',
      currency: 'jpy',
      exchangeRate: 0.0065,
    });
    // Home-currency expense clears currency & exchangeRate
    service.addTripExpense('2', {
      amount: 120,
      category: 'Activities',
      description: 'JR Pass fee',
      date: '2027-04-12',
      currency: 'USD',
      exchangeRate: 2,
    });

    const expenses = service.getTrip('2')!.budget!.expenses;
    expect(expenses[0]).toMatchObject({
      amount: 8500,
      currency: 'JPY',
      exchangeRate: 0.0065,
    });
    expect(expenses[1].currency).toBeUndefined();
    expect(expenses[1].exchangeRate).toBeUndefined();

    // Update foreign expense to EUR with new rate
    service.updateTripExpense('2', expenses[0].id, {
      currency: 'eur',
      exchangeRate: 1.09,
      amount: 50,
    });
    expect(service.getTrip('2')!.budget!.expenses[0]).toMatchObject({
      amount: 50,
      currency: 'EUR',
      exchangeRate: 1.09,
    });

    // Duplicating preserves currency, travelers, and expense FX metadata
    const copy = service.duplicateTrip('2')!;
    expect(copy.budget?.currency).toBe('USD');
    expect(copy.budget?.travelers).toBe(2);
    expect(copy.budget?.expenses[0]).toMatchObject({
      amount: 50,
      currency: 'EUR',
      exchangeRate: 1.09,
    });

    // Switching trip home currency to EUR clears currency/exchangeRate on matching expenses
    service.updateTripBudgetSettings('2', {currency: 'EUR'});
    const afterSwitch = service.getTrip('2')!.budget!;
    expect(afterSwitch.currency).toBe('EUR');
    expect(afterSwitch.expenses[0].currency).toBeUndefined();
    expect(afterSwitch.expenses[0].exchangeRate).toBeUndefined();
  });

  it('computes visited and planned ISO country codes with fallback name mapping', () => {
    const service = TestBed.inject(TripService);
    expect(service.visitedCountryCodes().sort()).toEqual(['FR', 'GB', 'IT']);
    expect(service.plannedCountryCodes()).toEqual(['JP']);

    service.addTrip({
      name: 'Planned Repeat & China',
      description: '',
      status: 'planned',
      color: '#0d9488',
      locations: [
        {id: 'p1', name: 'Paris, France', lat: 48.85, lng: 2.35, order: 0}, // already visited -> excluded
        {id: 'p2', name: '北京，中国', lat: 39.9, lng: 116.4, order: 1}, // fallback via Chinese comma/name
      ],
      notes: '',
      links: [],
      photos: [],
    });

    expect(service.visitedCountryCodes().sort()).toEqual(['FR', 'GB', 'IT']);
    expect(service.plannedCountryCodes().sort()).toEqual(['CN', 'JP']);
  });

  it('supports photo CRUD with Undo, document attachment clearing, and undo-safe orphan pruning', async () => {
    const mediaStorage = TestBed.inject(MediaStorageService);
    const service = TestBed.inject(TripService);

    const savedPhoto = await mediaStorage.saveBlob(
      new Blob(['img-data'], {type: 'image/jpeg'}),
      {mimeType: 'image/jpeg', fileName: 'kyoto.jpg'},
    );
    const savedDoc = await mediaStorage.saveBlob(
      new Blob(['%PDF-1.4'], {type: 'application/pdf'}),
      {mimeType: 'application/pdf', fileName: 'rail.pdf'},
    );

    const addedPhoto = service.addTripPhoto('2', {
      mediaId: savedPhoto.mediaId,
      mimeType: savedPhoto.mimeType,
      sizeBytes: savedPhoto.sizeBytes,
      caption: 'Kyoto Gate',
    });
    expect(addedPhoto).toBeDefined();
    expect(service.getTrip('2')!.photos[0].mediaId).toBe(savedPhoto.mediaId);

    service.updateTripPhoto('2', addedPhoto!.id, {caption: 'Fushimi Inari'});
    expect(service.getTrip('2')!.photos[0].caption).toBe('Fushimi Inari');

    service.addTripDocument('2', {
      title: 'Shinkansen Ticket',
      type: 'Train',
      mediaId: savedDoc.mediaId,
      fileName: savedDoc.fileName,
      mimeType: savedDoc.mimeType,
      sizeBytes: savedDoc.sizeBytes,
    });
    const docId = service.getTrip('2')!.documents![0].id;
    expect(service.getTrip('2')!.documents![0]).toMatchObject({
      mediaId: savedDoc.mediaId,
      fileName: 'rail.pdf',
      mimeType: 'application/pdf',
    });

    // Duplicating preserves mediaId reference
    const copy = service.duplicateTrip('2')!;
    expect(copy.photos[0].mediaId).toBe(savedPhoto.mediaId);
    expect(copy.documents![0].mediaId).toBe(savedDoc.mediaId);

    // Deleting photo pushes Undo snapshot so orphan pruning keeps its blob alive
    service.removeTripPhoto('2', addedPhoto!.id);
    expect(service.getTrip('2')!.photos.length).toBe(0);
    expect(service.toast()?.canUndo).toBe(true);
    expect(await service.pruneUnusedMedia()).toBe(0);
    expect(await mediaStorage.getRecord(savedPhoto.mediaId)).not.toBeNull();

    service.undoLastAction();
    expect(service.getTrip('2')!.photos.length).toBe(1);

    // Explicitly clearing attachment removes mediaId/fileName/mimeType/sizeBytes
    service.updateTripDocument('2', docId, {
      mediaId: undefined,
      fileName: undefined,
      mimeType: undefined,
      sizeBytes: undefined,
    });
    expect(service.getTrip('2')!.documents![0].mediaId).toBeUndefined();
    expect(service.getTrip('2')!.documents![0].fileName).toBeUndefined();

    // Resetting demo data clears undo stack and prunes all local blobs
    service.resetDemoData();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(await mediaStorage.getRecord(savedPhoto.mediaId)).toBeNull();
    expect(await mediaStorage.getRecord(savedDoc.mediaId)).toBeNull();
  });

  it('persists, updates, clears, and duplicates itinerary activity venue coordinates', () => {
    const service = TestBed.inject(TripService);
    service.addItineraryDay('2', '2027-04-10');
    const dayId = service.getTrip('2')!.itinerary![0].id;

    service.addItineraryActivity('2', dayId, {
      title: 'Senso-ji Temple',
      time: '09:30',
      locationId: 'l4',
      placeName: 'Senso-ji, Tokyo, Japan',
      lat: 35.714765,
      lng: 139.796655,
    });

    const act = service.getTrip('2')!.itinerary![0].activities[0];
    expect(act).toMatchObject({
      placeName: 'Senso-ji, Tokyo, Japan',
      lat: 35.714765,
      lng: 139.796655,
    });

    const copy = service.duplicateTrip('2')!;
    expect(copy.itinerary![0].activities[0]).toMatchObject({
      placeName: 'Senso-ji, Tokyo, Japan',
      lat: 35.714765,
      lng: 139.796655,
    });

    // Clearing coordinates removes placeName/lat/lng explicitly
    service.updateItineraryActivity('2', dayId, act.id, {
      placeName: undefined,
      lat: undefined,
      lng: undefined,
    });
    const cleared = service.getTrip('2')!.itinerary![0].activities[0];
    expect(cleared.placeName).toBeUndefined();
    expect(cleared.lat).toBeUndefined();
    expect(cleared.lng).toBeUndefined();
  });

  it('supports link CRUD with Undo and sanitizes unsafe URLs in links, documents, and imports', () => {
    const service = TestBed.inject(TripService);
    const initialLinks = service.getTrip('1')!.links.length;

    service.addTripLink('1', {title: 'Evil', url: 'javascript:alert(1)'});
    expect(service.getTrip('1')!.links.length).toBe(initialLinks);

    service.addTripLink('1', {title: '  JR Pass  ', url: ' https://example.com/jr '});
    expect(service.getTrip('1')!.links.length).toBe(initialLinks + 1);
    const added = service.getTrip('1')!.links.at(-1)!;
    expect(added).toMatchObject({title: 'JR Pass', url: 'https://example.com/jr'});

    service.updateTripLink('1', added.id, {url: 'javascript:void(0)'});
    expect(service.getTrip('1')!.links.at(-1)!.url).toBe('https://example.com/jr');

    service.updateTripLink('1', added.id, {title: '  JR East  ', url: 'https://example.com/jre'});
    expect(service.getTrip('1')!.links.at(-1)).toMatchObject({
      title: 'JR East',
      url: 'https://example.com/jre',
    });

    service.removeTripLink('1', added.id);
    expect(service.getTrip('1')!.links.length).toBe(initialLinks);
    expect(service.toast()?.canUndo).toBe(true);
    service.undoLastAction();
    expect(service.getTrip('1')!.links.length).toBe(initialLinks + 1);

    // Document URL sanitization
    service.addTripDocument('1', {
      title: 'Unsafe Doc',
      type: 'Other',
      url: 'javascript:alert(1)',
    });
    expect(service.getTrip('1')!.documents!.at(-1)!.url).toBeUndefined();

    // Import sanitization drops unsafe link & strips unsafe doc/photo URLs
    const payload = JSON.stringify({
      version: 2,
      trips: [
        {
          id: 'imp-1',
          name: 'Imported',
          description: '',
          status: 'planned',
          color: '#2563eb',
          locations: [],
          notes: '',
          links: [
            {id: 'l-bad', title: 'Bad', url: 'javascript:alert(1)'},
            {id: 'l-ok', title: 'Ok', url: 'https://example.com'},
          ],
          photos: [
            {id: 'p-bad', url: 'data:text/html,<script>1</script>'},
            {id: 'p-ok', url: 'https://example.com/photo.jpg'},
          ],
          documents: [
            {id: 'd-bad', type: 'Other', title: 'Bad Doc', url: 'ftp://example.com/a'},
          ],
        },
      ],
      bucketLists: [],
    });
    const res = service.importData(payload, 'replace');
    expect(res.ok).toBe(true);
    const imported = service.getTrip('imp-1')!;
    expect(imported.links.map(l => l.id)).toEqual(['l-ok']);
    expect(imported.photos.map(p => p.id)).toEqual(['p-ok']);
    expect(imported.documents![0].url).toBeUndefined();
  });
});
