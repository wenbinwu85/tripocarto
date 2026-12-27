import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {deriveTripSchedule} from '../utils/trip-schedule.utils';
import {I18nService} from './i18n.service';
import {MediaStorageService} from './media-storage.service';
import {TripService} from './trip.service';
import {
  V3_BUCKETS_KEY,
  V3_META_KEY,
  V3_TRIP_KEY_PREFIX,
} from './trip-storage.service';

describe('TripService (v3)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('loads enriched v3 default demo trips with expected dates and visited countries', () => {
    const service = TestBed.inject(TripService);
    const japan = service.getTrip('2')!;
    const jpSchedule = deriveTripSchedule(japan);
    expect(japan.startDate).toBe('2027-04-10');
    expect(jpSchedule.effectiveEndDate).toBe('2027-04-24');
    expect(jpSchedule.totalDays).toBe(15);
    expect(jpSchedule.totalNights).toBe(14);
    expect(japan.stops.map(s => s.id)).toEqual([
      's-tokyo',
      's-hakone',
      's-kyoto',
      's-osaka',
      's-kanazawa',
    ]);
    expect(japan.legs.length).toBe(4);
    expect(japan.documents.length).toBeGreaterThanOrEqual(2);
    expect(japan.budget.expenses.length).toBeGreaterThanOrEqual(2);

    const euro = service.getTrip('1')!;
    const euSchedule = deriveTripSchedule(euro);
    expect(euSchedule.totalDays).toBe(14);
    expect(euSchedule.totalNights).toBe(13);
    expect(euro.stops.map(s => s.id)).toEqual([
      's-london',
      's-paris',
      's-florence',
      's-rome',
    ]);
    expect(euro.legs.length).toBe(3);
    expect(service.totalCountriesVisited()).toBe(3);
  });

  it('adopts unassignedDays into Stop #1 when first stop is added', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Idea First Trip',
      description: '',
      status: 'planned',
      color: '#0d9488',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    const u1 = service.addUnassignedDay(trip.id)!;
    const u2 = service.addUnassignedDay(trip.id)!;
    service.addActivity(
      trip.id,
      {kind: 'day', dayId: u1.id},
      {title: 'Airport Transfer', category: 'transit', time: '10:00', durationMinutes: 45},
    );
    service.updateDayTitle(trip.id, u1.id, 'Arrival');

    const stop1 = service.addStop(
      trip.id,
      {name: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503, countryCode: 'JP'},
      {initialDays: 4},
    )!;

    const after = service.getTrip(trip.id)!;
    expect(after.stops.length).toBe(1);
    expect(after.unassignedDays).toBeUndefined();
    expect(stop1.days.map(d => d.id)).toEqual([u1.id, u2.id]);
    expect(after.stops[0].days.map(d => d.id)).toEqual([u1.id, u2.id]);
    expect(after.stops[0].days[0].title).toBe('Arrival');
    expect(after.stops[0].days[0].activities[0].title).toBe('Airport Transfer');
  });

  it('preserves manual activity drag order across non-time edits and targeted time insertions, and keeps time when moving to ideas', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Order Integrity',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    const stop = service.addStop(trip.id, {name: 'Kyoto', lat: 35.01, lng: 135.77})!;
    const dayId = stop.days[0].id;

    const a1 = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {title: 'Morning Shrine', category: 'sight', time: '09:00', durationMinutes: 60},
    )!;
    const a2 = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {title: 'Afternoon Tea', category: 'food', time: '14:00', durationMinutes: 45},
    )!;

    // User drags Afternoon Tea above Morning Shrine (intentional manual order)
    service.moveActivity(trip.id, {kind: 'day', dayId}, {kind: 'day', dayId}, 1, 0);
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      a2.id,
      a1.id,
    ]);

    // Non-time edit preserves manual drag order
    service.updateActivity(trip.id, {kind: 'day', dayId}, a2.id, {
      title: 'Matcha House',
      notes: 'Reserved',
    });
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.title)).toEqual([
      'Matcha House',
      'Morning Shrine',
    ]);

    // Targeted time insertion puts 10:00 right before 14:00 (first > 10:00) without re-sorting 09:00
    const a3 = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {title: 'Market Walk', category: 'activity', time: '10:00', durationMinutes: 60},
    )!;
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      a3.id,
      a2.id,
      a1.id,
    ]);

    // Untimed activity always appends to end
    const aUntimed = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {title: 'Souvenir shopping', category: 'note'},
    )!;
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      a3.id,
      a2.id,
      a1.id,
      aUntimed.id,
    ]);

    // Updating time moves only the edited activity via targeted insertion
    service.updateActivity(trip.id, {kind: 'day', dayId}, a1.id, {time: '12:00'});
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      a3.id, // 10:00
      a1.id, // 12:00 (inserted before 14:00)
      a2.id, // 14:00
      aUntimed.id,
    ]);

    // Single-digit hour '9:00' compares numerically before '10:00'
    const aNine = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {title: 'Early Bakery', category: 'food', time: '9:00', durationMinutes: 30},
    )!;
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      aNine.id, // 9:00 before 10:00
      a3.id, // 10:00
      a1.id, // 12:00
      a2.id, // 14:00
      aUntimed.id,
    ]);

    // Clearing time leaves the activity at its exact current index
    service.updateActivity(trip.id, {kind: 'day', dayId}, a1.id, {time: undefined});
    const afterClearTime = service.getTrip(trip.id)!.stops[0].days[0].activities;
    expect(afterClearTime.map(a => a.id)).toEqual([
      aNine.id,
      a3.id,
      a1.id, // stays at index 2 even though untimed
      a2.id,
      aUntimed.id,
    ]);
    expect(afterClearTime[2].time).toBeUndefined();

    // Moving activity with time & duration to ideas preserves both fields
    service.moveActivity(
      trip.id,
      {kind: 'day', dayId},
      {kind: 'ideas', stopId: stop.id},
      1, // a3 (10:00, 60m)
      0,
    );
    const parked = service.getTrip(trip.id)!.stops[0].ideas[0];
    expect(parked.id).toBe(a3.id);
    expect(parked.time).toBe('10:00');
    expect(parked.durationMinutes).toBe(60);

    // Explicit opt-in sortDayActivitiesByTime sorts timed activities chronologically before untimed
    service.moveActivity(trip.id, {kind: 'day', dayId}, {kind: 'day', dayId}, 2, 0); // [14:00, 9:00, a1(untimed), aUntimed]
    service.sortDayActivitiesByTime(trip.id, dayId);
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities.map(a => a.id)).toEqual([
      aNine.id, // 9:00
      a2.id, // 14:00
      a1.id,
      aUntimed.id,
    ]);
  });

  it('rescues activities into stop.ideas when shrinking days or removing a stop day, reversible via Undo', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Rescue Test',
      description: '',
      status: 'planned',
      color: '#d95d39',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    const stop = service.addStop(
      trip.id,
      {name: 'Osaka', lat: 34.69, lng: 135.5},
      {initialDays: 3},
    )!;
    const [d1, d2, d3] = stop.days;

    service.addActivity(
      trip.id,
      {kind: 'day', dayId: d2.id},
      {title: 'Osaka Castle', category: 'sight', time: '09:00', durationMinutes: 120},
    );
    service.addActivity(
      trip.id,
      {kind: 'day', dayId: d3.id},
      {title: 'Dotonbori Dinner', category: 'food', time: '19:00', durationMinutes: 90},
    );

    // Shrink 3 -> 1 rescues d2 and d3 activities into stop.ideas
    service.setStopDayCount(trip.id, stop.id, 1);
    let currentStop = service.getTrip(trip.id)!.stops[0];
    expect(currentStop.days.length).toBe(1);
    expect(currentStop.ideas.map(i => i.title)).toEqual([
      'Osaka Castle',
      'Dotonbori Dinner',
    ]);
    expect(currentStop.ideas[0].time).toBe('09:00');
    expect(service.toast()?.canUndo).toBe(true);

    // Undo restores all 3 days and empties ideas
    expect(service.undoLastAction()).toBe(true);
    currentStop = service.getTrip(trip.id)!.stops[0];
    expect(currentStop.days.length).toBe(3);
    expect(currentStop.ideas.length).toBe(0);

    // Removing single stop day rescues its activity into stop.ideas
    service.removeDay(trip.id, d2.id);
    currentStop = service.getTrip(trip.id)!.stops[0];
    expect(currentStop.days.map(d => d.id)).toEqual([d1.id, d3.id]);
    expect(currentStop.ideas.map(i => i.title)).toEqual(['Osaka Castle']);
    expect(service.toast()?.canUndo).toBe(true);

    expect(service.undoLastAction()).toBe(true);
    currentStop = service.getTrip(trip.id)!.stops[0];
    expect(currentStop.days.map(d => d.id)).toEqual([d1.id, d2.id, d3.id]);
    expect(currentStop.ideas.length).toBe(0);
  });

  it('clears dangling documentId and expenseId across legs, day activities, ideas, and unassignedDays on deletion and restores on Undo', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Ref Integrity',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [
        {
          id: 's1',
          name: 'London',
          lat: 51.5,
          lng: -0.12,
          days: [
            {
              id: 'd1',
              activities: [
                {
                  id: 'a-day',
                  title: 'Museum',
                  category: 'sight',
                  documentId: 'doc-1',
                  expenseId: 'exp-1',
                },
              ],
            },
          ],
          ideas: [
            {
              id: 'a-idea',
              title: 'Show',
              category: 'activity',
              documentId: 'doc-1',
              expenseId: 'exp-1',
            },
          ],
        },
        {
          id: 's2',
          name: 'Paris',
          lat: 48.85,
          lng: 2.35,
          days: [{id: 'd2', activities: []}],
          ideas: [],
        },
      ],
      legs: [
        {
          id: 'leg-1',
          fromStopId: 's1',
          toStopId: 's2',
          mode: 'train',
          documentId: 'doc-1',
          expenseId: 'exp-1',
        },
      ],
      notes: '',
      links: [],
      photos: [],
      documents: [{id: 'doc-1', type: 'Train', title: 'Rail Pass'}],
      budget: {
        total: 1000,
        currency: 'USD',
        travelers: 1,
        expenses: [
          {
            id: 'exp-1',
            amount: 150,
            category: 'Transport',
            description: 'Rail ticket',
            date: '2027-05-01',
          },
        ],
      },
    });

    // Separate 0-stop trip to verify unassignedDays reference cleanup too
    const zeroStopTrip = service.addTrip({
      name: 'Zero Stop Refs',
      description: '',
      status: 'planned',
      color: '#7c3aed',
      stops: [],
      legs: [],
      unassignedDays: [
        {
          id: 'u1',
          activities: [
            {
              id: 'a-unassigned',
              title: 'Pre-booked Tour',
              category: 'activity',
              documentId: 'doc-u',
              expenseId: 'exp-u',
            },
          ],
        },
      ],
      notes: '',
      links: [],
      photos: [],
      documents: [{id: 'doc-u', type: 'Tour', title: 'Voucher'}],
      budget: {
        total: 500,
        currency: 'USD',
        travelers: 1,
        expenses: [
          {
            id: 'exp-u',
            amount: 80,
            category: 'Activities',
            description: 'Tour deposit',
            date: '2027-06-01',
          },
        ],
      },
    });

    // Delete doc-1 and verify all refs cleared & restored on Undo
    service.removeTripDocument(trip.id, 'doc-1');
    let cur = service.getTrip(trip.id)!;
    expect(cur.documents.length).toBe(0);
    expect(cur.legs[0].documentId).toBeUndefined();
    expect(cur.stops[0].days[0].activities[0].documentId).toBeUndefined();
    expect(cur.stops[0].ideas[0].documentId).toBeUndefined();
    // expenseId remains untouched
    expect(cur.legs[0].expenseId).toBe('exp-1');

    service.undoLastAction();
    cur = service.getTrip(trip.id)!;
    expect(cur.documents.length).toBe(1);
    expect(cur.legs[0].documentId).toBe('doc-1');
    expect(cur.stops[0].days[0].activities[0].documentId).toBe('doc-1');
    expect(cur.stops[0].ideas[0].documentId).toBe('doc-1');

    // Delete exp-1 and verify all refs cleared & restored on Undo
    service.removeTripExpense(trip.id, 'exp-1');
    cur = service.getTrip(trip.id)!;
    expect(cur.budget.expenses.length).toBe(0);
    expect(cur.legs[0].expenseId).toBeUndefined();
    expect(cur.stops[0].days[0].activities[0].expenseId).toBeUndefined();
    expect(cur.stops[0].ideas[0].expenseId).toBeUndefined();

    service.undoLastAction();
    cur = service.getTrip(trip.id)!;
    expect(cur.budget.expenses.length).toBe(1);
    expect(cur.legs[0].expenseId).toBe('exp-1');
    expect(cur.stops[0].days[0].activities[0].expenseId).toBe('exp-1');
    expect(cur.stops[0].ideas[0].expenseId).toBe('exp-1');

    // Verify unassignedDays cleanup & Undo
    service.removeTripDocument(zeroStopTrip.id, 'doc-u');
    service.removeTripExpense(zeroStopTrip.id, 'exp-u');
    let z = service.getTrip(zeroStopTrip.id)!;
    expect(z.unassignedDays![0].activities[0].documentId).toBeUndefined();
    expect(z.unassignedDays![0].activities[0].expenseId).toBeUndefined();
    service.undoLastAction();
    service.undoLastAction();
    z = service.getTrip(zeroStopTrip.id)!;
    expect(z.unassignedDays![0].activities[0].documentId).toBe('doc-u');
    expect(z.unassignedDays![0].activities[0].expenseId).toBe('exp-u');
  });

  it('reorderStops moves stop days with the stop and preserves still-adjacent RouteLegs', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Reorder Legs',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    const a = service.addStop(trip.id, {name: 'A', lat: 10, lng: 10}, {initialDays: 1})!;
    const b = service.addStop(trip.id, {name: 'B', lat: 20, lng: 20}, {initialDays: 2, transportMode: 'train'})!;
    const c = service.addStop(trip.id, {name: 'C', lat: 30, lng: 30}, {initialDays: 3, transportMode: 'flight'})!;
    const d = service.addStop(trip.id, {name: 'D', lat: 40, lng: 40}, {initialDays: 1, transportMode: 'drive'})!;

    service.addActivity(trip.id, {kind: 'day', dayId: b.days[0].id}, {title: 'B Sight', category: 'sight'});

    // Move D (index 3) to index 0 -> [D, A, B, C]
    // Still adjacent: A->B, B->C. Non-adjacent pruned: C->D!
    service.reorderStops(trip.id, 3, 0);
    let updated = service.getTrip(trip.id)!;
    expect(updated.stops.map(s => s.id)).toEqual([d.id, a.id, b.id, c.id]);
    expect(updated.stops[2].days.length).toBe(2);
    expect(updated.stops[2].days[0].activities[0].title).toBe('B Sight');
    expect(updated.legs.map(l => `${l.fromStopId}->${l.toStopId}`).sort()).toEqual(
      [`${a.id}->${b.id}`, `${b.id}->${c.id}`].sort(),
    );

    // Undo restores order and pruned C->D leg
    expect(service.undoLastAction()).toBe(true);
    updated = service.getTrip(trip.id)!;
    expect(updated.stops.map(s => s.id)).toEqual([a.id, b.id, c.id, d.id]);
    expect(updated.legs.length).toBe(3);
  });

  it('creates, updates, removes stops and upserts/prunes empty RouteLegs', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Stop & Leg CRUD',
      description: '',
      status: 'planned',
      color: '#0d9488',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    const s1 = service.addStop(trip.id, {
      name: '  Tokyo  ',
      lat: 35.68,
      lng: 139.65,
      stay: {name: 'Hotel A', lat: 35.69, lng: 139.7},
    })!;
    const s2 = service.addStop(trip.id, {name: 'Kyoto', lat: 35.01, lng: 135.77})!;
    expect(s1.name).toBe('Tokyo');
    expect(s1.days.length).toBe(2);

    // Clear hotel stay
    service.updateStop(trip.id, s1.id, {stay: undefined});
    expect(service.getTrip(trip.id)!.stops[0].stay).toBeUndefined();

    // Upsert leg
    const leg = service.upsertRouteLeg(trip.id, s1.id, s2.id, {
      mode: 'train',
      departureTime: '09:00',
      durationMinutes: 135,
      carrier: '  Nozomi 21  ',
    });
    expect(leg?.carrier).toBe('Nozomi 21');
    expect(service.getTrip(trip.id)!.legs.length).toBe(1);

    // Clearing all optional fields removes empty leg record
    const cleared = service.upsertRouteLeg(trip.id, s1.id, s2.id, {
      mode: undefined,
      departureTime: '',
      durationMinutes: undefined,
      carrier: '   ',
      notes: undefined,
      documentId: undefined,
      expenseId: undefined,
    });
    expect(cleared).toBeUndefined();
    expect(service.getTrip(trip.id)!.legs.length).toBe(0);

    // Removing stop also removes touching legs
    service.upsertRouteLeg(trip.id, s1.id, s2.id, {mode: 'train'});
    service.removeStop(trip.id, s2.id);
    expect(service.getTrip(trip.id)!.stops.length).toBe(1);
    expect(service.getTrip(trip.id)!.legs.length).toBe(0);
    expect(service.undoLastAction()).toBe(true);
    expect(service.getTrip(trip.id)!.stops.length).toBe(2);
    expect(service.getTrip(trip.id)!.legs.length).toBe(1);
  });

  it('duplicates a trip with fresh IDs and remaps RouteLeg stop IDs, documentIds, and expenseIds', () => {
    const service = TestBed.inject(TripService);
    const original = service.getTrip('2')!;
    const copy = service.duplicateTrip(original.id)!;

    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe('Japan Adventure (Copy)');
    expect(copy.status).toBe('planned');

    const copyStopIds = new Set(copy.stops.map(s => s.id));
    for (const s of copy.stops) {
      expect(original.stops.some(os => os.id === s.id)).toBe(false);
    }
    const copyDocIds = new Set(copy.documents.map(d => d.id));
    const copyExpenseIds = new Set(copy.budget.expenses.map(e => e.id));

    for (const leg of copy.legs) {
      expect(copyStopIds.has(leg.fromStopId)).toBe(true);
      expect(copyStopIds.has(leg.toStopId)).toBe(true);
      if (leg.documentId) {
        expect(copyDocIds.has(leg.documentId)).toBe(true);
        expect(original.documents.some(d => d.id === leg.documentId)).toBe(false);
      }
      if (leg.expenseId) {
        expect(copyExpenseIds.has(leg.expenseId)).toBe(true);
        expect(original.budget.expenses.some(e => e.id === leg.expenseId)).toBe(false);
      }
    }

    const linkedActs = copy.stops
      .flatMap(s => [...s.days.flatMap(d => d.activities), ...s.ideas])
      .filter(a => a.documentId || a.expenseId);
    expect(linkedActs.length).toBeGreaterThan(0);
    for (const act of linkedActs) {
      if (act.documentId) expect(copyDocIds.has(act.documentId)).toBe(true);
      if (act.expenseId) expect(copyExpenseIds.has(act.expenseId)).toBe(true);
    }
  });

  it('supports unified moveActivity across stops, ideas, and days', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Move Matrix',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    const s1 = service.addStop(trip.id, {name: 'S1', lat: 10, lng: 10}, {initialDays: 1})!;
    const s2 = service.addStop(trip.id, {name: 'S2', lat: 20, lng: 20}, {initialDays: 1})!;

    const idea1 = service.addActivity(
      trip.id,
      {kind: 'ideas', stopId: s1.id},
      {title: 'Idea One', category: 'sight', time: '09:30', durationMinutes: 60},
    )!;
    const idea2 = service.addActivity(
      trip.id,
      {kind: 'ideas', stopId: s1.id},
      {title: 'Idea Two', category: 'food'},
    )!;

    // Ideas -> Ideas reorder
    service.moveActivity(
      trip.id,
      {kind: 'ideas', stopId: s1.id},
      {kind: 'ideas', stopId: s1.id},
      1,
      0,
    );
    expect(service.getTrip(trip.id)!.stops[0].ideas.map(i => i.id)).toEqual([idea2.id, idea1.id]);

    // Ideas (s1) -> Day (s2) cross-stop move
    service.moveActivity(
      trip.id,
      {kind: 'ideas', stopId: s1.id},
      {kind: 'day', dayId: s2.days[0].id},
      1,
      0,
    );
    expect(service.getTrip(trip.id)!.stops[0].ideas.map(i => i.id)).toEqual([idea2.id]);
    expect(service.getTrip(trip.id)!.stops[1].days[0].activities[0].id).toBe(idea1.id);

    // Day (s2) -> Day (s1) cross-stop move
    service.moveActivity(
      trip.id,
      {kind: 'day', dayId: s2.days[0].id},
      {kind: 'day', dayId: s1.days[0].id},
      0,
      0,
    );
    expect(service.getTrip(trip.id)!.stops[1].days[0].activities.length).toBe(0);
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities[0].id).toBe(idea1.id);
  });

  it('promotes a bucket item to a new v3 TripStop with 2 starter days or into an existing trip', () => {
    const service = TestBed.inject(TripService);
    const list = service.bucketLists()[0];
    const item = list.items[0];
    const initialTripsCount = service.trips().length;

    const created = service.promoteBucketItemToTrip(list.id, item.id)!;
    expect(service.trips().length).toBe(initialTripsCount + 1);
    expect(created.status).toBe('planned');
    expect(created.stops.length).toBe(1);
    expect(created.stops[0].name).toBe(item.name);
    expect(created.stops[0].days.length).toBe(2);
    expect(created.stops[0].ideas).toEqual([]);

    const existingBefore = service.getTrip('2')!.stops.length;
    const updated = service.promoteBucketItemToTrip(list.id, item.id, '2')!;
    expect(updated.stops.length).toBe(existingBefore + 1);
    expect(updated.stops.at(-1)!.days.length).toBe(2);
  });

  it('exports v3 JSON, rejects legacy v2 imports, supports merge/replace, and recovers from malformed storage', () => {
    const service = TestBed.inject(TripService);
    const snapshot = service.exportData();
    const parsedSnapshot = JSON.parse(snapshot) as {version: number};
    expect(parsedSnapshot.version).toBe(3);

    const legacyV2 = JSON.stringify({
      version: 2,
      trips: [{id: 'old', name: 'Legacy', locations: []}],
      bucketLists: [],
    });
    expect(service.importData(legacyV2).ok).toBe(false);
    expect(service.importData('not json').ok).toBe(false);
    expect(service.importData('{}').ok).toBe(false);

    const extra = service.addTrip({
      name: 'Extra Trip',
      description: '',
      status: 'planned',
      color: '#ec4899',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    service.deleteTrip('1');
    expect(service.importData(snapshot, 'merge').ok).toBe(true);
    expect(service.getTrip('1')).toBeDefined();
    expect(service.getTrip(extra.id)).toBeDefined();

    expect(service.importData(snapshot, 'replace').ok).toBe(true);
    expect(service.getTrip('1')).toBeDefined();
    expect(service.getTrip(extra.id)).toBeUndefined();

    service.resetDemoData();
    expect(service.trips().length).toBe(2);

    TestBed.resetTestingModule();
    localStorage.clear();
    localStorage.setItem(V3_META_KEY, '{broken-meta');
    localStorage.setItem(`${V3_TRIP_KEY_PREFIX}1`, '{broken-trip');
    localStorage.setItem(V3_BUCKETS_KEY, '"not-an-array"');
    TestBed.configureTestingModule({});
    const freshV3 = TestBed.inject(TripService);
    expect(freshV3.trips().length).toBe(2);
    expect(freshV3.bucketLists().length).toBe(2);
  });

  it('localizes duplicate suffix and toast messages in zh-CN mode', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale('zh-CN');

    const service = TestBed.inject(TripService);
    const copy = service.duplicateTrip('2')!;
    expect(copy.name).toBe('日本漫游计划（副本）');
    expect(service.toast()?.message).toBe('已复制“日本漫游计划”');

    service.deleteTrip(copy.id);
    expect(service.toast()?.message).toBe(`已删除“${copy.name}”`);
    expect(service.toast()?.canUndo).toBe(true);

    service.undoLastAction();
    expect(service.toast()?.message).toContain('已恢复：');
  });

  it('computes visited and planned ISO country codes across trip.stops', () => {
    const service = TestBed.inject(TripService);
    expect(service.visitedCountryCodes().sort()).toEqual(['FR', 'GB', 'IT']);
    expect(service.plannedCountryCodes()).toEqual(['JP']);
    expect(service.totalCountriesVisited()).toBe(3);

    service.addTrip({
      name: 'Asia Past',
      description: '',
      status: 'past',
      color: '#0d9488',
      stops: [
        {id: 'c1', name: '巴黎', lat: 48.85, lng: 2.35, countryCode: 'FR', days: [], ideas: []},
        {id: 'c2', name: '大阪，日本', lat: 34.69, lng: 135.5, days: [], ideas: []},
        {id: 'c3', name: 'Reykjavik', lat: 64.14, lng: -21.94, countryCode: 'is', days: [], ideas: []},
      ],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    expect(service.totalCountriesVisited()).toBe(5);
    expect(service.plannedCountryCodes()).toEqual([]); // JP is now visited!
  });

  it('deduplicates bulk packing items and supports edit, reset, and clear packed', () => {
    const service = TestBed.inject(TripService);
    const trip = service.getTrip('1')!;

    service.addPackingItem(trip.id, {name: 'Passport', category: 'Documents', packed: true});
    const added = service.addPackingItemsBulk(trip.id, [
      {name: '  passport  ', category: 'Documents'},
      {name: 'Adapter', category: 'Electronics'},
      {name: 'adapter', category: 'Electronics'},
      {name: 'Sunglasses', category: 'Accessories'},
    ]);
    expect(added).toBe(2);

    const adapter = service.getTrip(trip.id)!.packingList.find(i => i.name === 'Adapter')!;
    service.updatePackingItem(trip.id, adapter.id, {
      name: '  EU Adapter  ',
      category: 'Tech',
      packed: true,
    });
    expect(service.getTrip(trip.id)!.packingList.find(i => i.id === adapter.id)).toMatchObject({
      name: 'EU Adapter',
      category: 'Tech',
      packed: true,
    });

    service.resetPackingList(trip.id);
    expect(service.getTrip(trip.id)!.packingList.every(i => !i.packed)).toBe(true);

    service.togglePackingItem(trip.id, adapter.id);
    service.clearPackedItems(trip.id);
    expect(service.getTrip(trip.id)!.packingList.map(i => i.name)).toEqual([
      'Passport',
      'Sunglasses',
    ]);
  });

  it('supports multi-currency budget settings, traveler clamping, and foreign expenses', () => {
    const service = TestBed.inject(TripService);
    const trip = service.getTrip('2')!;
    expect(trip.budget.currency).toBe('USD');
    expect(trip.budget.travelers).toBe(1);

    service.updateTripBudgetSettings('2', {travelers: 0});
    expect(service.getTrip('2')?.budget.travelers).toBe(1);
    service.updateTripBudgetSettings('2', {travelers: 150});
    expect(service.getTrip('2')?.budget.travelers).toBe(99);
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
      description: 'Seat reservation',
      date: '2027-04-12',
      currency: 'USD',
      exchangeRate: 2,
    });
    const addedExp = service.getTrip('2')!.budget.expenses.find(e => e.description === 'Ramen')!;
    const homeExp = service.getTrip('2')!.budget.expenses.find(e => e.description === 'Seat reservation')!;
    expect(addedExp).toMatchObject({amount: 8500, currency: 'JPY', exchangeRate: 0.0065});
    expect(homeExp.currency).toBeUndefined();
    expect(homeExp.exchangeRate).toBeUndefined();

    service.updateTripExpense('2', addedExp.id, {currency: 'eur', exchangeRate: 1.09, amount: 50});
    expect(service.getTrip('2')!.budget.expenses.find(e => e.id === addedExp.id)).toMatchObject({
      amount: 50,
      currency: 'EUR',
      exchangeRate: 1.09,
    });

    // Duplicating preserves currency, travelers, and expense FX metadata
    const copy = service.duplicateTrip('2')!;
    expect(copy.budget.currency).toBe('USD');
    expect(copy.budget.travelers).toBe(2);
    expect(copy.budget.expenses.find(e => e.description === 'Ramen')).toMatchObject({
      amount: 50,
      currency: 'EUR',
      exchangeRate: 1.09,
    });

    // Switching trip home currency to EUR clears currency/exchangeRate on matching expenses
    service.updateTripBudgetSettings('2', {currency: 'EUR'});
    const updatedExp = service.getTrip('2')!.budget.expenses.find(e => e.id === addedExp.id)!;
    expect(updatedExp.currency).toBeUndefined();
    expect(updatedExp.exchangeRate).toBeUndefined();
  });

  it('creates, updates, and deletes trips with trimmed fields and timestamps', () => {
    const service = TestBed.inject(TripService);
    const created = service.addTrip({
      name: '  Iceland Ring Road  ',
      description: '  Waterfalls and glaciers  ',
      status: 'planned',
      color: '#06b6d4',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
      packingList: [{id: 'orig-pack', name: 'Jacket', category: 'Clothing', packed: true}],
    });

    expect(created.name).toBe('Iceland Ring Road');
    expect(created.description).toBe('Waterfalls and glaciers');
    expect(created.createdAt).toBeDefined();
    expect(created.updatedAt).toBeDefined();
    expect(service.getTrip(created.id)).toBeDefined();

    service.updateTrip({...created, name: '  Iceland 2027  '});
    expect(service.getTrip(created.id)?.name).toBe('Iceland 2027');

    // Duplicate resets packed flags and assigns fresh packing item IDs
    const copy = service.duplicateTrip(created.id)!;
    expect(copy.packingList[0].id).not.toBe('orig-pack');
    expect(copy.packingList[0].packed).toBe(false);

    service.deleteTrip(created.id);
    expect(service.getTrip(created.id)).toBeUndefined();
    expect(service.toast()?.canUndo).toBe(true);

    expect(service.undoLastAction()).toBe(true);
    expect(service.getTrip(created.id)?.name).toBe('Iceland 2027');
  });

  it('toggles trip status between planned and past', () => {
    const service = TestBed.inject(TripService);
    expect(service.getTrip('2')?.status).toBe('planned');
    service.toggleTripStatus('2');
    expect(service.getTrip('2')?.status).toBe('past');
    service.toggleTripStatus('2');
    expect(service.getTrip('2')?.status).toBe('planned');
  });

  it('persists Train, Visa, and Insurance document types', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Docs Test',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    service.addTripDocument(trip.id, {title: 'Eurostar', type: 'Train'});
    service.addTripDocument(trip.id, {title: 'Schengen Visa', type: 'Visa'});
    service.addTripDocument(trip.id, {title: 'Travel Guard', type: 'Insurance'});

    expect(service.getTrip(trip.id)!.documents.map(d => d.type)).toEqual([
      'Train',
      'Visa',
      'Insurance',
    ]);
  });

  it('validates budget totals, rejects zero/blank expenses, and inline edits expenses and documents', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Budget Validation',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    service.updateTripBudgetTotal(trip.id, -500);
    expect(service.getTrip(trip.id)?.budget.total).toBe(0);

    service.updateTripBudgetTotal(trip.id, 1200);
    expect(service.getTrip(trip.id)?.budget.total).toBe(1200);

    service.addTripExpense(trip.id, {
      amount: 0,
      category: 'Food',
      description: 'Zero',
      date: '2023-06-01',
    });
    service.addTripExpense(trip.id, {
      amount: 25,
      category: 'Food',
      description: '   ',
      date: '2023-06-01',
    });
    service.addTripExpense(trip.id, {
      amount: 42.5,
      category: 'Food',
      description: '  Pizza  ',
      date: '2023-06-01',
    });

    let expenses = service.getTrip(trip.id)!.budget.expenses;
    expect(expenses.length).toBe(1);
    service.updateTripExpense(trip.id, expenses[0].id, {
      description: '  Neapolitan Pizza  ',
      amount: 55,
    });
    // Invalid patch is ignored
    service.updateTripExpense(trip.id, expenses[0].id, {amount: -10});
    expenses = service.getTrip(trip.id)!.budget.expenses;
    expect(expenses[0].description).toBe('Neapolitan Pizza');
    expect(expenses[0].amount).toBe(55);

    service.addTripDocument(trip.id, {
      title: 'Hotel Booking',
      type: 'Hotel',
      referenceNumber: ' HTL-123 ',
    });
    const doc = service.getTrip(trip.id)!.documents[0];
    service.updateTripDocument(trip.id, doc.id, {
      title: '  Boutique Hotel  ',
      url: ' https://example.com/booking ',
      notes: ' Check-in 3pm ',
    });
    expect(service.getTrip(trip.id)!.documents[0]).toMatchObject({
      title: 'Boutique Hotel',
      referenceNumber: 'HTL-123',
      url: 'https://example.com/booking',
      notes: 'Check-in 3pm',
    });
  });

  it('supports photo CRUD with Undo, document attachment clearing, duplicate mediaId preservation, and undo-safe orphan pruning', async () => {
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
    })!;
    expect(service.getTrip('2')!.photos[0].mediaId).toBe(savedPhoto.mediaId);

    service.updateTripPhoto('2', addedPhoto.id, {caption: 'Fushimi Inari'});
    expect(service.getTrip('2')!.photos[0].caption).toBe('Fushimi Inari');

    service.addTripDocument('2', {
      title: 'Shinkansen Ticket',
      type: 'Train',
      mediaId: savedDoc.mediaId,
      fileName: savedDoc.fileName,
      mimeType: savedDoc.mimeType,
      sizeBytes: savedDoc.sizeBytes,
    });
    const addedDoc = service
      .getTrip('2')!
      .documents.find(d => d.title === 'Shinkansen Ticket')!;
    expect(addedDoc).toMatchObject({
      mediaId: savedDoc.mediaId,
      fileName: 'rail.pdf',
      mimeType: 'application/pdf',
    });

    // Duplicating preserves mediaId references on photos and documents
    const copy = service.duplicateTrip('2')!;
    expect(copy.photos[0].mediaId).toBe(savedPhoto.mediaId);
    expect(
      copy.documents.find(d => d.title === 'Shinkansen Ticket')?.mediaId,
    ).toBe(savedDoc.mediaId);

    service.removeTripPhoto('2', addedPhoto.id);
    expect(service.getTrip('2')!.photos.length).toBe(0);
    expect(service.toast()?.canUndo).toBe(true);
    expect(await service.pruneUnusedMedia()).toBe(0);
    expect(await mediaStorage.getRecord(savedPhoto.mediaId)).not.toBeNull();

    service.undoLastAction();
    expect(service.getTrip('2')!.photos.length).toBe(1);

    // Explicitly clearing attachment removes mediaId/fileName/mimeType/sizeBytes
    service.updateTripDocument('2', addedDoc.id, {
      mediaId: undefined,
      fileName: undefined,
      mimeType: undefined,
      sizeBytes: undefined,
    });
    const clearedDoc = service.getTrip('2')!.documents.find(d => d.id === addedDoc.id)!;
    expect(clearedDoc.mediaId).toBeUndefined();
    expect(clearedDoc.fileName).toBeUndefined();
    expect(clearedDoc.mimeType).toBeUndefined();
    expect(clearedDoc.sizeBytes).toBeUndefined();

    service.resetDemoData();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(await mediaStorage.getRecord(savedPhoto.mediaId)).toBeNull();
    expect(await mediaStorage.getRecord(savedDoc.mediaId)).toBeNull();
  });

  it('persists, updates, clears, and duplicates activity place coordinates', () => {
    const service = TestBed.inject(TripService);
    const trip = service.addTrip({
      name: 'Place Test',
      description: '',
      status: 'planned',
      color: '#d95d39',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });
    const stop = service.addStop(trip.id, {name: 'Tokyo', lat: 35.68, lng: 139.65})!;
    const dayId = stop.days[0].id;

    const act = service.addActivity(
      trip.id,
      {kind: 'day', dayId},
      {
        title: 'Senso-ji Temple',
        category: 'sight',
        time: '09:30',
        place: {
          name: 'Senso-ji, Tokyo, Japan',
          lat: 35.714765,
          lng: 139.796655,
          address: '2-3-1 Asakusa',
        },
      },
    )!;
    expect(act.place).toEqual({
      name: 'Senso-ji, Tokyo, Japan',
      lat: 35.714765,
      lng: 139.796655,
      address: '2-3-1 Asakusa',
    });

    const copy = service.duplicateTrip(trip.id)!;
    expect(copy.stops[0].days[0].activities[0].place).toEqual(act.place);

    // Update place coordinates
    service.updateActivity(trip.id, {kind: 'day', dayId}, act.id, {
      place: {name: 'Kaminarimon Gate', lat: 35.7111, lng: 139.7964},
    });
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities[0].place).toEqual({
      name: 'Kaminarimon Gate',
      lat: 35.7111,
      lng: 139.7964,
      address: undefined,
    });

    // Clearing place removes it explicitly
    service.updateActivity(trip.id, {kind: 'day', dayId}, act.id, {
      place: undefined,
    });
    expect(service.getTrip(trip.id)!.stops[0].days[0].activities[0].place).toBeUndefined();
  });

  it('supports link CRUD with Undo and sanitizes unsafe URLs in links, documents, and v3 imports', () => {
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
    expect(service.getTrip('1')!.documents.at(-1)!.url).toBeUndefined();

    const payload = JSON.stringify({
      version: 3,
      trips: [
        {
          id: 'imp-1',
          name: 'Imported',
          description: '',
          status: 'planned',
          color: '#2563eb',
          stops: [],
          legs: [],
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
    expect(imported.documents[0].url).toBeUndefined();
  });

  it('computes wishlistCountryCodes strictly from unvisited items excluding visited/planned without modifying totalCountriesVisited', () => {
    const service = TestBed.inject(TripService);
    // Replace buckets with a controlled single-item list containing PE (unvisited), JP (planned), FR (past)
    const customList = service.addBucketList('Controlled', '#d97706', 'Test list')!;
    for (const existing of service.bucketLists()) {
      if (existing.id !== customList.id) {
        service.deleteBucketList(existing.id);
      }
    }
    const peItem = service.addBucketListItem(customList.id, {
      name: 'Machu Picchu, Peru',
      lat: -13.1631,
      lng: -72.545,
      countryCode: 'pe',
      countryName: 'Peru',
      visited: false,
    })!;
    service.addBucketListItem(customList.id, {
      name: 'Naoshima, Japan',
      lat: 34.459,
      lng: 133.995,
      countryCode: 'JP',
      countryName: 'Japan',
      visited: false,
    });
    service.addBucketListItem(customList.id, {
      name: 'Nice, France',
      lat: 43.7102,
      lng: 7.262,
      countryCode: 'FR',
      countryName: 'France',
      visited: false,
    });

    expect(service.totalCountriesVisited()).toBe(3);
    expect(service.wishlistCountryCodes()).toEqual(['PE']);

    service.toggleBucketListItemVisited(customList.id, peItem.id);
    expect(service.wishlistCountryCodes()).toEqual([]);
    expect(service.visitedCountryCodes()).not.toContain('PE');
    expect(service.totalCountriesVisited()).toBe(3);
  });

  it('toggleBucketListItemVisited sets visitedAt when marking visited and clears it when unmarking', () => {
    const service = TestBed.inject(TripService);
    const list = service.bucketLists()[0];
    const itemId = list.items[0].id;

    service.toggleBucketListItemVisited(list.id, itemId);
    const visitedItem = service.bucketLists()[0].items.find(i => i.id === itemId)!;
    expect(visitedItem.visited).toBe(true);
    expect(visitedItem.visitedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    service.toggleBucketListItemVisited(list.id, itemId);
    const unvisitedItem = service.bucketLists()[0].items.find(i => i.id === itemId)!;
    expect(unvisitedItem.visited).toBe(false);
    expect(unvisitedItem.visitedAt).toBeUndefined();
  });

  it('moveBucketListItem reorders within a list and moves items across two lists atomically', () => {
    const service = TestBed.inject(TripService);
    const [listA, listB] = service.bucketLists();
    const initialAIds = listA.items.map(i => i.id);
    const initialBIds = listB.items.map(i => i.id);

    // Same-list reorder: move index 0 -> 1
    service.moveBucketListItem(listA.id, listA.id, 0, 1);
    const reorderedA = service.bucketLists().find(l => l.id === listA.id)!;
    expect(reorderedA.items[0].id).toBe(initialAIds[1]);
    expect(reorderedA.items[1].id).toBe(initialAIds[0]);

    // Cross-list move: move first item of A to index 1 of B
    const movedId = reorderedA.items[0].id;
    service.moveBucketListItem(listA.id, listB.id, 0, 1);
    const afterA = service.bucketLists().find(l => l.id === listA.id)!;
    const afterB = service.bucketLists().find(l => l.id === listB.id)!;
    expect(afterA.items.some(i => i.id === movedId)).toBe(false);
    expect(afterA.items.length).toBe(initialAIds.length - 1);
    expect(afterB.items.length).toBe(initialBIds.length + 1);
    expect(afterB.items[1].id).toBe(movedId);
  });

  it('promoteBucketItemToTrip copies countryCode/countryName and sets linkedTripId; deleteTrip clears linkedTripId and Undo restores both', () => {
    const service = TestBed.inject(TripService);
    const list = service.bucketLists()[0];
    const item = service.addBucketListItem(list.id, {
      name: 'Cusco, Peru',
      lat: -13.5319,
      lng: -71.9675,
      countryCode: 'pe',
      countryName: 'Peru',
      notes: 'Acclimatize first',
    })!;

    const created = service.promoteBucketItemToTrip(list.id, item.id)!;
    expect(created.stops[0].countryCode).toBe('PE');
    expect(created.stops[0].countryName).toBe('Peru');
    expect(
      service
        .bucketLists()
        .find(l => l.id === list.id)!
        .items.find(i => i.id === item.id)!.linkedTripId,
    ).toBe(created.id);

    // Promote another item into an existing trip and verify countryCode/countryName copied
    const existingItem = service.addBucketListItem(list.id, {
      name: 'Arequipa, Peru',
      lat: -16.409,
      lng: -71.5375,
      countryCode: 'pe',
      countryName: 'Peru',
    })!;
    const updatedTrip = service.promoteBucketItemToTrip(
      list.id,
      existingItem.id,
      created.id,
    )!;
    expect(updatedTrip.stops.at(-1)?.countryCode).toBe('PE');
    expect(updatedTrip.stops.at(-1)?.countryName).toBe('Peru');
    expect(
      service
        .bucketLists()
        .find(l => l.id === list.id)!
        .items.find(i => i.id === existingItem.id)!.linkedTripId,
    ).toBe(created.id);

    // Deleting trip clears linkedTripId on all linked items
    service.deleteTrip(created.id);
    expect(service.getTrip(created.id)).toBeUndefined();
    const afterDeleteList = service.bucketLists().find(l => l.id === list.id)!;
    expect(
      afterDeleteList.items.find(i => i.id === item.id)!.linkedTripId,
    ).toBeUndefined();
    expect(
      afterDeleteList.items.find(i => i.id === existingItem.id)!.linkedTripId,
    ).toBeUndefined();

    // Undo restores both the deleted trip and both linkedTripId references atomically
    expect(service.undoLastAction()).toBe(true);
    expect(service.getTrip(created.id)).toBeDefined();
    const afterUndoList = service.bucketLists().find(l => l.id === list.id)!;
    expect(afterUndoList.items.find(i => i.id === item.id)!.linkedTripId).toBe(
      created.id,
    );
    expect(
      afterUndoList.items.find(i => i.id === existingItem.id)!.linkedTripId,
    ).toBe(created.id);
  });

  it('promoteBucketItemToStopIdea appends typed activity to stop.ideas and links item to trip under Undo', () => {
    const service = TestBed.inject(TripService);
    const list = service.bucketLists()[0];
    const item = service.addBucketListItem(list.id, {
      name: 'Tsukiji Outer Market',
      lat: 35.6655,
      lng: 139.7707,
      category: 'food',
      notes: 'Try tamagoyaki',
      countryCode: 'JP',
    })!;

    const idea = service.promoteBucketItemToStopIdea(
      list.id,
      item.id,
      '2',
      's-tokyo',
    )!;
    expect(idea).toMatchObject({
      title: 'Tsukiji Outer Market',
      category: 'food',
      notes: 'Try tamagoyaki',
      place: {
        name: 'Tsukiji Outer Market',
        lat: 35.6655,
        lng: 139.7707,
      },
    });
    expect(
      service.getTrip('2')!.stops[0].ideas.some(i => i.id === idea.id),
    ).toBe(true);
    expect(
      service
        .bucketLists()
        .find(l => l.id === list.id)!
        .items.find(i => i.id === item.id)!.linkedTripId,
    ).toBe('2');
    expect(service.toast()?.canUndo).toBe(true);

    expect(service.undoLastAction()).toBe(true);
    expect(
      service.getTrip('2')!.stops[0].ideas.some(i => i.id === idea.id),
    ).toBe(false);
    expect(
      service
        .bucketLists()
        .find(l => l.id === list.id)!
        .items.find(i => i.id === item.id)!.linkedTripId,
    ).toBeUndefined();
  });

  it('createTripFromBucketItems builds ordered multi-stop planned v3 trip, links all selected items, and formats default names for 1, 2, and 3+ items', () => {
    const service = TestBed.inject(TripService);
    const list = service.addBucketList('Multi-Stop Test', '#0d9488')!;
    const i1 = service.addBucketListItem(list.id, {
      name: 'Lisbon, Portugal',
      lat: 38.7223,
      lng: -9.1393,
      countryCode: 'PT',
      countryName: 'Portugal',
      notes: 'Ride tram 28',
    })!;
    const i2 = service.addBucketListItem(list.id, {
      name: 'Porto, Portugal',
      lat: 41.1579,
      lng: -8.6291,
      countryCode: 'PT',
      countryName: 'Portugal',
      notes: 'Ribeira sunset',
    })!;
    const i3 = service.addBucketListItem(list.id, {
      name: 'Seville, Spain',
      lat: 37.3891,
      lng: -5.9845,
      countryCode: 'ES',
      countryName: 'Spain',
    })!;

    // 1 item default name
    const trip1 = service.createTripFromBucketItems([
      {listId: list.id, itemId: i1.id},
    ])!;
    expect(trip1.name).toBe('Lisbon');
    expect(trip1.stops.length).toBe(1);
    expect(trip1.stops[0].days.length).toBe(2);

    // 2 items default name
    const trip2 = service.createTripFromBucketItems(
      [
        {listId: list.id, itemId: i1.id},
        {listId: list.id, itemId: i2.id},
      ],
      {daysPerStop: 3},
    )!;
    expect(trip2.name).toBe('Lisbon & Porto');
    expect(trip2.stops.map(s => s.days.length)).toEqual([3, 3]);

    // 3+ items with duplicate entry deduplicated, clamped daysPerStop
    const trip3 = service.createTripFromBucketItems(
      [
        {listId: list.id, itemId: i1.id},
        {listId: list.id, itemId: i2.id},
        {listId: list.id, itemId: i1.id},
        {listId: list.id, itemId: i3.id},
      ],
      {daysPerStop: 20},
    )!;
    expect(trip3.name).toBe('Lisbon + 2 more');
    expect(trip3.status).toBe('planned');
    expect(trip3.legs).toEqual([]);
    expect(trip3.stops.map(s => s.name)).toEqual([
      'Lisbon, Portugal',
      'Porto, Portugal',
      'Seville, Spain',
    ]);
    expect(trip3.stops.map(s => s.countryCode)).toEqual(['PT', 'PT', 'ES']);
    expect(trip3.stops.map(s => s.countryName)).toEqual([
      'Portugal',
      'Portugal',
      'Spain',
    ]);
    expect(trip3.stops.map(s => s.days.length)).toEqual([14, 14, 14]);
    expect(trip3.notes).toContain('Ride tram 28');
    expect(trip3.notes).toContain('Ribeira sunset');

    const updatedList = service.bucketLists().find(l => l.id === list.id)!;
    expect(updatedList.items.every(i => i.linkedTripId === trip3.id)).toBe(true);

    // Undo removes trip3 and restores previous linkedTripId (trip2.id for i1/i2, undefined for i3)
    expect(service.undoLastAction()).toBe(true);
    expect(service.getTrip(trip3.id)).toBeUndefined();
    const revertedList = service.bucketLists().find(l => l.id === list.id)!;
    expect(revertedList.items.find(i => i.id === i1.id)!.linkedTripId).toBe(
      trip2.id,
    );
    expect(revertedList.items.find(i => i.id === i2.id)!.linkedTripId).toBe(
      trip2.id,
    );
    expect(
      revertedList.items.find(i => i.id === i3.id)!.linkedTripId,
    ).toBeUndefined();
  });

  it('importData preserves linkedTripId referencing an existing local trip on merge mode and prunes dangling linkedTripId on replace mode', () => {
    const service = TestBed.inject(TripService);
    const localTrip = service.addTrip({
      name: 'Local Existing Trip',
      description: '',
      status: 'planned',
      color: '#2563eb',
      stops: [],
      legs: [],
      notes: '',
      links: [],
      photos: [],
    });

    const mergePayload = JSON.stringify({
      version: 3,
      trips: [],
      bucketLists: [
        {
          id: 'merged-bl',
          name: 'Merged List',
          color: '#d97706',
          items: [
            {
              id: 'm-local-link',
              name: 'Points To Local',
              lat: 10,
              lng: 20,
              addedAt: '2026-01-01T00:00:00.000Z',
              linkedTripId: localTrip.id,
            },
            {
              id: 'm-dangling',
              name: 'Points Nowhere',
              lat: 11,
              lng: 21,
              addedAt: '2026-01-01T00:00:00.000Z',
              linkedTripId: 'nonexistent-trip',
            },
          ],
        },
      ],
    });

    expect(service.importData(mergePayload, 'merge').ok).toBe(true);
    const mergedList = service.bucketLists().find(b => b.id === 'merged-bl')!;
    expect(
      mergedList.items.find(i => i.id === 'm-local-link')!.linkedTripId,
    ).toBe(localTrip.id);
    expect(
      mergedList.items.find(i => i.id === 'm-dangling')!.linkedTripId,
    ).toBeUndefined();

    const replacePayload = JSON.stringify({
      version: 3,
      trips: [
        {
          id: 'incoming-only',
          name: 'Incoming Only',
          description: '',
          status: 'planned',
          color: '#0d9488',
          stops: [],
          legs: [],
          notes: '',
          links: [],
          photos: [],
        },
      ],
      bucketLists: [
        {
          id: 'replace-bl',
          name: 'Replaced List',
          color: '#d97706',
          items: [
            {
              id: 'r-old-local',
              name: 'Old Local Link',
              lat: 10,
              lng: 20,
              addedAt: '2026-01-01T00:00:00.000Z',
              linkedTripId: localTrip.id,
            },
            {
              id: 'r-incoming-valid',
              name: 'Valid Incoming Link',
              lat: 11,
              lng: 21,
              addedAt: '2026-01-01T00:00:00.000Z',
              linkedTripId: 'incoming-only',
            },
          ],
        },
      ],
    });

    expect(service.importData(replacePayload, 'replace').ok).toBe(true);
    const replacedList = service.bucketLists().find(b => b.id === 'replace-bl')!;
    expect(
      replacedList.items.find(i => i.id === 'r-old-local')!.linkedTripId,
    ).toBeUndefined();
    expect(
      replacedList.items.find(i => i.id === 'r-incoming-valid')!.linkedTripId,
    ).toBe('incoming-only');
  });
});
