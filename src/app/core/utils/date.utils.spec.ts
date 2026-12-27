import {describe, expect, it} from 'vitest';
import {
  calculateNights,
  calculateTripDurationDays,
  formatTripDateRange,
  generateDateRangeStrings,
  getDaysUntil,
  isDateInTripRange,
  parseLocalDate,
  resolveSeasonalArchiveRange,
  shiftDateString,
  shouldDefaultToSeasonalWeather,
} from './date.utils';

describe('date.utils', () => {
  it('parses YYYY-MM-DD strings at local midnight without UTC shift', () => {
    const parsed = parseLocalDate('2027-04-10');
    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2027);
    expect(parsed?.getMonth()).toBe(3); // April (0-indexed)
    expect(parsed?.getDate()).toBe(10);
    expect(parsed?.getHours()).toBe(0);
  });

  it('returns null for missing or invalid dates', () => {
    expect(parseLocalDate(undefined)).toBeNull();
    expect(parseLocalDate('')).toBeNull();
    expect(parseLocalDate('2027-02-31')).toBeNull();
    expect(parseLocalDate('not-a-date')).toBeNull();
  });

  it('calculates inclusive trip duration days and rejects reversed ranges', () => {
    expect(calculateTripDurationDays('2027-04-10', '2027-04-10')).toBe(1);
    expect(calculateTripDurationDays('2027-04-10', '2027-04-24')).toBe(15);
    expect(calculateTripDurationDays('2027-04-24', '2027-04-10')).toBeNull();
    expect(calculateTripDurationDays('2027-04-10', undefined)).toBeNull();
  });

  it('matches calendar days within range and single-day trips', () => {
    expect(
      isDateInTripRange(new Date(2027, 3, 9), '2027-04-10', '2027-04-24'),
    ).toBe(false);
    expect(
      isDateInTripRange(new Date(2027, 3, 10), '2027-04-10', '2027-04-24'),
    ).toBe(true);
    expect(
      isDateInTripRange(new Date(2027, 3, 24), '2027-04-10', '2027-04-24'),
    ).toBe(true);
    expect(
      isDateInTripRange(new Date(2027, 3, 25), '2027-04-10', '2027-04-24'),
    ).toBe(false);
    // Single-day trip with only startDate
    expect(isDateInTripRange(new Date(2027, 3, 10), '2027-04-10')).toBe(true);
    expect(isDateInTripRange(new Date(2027, 3, 11), '2027-04-10')).toBe(false);
  });

  it('formats date ranges without dangling dashes', () => {
    expect(formatTripDateRange('2023-06-01', '2023-06-30')).toBe(
      'Jun 1, 2023 – Jun 30, 2023',
    );
    expect(formatTripDateRange('2023-06-01')).toBe('Starts Jun 1, 2023');
    expect(formatTripDateRange(undefined, '2023-06-30')).toBe(
      'Ends Jun 30, 2023',
    );
    expect(formatTripDateRange()).toBe('');
  });

  it('computes calendar days until a target date', () => {
    const now = new Date(2027, 3, 1, 15, 30);
    expect(getDaysUntil('2027-04-10', now)).toBe(9);
    expect(getDaysUntil('2027-04-01', now)).toBe(0);
    expect(getDaysUntil('2027-03-30', now)).toBe(-2);
    expect(getDaysUntil(undefined, now)).toBeNull();
  });

  it('generates inclusive YYYY-MM-DD ranges and respects bounds', () => {
    expect(generateDateRangeStrings('2027-04-10', '2027-04-12')).toEqual([
      '2027-04-10',
      '2027-04-11',
      '2027-04-12',
    ]);
    expect(generateDateRangeStrings('2027-04-10', '2027-04-10')).toEqual([
      '2027-04-10',
    ]);
    // Reversed range
    expect(generateDateRangeStrings('2027-04-12', '2027-04-10')).toEqual([]);
    // Missing or invalid dates
    expect(generateDateRangeStrings(undefined, '2027-04-10')).toEqual([]);
    expect(generateDateRangeStrings('2027-04-10', 'bad-date')).toEqual([]);
    // Exceeds default maxDays (31)
    expect(generateDateRangeStrings('2027-04-01', '2027-05-05')).toEqual([]);
    // Respects custom maxDays
    expect(generateDateRangeStrings('2027-04-01', '2027-04-05', 4)).toEqual([]);
    expect(generateDateRangeStrings('2027-04-01', '2027-04-05', 5).length).toBe(
      5,
    );
  });

  it('shifts YYYY-MM-DD strings across month/year boundaries and ignores invalid/zero inputs', () => {
    expect(shiftDateString('2027-01-30', 5)).toBe('2027-02-04');
    expect(shiftDateString('2027-01-02', -5)).toBe('2026-12-28');
    expect(shiftDateString('2027-04-10', 0)).toBe('2027-04-10');
    expect(shiftDateString(undefined, 5)).toBeUndefined();
    expect(shiftDateString('not-a-date', 5)).toBe('not-a-date');
  });

  it('calculates nights between arrival and departure dates', () => {
    expect(calculateNights('2027-06-01', '2027-06-04')).toBe(3);
    expect(calculateNights('2027-06-01', '2027-06-01')).toBe(0);
    expect(calculateNights('2027-06-04', '2027-06-01')).toBeNull();
    expect(calculateNights('2027-06-01', undefined)).toBeNull();
  });

  it('resolves seasonal archive ranges for future, past, long, and leap-day trips', () => {
    const ref = new Date(2026, 11, 25); // 2026-12-25

    // Future trip shifts backward to previous year with matching calendar window
    expect(resolveSeasonalArchiveRange('2027-04-10', '2027-04-24', ref)).toEqual({
      startDate: '2026-04-10',
      endDate: '2026-04-24',
      isHistoricalTrip: false,
    });

    // Historical trip (> 7d ago) keeps its exact dates
    expect(resolveSeasonalArchiveRange('2023-06-01', '2023-06-15', ref)).toEqual({
      startDate: '2023-06-01',
      endDate: '2023-06-15',
      isHistoricalTrip: true,
    });

    // Window capped at 30 inclusive days (start + 29d)
    const capped = resolveSeasonalArchiveRange('2023-06-01', '2023-07-31', ref);
    expect(capped).toEqual({
      startDate: '2023-06-01',
      endDate: '2023-06-30',
      isHistoricalTrip: true,
    });

    // Leap day clamps safely to Feb 28 in non-leap year
    expect(resolveSeasonalArchiveRange('2028-02-29', '2028-02-29', ref)).toEqual({
      startDate: '2026-02-28',
      endDate: '2026-02-28',
      isHistoricalTrip: false,
    });

    expect(resolveSeasonalArchiveRange(undefined, '2027-04-24', ref)).toBeNull();
  });

  it('determines when to default to seasonal weather', () => {
    const ref = new Date(2026, 11, 25);
    expect(shouldDefaultToSeasonalWeather('2027-04-10', '2027-04-24', ref)).toBe(
      true,
    );
    expect(shouldDefaultToSeasonalWeather('2026-12-30', '2027-01-03', ref)).toBe(
      false,
    );
    expect(shouldDefaultToSeasonalWeather('2023-06-01', '2023-06-15', ref)).toBe(
      true,
    );
    expect(shouldDefaultToSeasonalWeather(undefined, undefined, ref)).toBe(false);
  });
});
