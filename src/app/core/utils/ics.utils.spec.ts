import {describe, expect, it} from 'vitest';
import {DEFAULT_CURRENCY, Trip} from '../models/trip.model';
import {
  buildIcsFilename,
  buildTripIcs,
  countTripCalendarEvents,
  escapeIcsText,
  foldIcsLine,
} from './ics.utils';

function makeBaseTrip(overrides: Partial<Trip>): Trip {
  return {
    id: '2',
    name: 'Japan Adventure',
    description: '',
    status: 'planned',
    color: '#d95d39',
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

describe('ics.utils', () => {
  it('escapes RFC 5545 special characters and newlines', () => {
    expect(escapeIcsText('A; B, C\\D\r\nLine 2\nLine 3')).toBe(
      'A\\; B\\, C\\\\D\\nLine 2\\nLine 3',
    );
  });

  it('folds lines longer than 75 UTF-8 octets without splitting multi-byte Chinese characters', () => {
    expect(foldIcsLine('SUMMARY:Short Title')).toBe('SUMMARY:Short Title');

    const encoder = new TextEncoder();
    const longAscii = `DESCRIPTION:${'A'.repeat(180)}`;
    const foldedAscii = foldIcsLine(longAscii);
    expect(foldedAscii).toContain('\r\n ');
    for (const part of foldedAscii.split('\r\n')) {
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    }

    const longZh = `SUMMARY:${'日本京都关西红叶漫游计划'.repeat(8)}`;
    const foldedZh = foldIcsLine(longZh);
    expect(foldedZh).toContain('\r\n ');
    for (const part of foldedZh.split('\r\n')) {
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(foldedZh.replace(/\r\n /g, '')).toBe(longZh);
  });

  it('builds safe filenames preserving ASCII and CJK characters', () => {
    expect(buildIcsFilename('Japan Adventure')).toBe('Japan-Adventure.ics');
    expect(buildIcsFilename('日本漫游计划 2027!')).toBe('日本漫游计划-2027.ics');
    expect(buildIcsFilename('!!! --- !!!')).toBe('tripocarto-trip.ics');
  });

  it('returns 0 events and emits no VEVENTs when trip has no valid startDate', () => {
    const undated = makeBaseTrip({
      startDate: undefined,
      stops: [
        {
          id: 's1',
          name: 'Tokyo, Japan',
          lat: 35.6762,
          lng: 139.6503,
          days: [{id: 'd1', activities: [{id: 'a1', title: 'Walk', category: 'sight', time: '09:00'}]}],
          ideas: [],
        },
      ],
    });
    expect(countTripCalendarEvents(undated)).toBe(0);
    const ics = buildTripIcs(undated);
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  it('generates v3 span, stop stays with anchorCoord GEO, exact duration end times, and rolled-up 0-day pass-through RouteLeg VEVENTs', () => {
    const trip = makeBaseTrip({
      description: 'Tokyo; Hakone, Kyoto',
      startDate: '2027-04-10',
      stops: [
        {
          id: 's-tokyo',
          name: 'Tokyo, Japan',
          lat: 35.6762,
          lng: 139.6503,
          stay: {name: 'Shinjuku Granbell', lat: 35.6967, lng: 139.7044},
          days: [
            {
              id: 'd1',
              activities: [
                {
                  id: 'a1',
                  title: 'Senso-ji Temple',
                  category: 'sight',
                  time: '09:30',
                  durationMinutes: 90,
                  place: {name: 'Senso-ji, Tokyo', lat: 35.7148, lng: 139.7967},
                },
                {
                  id: 'a2',
                  title: 'Late Ramen',
                  category: 'food',
                  time: '23:30',
                  // defaults to 60 min -> midnight rollover 00:30
                },
                {
                  id: 'a3',
                  title: 'Flexible Walk',
                  category: 'activity',
                },
              ],
            },
          ],
          ideas: [],
        },
        {
          id: 's-hakone',
          name: 'Hakone, Japan',
          lat: 35.2324,
          lng: 139.1069,
          days: [], // 0-day pass-through
          ideas: [],
        },
        {
          id: 's-kyoto',
          name: 'Kyoto, Japan',
          lat: 35.0116,
          lng: 135.7681,
          days: [
            {id: 'd2', activities: []},
          ],
          ideas: [],
        },
      ],
      legs: [
        {
          id: 'leg-1',
          fromStopId: 's-tokyo',
          toStopId: 's-hakone',
          mode: 'train',
          departureTime: '09:00',
          durationMinutes: 85,
          carrier: 'Odakyu Romancecar',
        },
        {
          id: 'leg-2',
          fromStopId: 's-hakone',
          toStopId: 's-kyoto',
          mode: 'train',
          carrier: 'Shinkansen Hikari',
          // no departureTime -> all-day on Kyoto transfer day
        },
      ],
    });

    // 1 span + 2 overnight stop stays (Tokyo, Kyoto) + 2 rolled-up transferLegs + 3 activities = 8
    expect(countTripCalendarEvents(trip)).toBe(8);

    const ics = buildTripIcs(trip, {
      generatedAt: new Date(Date.UTC(2026, 11, 25, 12, 0, 0)),
    });
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(8);
    expect(ics).toContain('DTSTAMP:20261225T120000Z\r\n');
    // Trip span: Apr 10..Apr 11 inclusive -> exclusive DTEND Apr 12
    expect(ics).toContain('DTSTART;VALUE=DATE:20270410\r\nDTEND;VALUE=DATE:20270412\r\n');
    // Exact activity duration (90 min: 09:30 -> 11:00)
    expect(ics).toContain('DTSTART:20270410T093000\r\nDTEND:20270410T110000\r\n');
    expect(ics).toContain('LOCATION:Senso-ji\\, Tokyo\r\n');
    expect(ics).toContain('GEO:35.7148;139.7967\r\n');
    // Default 60 min + midnight rollover (23:30 -> 00:30 next day)
    expect(ics).toContain('DTSTART:20270410T233000\r\nDTEND:20270411T003000\r\n');
    // Untimed activity all-day
    expect(ics).toContain('UID:trip-2-act-a3@tripocarto.app\r\n');
    // Stop stay uses anchorCoord (hotel stay) GEO
    expect(ics).toContain('GEO:35.6967;139.7044\r\n');
    // Both rolled-up pass-through RouteLegs appear on Kyoto's transfer day (2027-04-11)
    expect(ics).toContain('UID:trip-2-leg-leg-1@tripocarto.app\r\n');
    expect(ics).toContain('DTSTART:20270411T090000\r\nDTEND:20270411T102500\r\n');
    expect(ics).toContain('UID:trip-2-leg-leg-2@tripocarto.app\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270411\r\nDTEND;VALUE=DATE:20270412\r\n');
  });
});
