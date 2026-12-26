import {describe, expect, it} from 'vitest';
import {Trip} from '../models/trip.model';
import {
  buildIcsFilename,
  buildTripIcs,
  countTripCalendarEvents,
  escapeIcsText,
  foldIcsLine,
} from './ics.utils';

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
    // Unfolding reproduces the exact original string with zero corrupted chars
    expect(foldedZh.replace(/\r\n /g, '')).toBe(longZh);
  });

  it('builds safe filenames preserving ASCII and CJK characters', () => {
    expect(buildIcsFilename('Japan Adventure')).toBe('Japan-Adventure.ics');
    expect(buildIcsFilename('日本漫游计划 2027!')).toBe('日本漫游计划-2027.ics');
    expect(buildIcsFilename('!!! --- !!!')).toBe('tripocarto-trip.ics');
  });

  it('generates RFC 5545 VCALENDAR with span, timed/midnight rollover, all-day, and GEO stop events', () => {
    const trip: Trip = {
      id: '2',
      name: 'Japan Adventure',
      description: 'Tokyo; Kyoto, spring',
      status: 'planned',
      startDate: '2027-04-10',
      endDate: '2027-04-12',
      color: '#d95d39',
      locations: [
        {
          id: 'l1',
          name: 'Tokyo, Japan',
          lat: 35.6762,
          lng: 139.6503,
          order: 0,
          arrivalDate: '2027-04-10',
          departureDate: '2027-04-11',
        },
        {
          id: 'l2',
          name: 'Kyoto, Japan',
          lat: 35.0116,
          lng: 135.7681,
          order: 1,
        },
      ],
      notes: '',
      links: [],
      photos: [],
      itinerary: [
        {
          id: 'd1',
          date: '2027-04-10',
          activities: [
            {
              id: 'a1',
              time: '09:30',
              title: 'Senso-ji Temple',
              locationId: 'l1',
            },
            {
              id: 'a2',
              time: '23:30',
              title: 'Late Ramen',
            },
            {
              id: 'a3',
              title: 'Flexible Walk',
            },
          ],
        },
      ],
    };

    // 1 span + 3 activities + 1 dated stop = 5 events
    expect(countTripCalendarEvents(trip)).toBe(5);

    const ics = buildTripIcs(trip, {
      generatedAt: new Date(Date.UTC(2026, 11, 25, 12, 0, 0)),
    });
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('DTSTAMP:20261225T120000Z\r\n');
    // Trip span exclusive DTEND (+1 day -> 20270413)
    expect(ics).toContain('DTSTART;VALUE=DATE:20270410\r\nDTEND;VALUE=DATE:20270413\r\n');
    // Timed activity (+1 hour)
    expect(ics).toContain('DTSTART:20270410T093000\r\nDTEND:20270410T103000\r\n');
    expect(ics).toContain('LOCATION:Tokyo\\, Japan\r\n');
    // Midnight rollover (23:30 -> next day 00:30)
    expect(ics).toContain('DTSTART:20270410T233000\r\nDTEND:20270411T003000\r\n');
    // Untimed activity all-day
    expect(ics).toContain('DTSTART;VALUE=DATE:20270410\r\nDTEND;VALUE=DATE:20270411\r\n');
    // Dated stop with GEO
    expect(ics).toContain('GEO:35.6762;139.6503\r\n');

    // Undated trip with no itinerary yields 0 events
    const emptyTrip: Trip = {
      ...trip,
      startDate: undefined,
      endDate: undefined,
      itinerary: [],
      locations: [],
    };
    expect(countTripCalendarEvents(emptyTrip)).toBe(0);
  });

  it('prefers activity placeName and emits GEO for geocoded itinerary activities', () => {
    const trip: Trip = {
      id: 't-geo',
      name: 'Columbus Trip',
      description: '',
      status: 'planned',
      color: '#d95d39',
      locations: [{id: 'l1', name: 'Columbus, OH', lat: 39.9612, lng: -82.9988, order: 0}],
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
              locationId: 'l1',
              placeName: 'North Market Downtown, Columbus, OH',
              lat: 39.97189,
              lng: -83.00433,
            },
          ],
        },
      ],
    };

    const ics = buildTripIcs(trip);
    expect(ics).toContain('LOCATION:North Market Downtown\\, Columbus\\, OH\r\n');
    expect(ics).toContain('GEO:39.97189;-83.00433\r\n');
  });
});
