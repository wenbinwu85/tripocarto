import {describe, expect, it} from 'vitest';
import {DEFAULT_CURRENCY, Trip} from '../models/trip.model';
import {
  buildActivityConnectorGeoJson,
  buildActivitySegmentKey,
  collectTripActivityPins,
  collectTripHotelPins,
} from './activity-map.utils';

const SAMPLE_TRIP: Trip = {
  id: 'trip-1',
  name: 'Columbus & Dayton',
  description: '',
  status: 'planned',
  startDate: '2026-12-27',
  color: '#d95d39',
  stops: [
    {
      id: 's-cmh',
      name: 'Columbus, OH',
      lat: 39.9612,
      lng: -82.9988,
      stay: {name: 'Hotel LeVeque', lat: 39.9625, lng: -83.0033}, // > 50m from stop center
      days: [
        {
          id: 'd1',
          activities: [
            {
              id: 'a1',
              time: '16:00',
              title: 'North Market',
              category: 'food',
              place: {name: 'North Market', lat: 39.97189, lng: -83.00433},
            },
            {
              id: 'a2',
              time: '17:30',
              title: 'Untagged Break',
              category: 'note',
            },
            {
              id: 'a3',
              time: '19:00',
              title: 'Book Loft',
              category: 'sight',
              place: {name: 'The Book Loft', lat: 39.94895, lng: -82.99068},
            },
          ],
        },
      ],
      ideas: [
        {
          id: 'i1',
          title: 'COSI',
          category: 'activity',
          place: {name: 'COSI', lat: 39.9598, lng: -83.0074},
        },
        {
          id: 'i2',
          title: 'Unpinned idea',
          category: 'note',
        },
      ],
    },
    {
      id: 's-day',
      name: 'Dayton, OH',
      lat: 39.781,
      lng: -84.1103,
      stay: {name: 'Same-spot inn', lat: 39.781, lng: -84.1103}, // < 50m -> skipped by collectTripHotelPins
      days: [
        {
          id: 'd2',
          activities: [
            {
              id: 'a-origin',
              time: '08:30',
              title: 'Morning Coffee in Columbus',
              category: 'food',
              place: {name: 'Fox in the Snow', lat: 39.9781, lng: -82.9999}, // closer to Columbus!
            },
            {
              id: 'a4',
              time: '11:30',
              title: 'USAF Museum',
              category: 'sight',
              place: {name: 'USAF Museum', lat: 39.78022, lng: -84.10807},
            },
            {
              id: 'a5',
              time: '14:00',
              title: 'Same-spot duplicate test',
              category: 'activity',
              place: {name: 'Dayton center', lat: 39.781, lng: -84.1103}, // coincides with s-day (< 50m)
            },
          ],
        },
      ],
      ideas: [],
    },
  ],
  legs: [],
  notes: '',
  links: [],
  photos: [],
  packingList: [],
  budget: {total: 0, expenses: [], currency: DEFAULT_CURRENCY, travelers: 1},
  documents: [],
};

describe('activity-map.utils', () => {
  it('collects hotel pins only where stay is more than 50m from stop center', () => {
    const hotels = collectTripHotelPins(SAMPLE_TRIP);
    expect(hotels.length).toBe(1);
    expect(hotels[0].stop.id).toBe('s-cmh');
    expect(hotels[0].stay.name).toBe('Hotel LeVeque');
  });

  it('collects geocoded day and idea pins with Transfer Day origin-city spokeAnchor matching', () => {
    const pins = collectTripActivityPins(SAMPLE_TRIP);
    expect(pins.map(p => ({
      id: p.activityId,
      kind: p.containerKind,
      containerId: p.containerId,
      dayNumber: p.dayNumber,
      order: p.orderInDay,
      category: p.category,
    }))).toEqual([
      {id: 'a1', kind: 'day', containerId: 'd1', dayNumber: 1, order: 1, category: 'food'},
      {id: 'a3', kind: 'day', containerId: 'd1', dayNumber: 1, order: 2, category: 'sight'},
      {id: 'a-origin', kind: 'day', containerId: 'd2', dayNumber: 2, order: 1, category: 'food'},
      {id: 'a4', kind: 'day', containerId: 'd2', dayNumber: 2, order: 2, category: 'sight'},
      {id: 'a5', kind: 'day', containerId: 'd2', dayNumber: 2, order: 3, category: 'activity'},
      {id: 'i1', kind: 'ideas', containerId: 's-cmh', dayNumber: null, order: null, category: 'activity'},
    ]);

    // Columbus pin uses hotel anchorCoord
    expect(pins[0].anchorCoord?.name).toBe('Hotel LeVeque');
    // Transfer Day morning activity closer to Columbus attaches spokeAnchor to Columbus hotel!
    const originPin = pins.find(p => p.activityId === 'a-origin')!;
    expect(originPin.anchorCoord?.name).toBe('Same-spot inn');
    expect(originPin.spokeAnchor?.name).toBe('Hotel LeVeque');
    // Dayton museum attaches spokeAnchor to Dayton
    const daytonPin = pins.find(p => p.activityId === 'a4')!;
    expect(daytonPin.spokeAnchor?.name).toBe('Same-spot inn');
  });

  it('builds overview spokes, skips ideas when a day is active, and substitutes routed segmentGeometries', () => {
    // Overview: spokes for a1, a3, a-origin (to Columbus), a4 (to Dayton), i1 (idea); skips coincident a5
    const overview = buildActivityConnectorGeoJson(SAMPLE_TRIP, null);
    expect(overview.features.length).toBe(5);
    expect(overview.features.every(f => f.properties.kind === 'spoke' && !f.properties.dimmed)).toBe(true);
    expect(overview.features[0].geometry.coordinates).toEqual([
      [-83.0033, 39.9625], // Hotel LeVeque anchorCoord
      [-83.00433, 39.97189],
    ]);
    // Transfer Day origin activity spoke points back to Columbus hotel
    expect(overview.features[2].geometry.coordinates).toEqual([
      [-83.0033, 39.9625],
      [-82.9999, 39.9781],
    ]);

    // Active day 1 with routed segment geometry for Hotel -> North Market
    const segKey = buildActivitySegmentKey(
      {lat: 39.9625, lng: -83.0033},
      {lat: 39.97189, lng: -83.00433},
    );
    const routedCoords: [number, number][] = [
      [-83.0033, 39.9625],
      [-83.0039, 39.967],
      [-83.00433, 39.97189],
    ];
    const geometries = new Map<string, [number, number][]>([[segKey, routedCoords]]);

    const day1 = buildActivityConnectorGeoJson(SAMPLE_TRIP, 'd1', geometries);
    const spokes = day1.features.filter(f => f.properties.kind === 'spoke');
    const chains = day1.features.filter(f => f.properties.kind === 'day-chain');
    // Unscheduled idea i1 is excluded when a day is active -> only a-origin and a4 dimmed spokes remain
    expect(spokes.length).toBe(2);
    expect(spokes.every(f => f.properties.dimmed)).toBe(true);
    expect(chains.length).toBe(1);
    expect(chains[0].geometry.coordinates).toEqual([
      [-83.0033, 39.9625],
      [-83.0039, 39.967],
      [-83.00433, 39.97189],
      [-82.99068, 39.94895], // fallback straight coord for a1 -> a3
    ]);
  });
});
