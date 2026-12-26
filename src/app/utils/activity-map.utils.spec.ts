import {describe, expect, it} from 'vitest';
import {Trip} from '../models/trip.model';
import {
  buildActivityConnectorGeoJson,
  collectTripActivityPins,
} from './activity-map.utils';

const SAMPLE_TRIP: Trip = {
  id: 'trip-1',
  name: 'Columbus Weekend',
  description: '',
  status: 'planned',
  color: '#d95d39',
  locations: [
    {id: 'loc-cmh', name: 'Columbus, OH', lat: 39.9612, lng: -82.9988, order: 0},
    {id: 'loc-day', name: 'Dayton, OH', lat: 39.781, lng: -84.1103, order: 1},
  ],
  notes: '',
  links: [],
  photos: [],
  itinerary: [
    {
      id: 'd1',
      date: '2026-12-27',
      activities: [
        {
          id: 'a1',
          time: '16:00',
          title: 'North Market',
          locationId: 'loc-cmh',
          placeName: 'North Market, Columbus, OH',
          lat: 39.97189,
          lng: -83.00433,
        },
        {
          id: 'a2',
          time: '17:30',
          title: 'Untagged Break',
          locationId: 'loc-cmh',
        },
        {
          id: 'a3',
          time: '19:00',
          title: 'Book Loft',
          locationId: 'loc-cmh',
          placeName: 'The Book Loft of German Village',
          lat: 39.94895,
          lng: -82.99068,
        },
      ],
    },
    {
      id: 'd2',
      date: '2026-12-28',
      activities: [
        {
          id: 'a4',
          time: '09:30',
          title: 'USAF Museum',
          locationId: 'loc-day',
          placeName: 'National Museum of the U.S. Air Force',
          lat: 39.78022,
          lng: -84.10807,
        },
        {
          id: 'a5',
          time: '10:00',
          title: 'Same-spot duplicate test',
          locationId: 'loc-day',
          lat: 39.781,
          lng: -84.1103, // coincides with loc-day (< 50m)
        },
      ],
    },
  ],
};

describe('activity-map.utils', () => {
  it('collects only geocoded activities with 1-based day and intra-day sequence numbers', () => {
    const pins = collectTripActivityPins(SAMPLE_TRIP);
    expect(pins.length).toBe(4);
    expect(pins.map(p => ({id: p.activity.id, day: p.dayIndex, order: p.orderInDay}))).toEqual([
      {id: 'a1', day: 1, order: 1},
      {id: 'a3', day: 1, order: 2},
      {id: 'a4', day: 2, order: 1},
      {id: 'a5', day: 2, order: 2},
    ]);
    expect(pins[0].parentStop?.name).toBe('Columbus, OH');
  });

  it('builds hub-and-spoke connectors in overview and chronological day-chain when a day is active', () => {
    // Overview: hub-and-spoke lines, skipping the coincident <50m activity a5
    const overview = buildActivityConnectorGeoJson(SAMPLE_TRIP, null);
    expect(overview.features.length).toBe(3);
    expect(overview.features.every(f => f.properties.kind === 'spoke' && !f.properties.dimmed)).toBe(true);
    expect(overview.features[0].geometry.coordinates).toEqual([
      [-82.9988, 39.9612],
      [-83.00433, 39.97189],
    ]);

    // Active day 1: dims day 2 spoke + emits chronological day-chain starting at Columbus stop
    const day1 = buildActivityConnectorGeoJson(SAMPLE_TRIP, 'd1');
    const spokes = day1.features.filter(f => f.properties.kind === 'spoke');
    const chains = day1.features.filter(f => f.properties.kind === 'day-chain');
    expect(spokes.length).toBe(1);
    expect(spokes[0].properties.dimmed).toBe(true);
    expect(chains.length).toBe(1);
    expect(chains[0].geometry.coordinates).toEqual([
      [-82.9988, 39.9612],
      [-83.00433, 39.97189],
      [-82.99068, 39.94895],
    ]);
  });
});
