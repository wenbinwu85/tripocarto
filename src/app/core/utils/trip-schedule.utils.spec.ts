import {describe, expect, it} from 'vitest';
import {DEFAULT_CURRENCY, ItineraryActivity, Trip, TripStop} from '../models/trip.model';
import {
  deriveTripSchedule,
  findNearestStop,
  formatDurationMinutes,
  hasOutOfOrderTimedActivities,
} from './trip-schedule.utils';

function makeStop(
  id: string,
  name: string,
  dayCount: number,
  overrides?: Partial<TripStop>,
): TripStop {
  return {
    id,
    name,
    lat: 35.6762,
    lng: 139.6503,
    days: Array.from({length: dayCount}, (_, idx) => ({
      id: `${id}-d${idx + 1}`,
      activities: [],
    })),
    ideas: [],
    ...overrides,
  };
}

function makeTrip(overrides: Partial<Trip>): Trip {
  return {
    id: 't1',
    name: 'Test Trip',
    description: '',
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

describe('trip-schedule.utils', () => {
  it('derives sequential dates, nights, transfer days, and anchorCoord for multi-stop dated trip', () => {
    const hotel = {name: 'Shinjuku Granbell', lat: 35.6967, lng: 139.7044};
    const tokyo = makeStop('tokyo', 'Tokyo', 3, {
      stay: hotel,
      days: [
        {
          id: 't-d1',
          activities: [
            {id: 'a1', title: 'Senso-ji', category: 'sight', durationMinutes: 90},
          ],
        },
        {id: 't-d2', activities: []},
        {id: 't-d3', activities: []},
      ],
    });
    const kyoto = makeStop('kyoto', 'Kyoto', 2, {
      lat: 35.0116,
      lng: 135.7681,
      days: [
        {
          id: 'k-d1',
          activities: [
            {id: 'a2', title: 'Kiyomizu-dera', category: 'sight', durationMinutes: 60},
          ],
        },
        {id: 'k-d2', activities: []},
      ],
    });
    const leg = {
      id: 'leg-1',
      fromStopId: 'tokyo',
      toStopId: 'kyoto',
      mode: 'train' as const,
      departureTime: '09:00',
      durationMinutes: 140,
      carrier: 'Shinkansen Nozomi',
    };

    const schedule = deriveTripSchedule(
      makeTrip({startDate: '2027-04-10', stops: [tokyo, kyoto], legs: [leg]}),
    );

    expect(schedule.effectiveStartDate).toBe('2027-04-10');
    expect(schedule.effectiveEndDate).toBe('2027-04-14');
    expect(schedule.totalDays).toBe(5);
    expect(schedule.totalNights).toBe(4);
    expect(schedule.lastOvernightStopIndex).toBe(1);

    const [sTokyo, sKyoto] = schedule.stops;
    expect(sTokyo.anchorCoord).toEqual(hotel);
    expect(sTokyo.nights).toBe(3);
    expect(sTokyo.arrivalDate).toBe('2027-04-10');
    expect(sTokyo.departureDate).toBe('2027-04-13');
    expect(sTokyo.isLastOvernightStop).toBe(false);

    expect(sKyoto.anchorCoord).toEqual({name: 'Kyoto', lat: 35.0116, lng: 135.7681});
    expect(sKyoto.nights).toBe(1);
    expect(sKyoto.arrivalDate).toBe('2027-04-13');
    expect(sKyoto.departureDate).toBe('2027-04-14');
    expect(sKyoto.isLastOvernightStop).toBe(true);
    expect(sTokyo.nights + sKyoto.nights).toBe(schedule.totalNights);

    expect(schedule.allDays.map(d => ({num: d.dayNumber, date: d.date}))).toEqual([
      {num: 1, date: '2027-04-10'},
      {num: 2, date: '2027-04-11'},
      {num: 3, date: '2027-04-12'},
      {num: 4, date: '2027-04-13'},
      {num: 5, date: '2027-04-14'},
    ]);
    expect(schedule.allDays[0].isTransferDay).toBe(false);
    expect(schedule.allDays[0].plannedMinutes).toBe(90);

    const transferDay = schedule.dayById.get('k-d1')!;
    expect(transferDay.isTransferDay).toBe(true);
    expect(transferDay.fromStop?.id).toBe('tokyo');
    expect(transferDay.toStop?.id).toBe('kyoto');
    expect(transferDay.transferLeg?.id).toBe('leg-1');
    expect(transferDay.transferLegs.map(l => l.id)).toEqual(['leg-1']);
    expect(transferDay.plannedMinutes).toBe(200); // 60 activity + 140 leg
  });

  it('derives day numbers without dates for undated trips', () => {
    const schedule = deriveTripSchedule(
      makeTrip({
        startDate: undefined,
        endDate: undefined,
        stops: [makeStop('s1', 'Lisbon', 2), makeStop('s2', 'Porto', 1)],
      }),
    );

    expect(schedule.effectiveStartDate).toBeUndefined();
    expect(schedule.effectiveEndDate).toBeUndefined();
    expect(schedule.totalDays).toBe(3);
    expect(schedule.totalNights).toBe(2);
    expect(schedule.allDays.map(d => d.dayNumber)).toEqual([1, 2, 3]);
    expect(schedule.allDays.every(d => d.date === undefined)).toBe(true);
    expect(schedule.stops[0].arrivalDate).toBeUndefined();
    expect(schedule.stops[0].departureDate).toBeUndefined();
    expect(schedule.stops[0].nights).toBe(2);
    expect(schedule.stops[1].nights).toBe(0);
  });

  it('handles trailing and intermediate 0-day pass-through stops with clamped dates and rolled-up incomingLegChain', () => {
    const tokyo = makeStop('tokyo', 'Tokyo', 4);
    const hakone = makeStop('hakone', 'Hakone', 0, {lat: 35.2324, lng: 139.1069});
    const kyoto = makeStop('kyoto', 'Kyoto', 4, {lat: 35.0116, lng: 135.7681});
    const nikko = makeStop('nikko', 'Nikko', 0, {lat: 36.7198, lng: 139.6982});

    const legs = [
      {
        id: 'leg-th',
        fromStopId: 'tokyo',
        toStopId: 'hakone',
        mode: 'train' as const,
        durationMinutes: 85,
      },
      {
        id: 'leg-hk',
        fromStopId: 'hakone',
        toStopId: 'kyoto',
        mode: 'train' as const,
        durationMinutes: 140,
      },
      {
        id: 'leg-kn',
        fromStopId: 'kyoto',
        toStopId: 'nikko',
        mode: 'train' as const,
        durationMinutes: 180,
      },
    ];

    const schedule = deriveTripSchedule(
      makeTrip({
        startDate: '2027-04-10',
        stops: [tokyo, hakone, kyoto, nikko],
        legs,
      }),
    );

    expect(schedule.totalDays).toBe(8);
    expect(schedule.totalNights).toBe(7);
    expect(schedule.stops.reduce((sum, s) => sum + s.nights, 0)).toBe(7);
    expect(schedule.effectiveEndDate).toBe('2027-04-17');
    expect(schedule.lastOvernightStopIndex).toBe(2);

    const sHakone = schedule.stopById.get('hakone')!;
    expect(sHakone.isPassThrough).toBe(true);
    expect(sHakone.nights).toBe(0);
    expect(sHakone.arrivalDate).toBe('2027-04-14');
    expect(sHakone.departureDate).toBe('2027-04-14');

    const sKyoto = schedule.stopById.get('kyoto')!;
    expect(sKyoto.nights).toBe(3);
    expect(sKyoto.arrivalDate).toBe('2027-04-14');
    expect(sKyoto.departureDate).toBe('2027-04-17');
    expect(sKyoto.isLastOvernightStop).toBe(true);
    expect(sKyoto.incomingLegChain.map(l => l.id)).toEqual(['leg-th', 'leg-hk']);

    const kyotoTransferDay = schedule.dayById.get('kyoto-d1')!;
    expect(kyotoTransferDay.isTransferDay).toBe(true);
    expect(kyotoTransferDay.fromStop?.id).toBe('tokyo');
    expect(kyotoTransferDay.toStop?.id).toBe('kyoto');
    expect(kyotoTransferDay.transferLeg?.id).toBe('leg-hk');
    expect(kyotoTransferDay.transferLegs.map(l => l.id)).toEqual(['leg-th', 'leg-hk']);
    expect(kyotoTransferDay.plannedMinutes).toBe(225);

    const sNikko = schedule.stopById.get('nikko')!;
    expect(sNikko.isPassThrough).toBe(true);
    expect(sNikko.nights).toBe(0);
    expect(sNikko.arrivalDate).toBe('2027-04-17');
    expect(sNikko.departureDate).toBe('2027-04-17');
  });

  it('derives unassignedDays when stops is empty', () => {
    const schedule = deriveTripSchedule(
      makeTrip({
        startDate: '2027-05-01',
        stops: [],
        unassignedDays: [
          {
            id: 'u1',
            title: 'Arrival',
            activities: [{id: 'a1', title: 'Land', category: 'transit', durationMinutes: 45}],
          },
          {id: 'u2', activities: []},
        ],
      }),
    );

    expect(schedule.stops).toEqual([]);
    expect(schedule.totalDays).toBe(2);
    expect(schedule.totalNights).toBe(1);
    expect(schedule.effectiveEndDate).toBe('2027-05-02');
    expect(schedule.lastOvernightStopIndex).toBe(-1);
    expect(schedule.allDays[0]).toMatchObject({
      dayId: 'u1',
      dayIndex: 0,
      dayNumber: 1,
      date: '2027-05-01',
      stop: null,
      stopIndex: -1,
      isTransferDay: false,
      plannedMinutes: 45,
    });
    expect(schedule.allDays[1].date).toBe('2027-05-02');
  });

  it('findNearestStop uses stay anchor when present and enforces maxKm', () => {
    const stopA = makeStop('a', 'City A', 2, {
      lat: 35.6762,
      lng: 139.6503,
      stay: {name: 'Hotel East', lat: 35.7, lng: 139.8},
    });
    const stopB = makeStop('b', 'City B', 2, {
      lat: 35.702,
      lng: 139.85,
    });

    // Point near Hotel East (stay of City A) is closer to A's stay anchor than B
    expect(findNearestStop({lat: 35.7005, lng: 139.805}, [stopA, stopB], 80)?.id).toBe('a');
    // Far away point returns null when outside maxKm
    expect(findNearestStop({lat: 48.8566, lng: 2.3522}, [stopA, stopB], 80)).toBeNull();
    expect(findNearestStop({lat: 35.7005, lng: 139.805}, [], 80)).toBeNull();
  });

  it('detects out-of-order timed activities and formats durations in EN and zh-CN', () => {
    const ordered: ItineraryActivity[] = [
      {id: '1', title: 'Morning', category: 'sight', time: '09:00'},
      {id: '2', title: 'Untimed', category: 'note'},
      {id: '3', title: 'Lunch', category: 'food', time: '12:30'},
      {id: '4', title: 'Same time', category: 'food', time: '12:30'},
    ];
    const unordered: ItineraryActivity[] = [
      {id: '1', title: 'Afternoon', category: 'sight', time: '14:00'},
      {id: '2', title: 'Untimed', category: 'note'},
      {id: '3', title: 'Morning', category: 'food', time: '09:30'},
    ];

    expect(hasOutOfOrderTimedActivities(ordered)).toBe(false);
    expect(hasOutOfOrderTimedActivities(unordered)).toBe(true);
    expect(hasOutOfOrderTimedActivities([{id: '1', title: 'Solo', category: 'sight', time: '10:00'}])).toBe(false);

    expect(formatDurationMinutes(45)).toBe('45m');
    expect(formatDurationMinutes(120)).toBe('2h');
    expect(formatDurationMinutes(150)).toBe('2h 30m');
    expect(formatDurationMinutes(45, true)).toBe('45分钟');
    expect(formatDurationMinutes(120, true)).toBe('2小时');
    expect(formatDurationMinutes(150, true)).toBe('2小时30分');
  });

  it('derives valid schedules and preserves intact references on bilingual v3 default trips across revive and clone', async () => {
    const {createDefaultTrips} = await import('./default-data.utils');
    const {reviveTrip} = await import('./trip-reviver.utils');
    const {cloneTripAsCopy} = await import('./trip-domain.utils');
    const {buildTripIcs, countTripCalendarEvents} = await import('./ics.utils');

    for (const locale of ['en', 'zh-CN'] as const) {
      const trips = createDefaultTrips(locale);
      expect(trips.map(t => t.id)).toEqual(['1', '2']);

      for (const trip of trips) {
        const revived = reviveTrip(JSON.parse(JSON.stringify(trip)))!;
        expect(revived).not.toBeNull();
        const schedule = deriveTripSchedule(revived);
        expect(schedule.stops.reduce((sum, s) => sum + s.nights, 0)).toBe(schedule.totalNights);

        const docIds = new Set(revived.documents.map(d => d.id));
        const expIds = new Set(revived.budget.expenses.map(e => e.id));
        const stopIds = new Set(revived.stops.map(s => s.id));
        for (const leg of revived.legs) {
          expect(stopIds.has(leg.fromStopId)).toBe(true);
          expect(stopIds.has(leg.toStopId)).toBe(true);
          if (leg.documentId) expect(docIds.has(leg.documentId)).toBe(true);
          if (leg.expenseId) expect(expIds.has(leg.expenseId)).toBe(true);
        }
        for (const stop of revived.stops) {
          for (const act of [...stop.days.flatMap(d => d.activities), ...stop.ideas]) {
            if (act.documentId) expect(docIds.has(act.documentId)).toBe(true);
            if (act.expenseId) expect(expIds.has(act.expenseId)).toBe(true);
          }
        }

        const cloned = cloneTripAsCopy(revived, ' (Copy)', '2026-12-27T00:00:00.000Z');
        const clonedDocIds = new Set(cloned.documents.map(d => d.id));
        const clonedExpIds = new Set(cloned.budget.expenses.map(e => e.id));
        const clonedStopIds = new Set(cloned.stops.map(s => s.id));
        for (const leg of cloned.legs) {
          expect(clonedStopIds.has(leg.fromStopId)).toBe(true);
          expect(clonedStopIds.has(leg.toStopId)).toBe(true);
          expect(stopIds.has(leg.fromStopId)).toBe(false);
          if (leg.documentId) {
            expect(clonedDocIds.has(leg.documentId)).toBe(true);
            expect(docIds.has(leg.documentId)).toBe(false);
          }
          if (leg.expenseId) {
            expect(clonedExpIds.has(leg.expenseId)).toBe(true);
            expect(expIds.has(leg.expenseId)).toBe(false);
          }
        }

        const ics = buildTripIcs(revived);
        expect(ics.match(/BEGIN:VEVENT/g)?.length ?? 0).toBe(countTripCalendarEvents(revived));
      }

      const japan = deriveTripSchedule(trips[1]);
      expect(japan.totalDays).toBe(15);
      expect(japan.totalNights).toBe(14);
      expect(japan.effectiveEndDate).toBe('2027-04-24');

      const euro = deriveTripSchedule(trips[0]);
      expect(euro.totalDays).toBe(14);
      expect(euro.totalNights).toBe(13);
      expect(euro.effectiveEndDate).toBe('2023-06-14');
    }
  });

  it('rejects non-v3 version or schemaVersion in parseTripImportPayload even when trips is empty', async () => {
    const {parseTripImportPayload} = await import('./trip-reviver.utils');

    expect(
      parseTripImportPayload(JSON.stringify({version: 2, trips: [], bucketLists: []})),
    ).toEqual({ok: false, reason: 'noValidTrips'});

    expect(
      parseTripImportPayload(JSON.stringify({schemaVersion: 2, trips: [], bucketLists: []})),
    ).toEqual({ok: false, reason: 'noValidTrips'});

    expect(
      parseTripImportPayload(JSON.stringify({version: '3', trips: [], bucketLists: []})),
    ).toEqual({ok: false, reason: 'noValidTrips'});

    expect(
      parseTripImportPayload(JSON.stringify({version: 3, trips: [], bucketLists: []})),
    ).toEqual({ok: true, trips: [], bucketLists: []});

    expect(
      parseTripImportPayload(JSON.stringify({schemaVersion: 3, trips: [], bucketLists: []})),
    ).toEqual({ok: true, trips: [], bucketLists: []});

    expect(
      parseTripImportPayload(JSON.stringify({trips: [], bucketLists: []})),
    ).toEqual({ok: true, trips: [], bucketLists: []});
  });
});
