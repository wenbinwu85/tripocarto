import {
  differenceInCalendarDays,
  endOfDay,
  format,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';

/**
 * Parses a YYYY-MM-DD date string at local midnight (avoiding UTC off-by-one shifts)
 * or falls back to ISO timestamp parsing for full datetime strings.
 */
export function parseLocalDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const localDate = new Date(year, month - 1, day);
    if (
      isValid(localDate) &&
      localDate.getFullYear() === year &&
      localDate.getMonth() === month - 1 &&
      localDate.getDate() === day
    ) {
      return localDate;
    }
    return null;
  }

  const parsed = parseISO(trimmed);
  return isValid(parsed) ? parsed : null;
}

/**
 * Calculates inclusive calendar-day duration for a trip.
 * Returns null if either date is missing, invalid, or endDate is before startDate.
 */
export function calculateTripDurationDays(
  startDate?: string,
  endDate?: string,
): number | null {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  if (!start || !end) return null;
  const diff = differenceInCalendarDays(end, start);
  if (diff < 0) return null;
  return diff + 1;
}

/**
 * Checks whether a calendar day falls within a trip's date range (timezone-safe).
 * Single-day trips (startDate only) match that single day.
 */
export function isDateInTripRange(
  day: Date,
  startDate?: string,
  endDate?: string,
): boolean {
  const start = parseLocalDate(startDate);
  if (!start) return false;

  const normalizedDay = startOfDay(day);
  const rangeStart = startOfDay(start);

  if (!endDate) {
    return normalizedDay.getTime() === rangeStart.getTime();
  }

  const end = parseLocalDate(endDate);
  if (!end) {
    return normalizedDay.getTime() === rangeStart.getTime();
  }

  if (end.getTime() < start.getTime()) {
    return false;
  }

  return normalizedDay >= rangeStart && normalizedDay <= endOfDay(end);
}

/**
 * Formats a trip's date range cleanly with no dangling dashes.
 */
export function formatTripDateRange(
  startDate?: string,
  endDate?: string,
): string {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);

  if (start && end) {
    return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
  }
  if (start) {
    return `Starts ${format(start, 'MMM d, yyyy')}`;
  }
  if (end) {
    return `Ends ${format(end, 'MMM d, yyyy')}`;
  }
  return '';
}

/**
 * Computes calendar days until the provided date string relative to `now` (defaults to today).
 */
export function getDaysUntil(
  dateStr?: string,
  now: Date = new Date(),
): number | null {
  const target = parseLocalDate(dateStr);
  if (!target) return null;
  return differenceInCalendarDays(target, startOfDay(now));
}

/**
 * Generates inclusive YYYY-MM-DD strings between startDate and endDate.
 * Returns [] if either date is missing/invalid, endDate < startDate, or span exceeds maxDays.
 */
export function generateDateRangeStrings(
  startDate?: string,
  endDate?: string,
  maxDays = 31,
): string[] {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  if (!start || !end) return [];

  const diff = differenceInCalendarDays(end, start);
  if (diff < 0 || diff + 1 > maxDays) return [];

  const days: string[] = [];
  for (let i = 0; i <= diff; i++) {
    const d = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i,
    );
    const yyyy = String(d.getFullYear()).padStart(4, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    days.push(`${yyyy}-${mm}-${dd}`);
  }
  return days;
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays using local calendar math.
 * Returns the original value if missing, invalid, or deltaDays is 0.
 */
export function shiftDateString(
  dateStr: string | undefined,
  deltaDays: number,
): string | undefined {
  if (!dateStr || !Number.isFinite(deltaDays) || deltaDays === 0) {
    return dateStr;
  }
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;

  const shifted = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + Math.trunc(deltaDays),
  );
  const yyyy = String(shifted.getFullYear()).padStart(4, '0');
  const mm = String(shifted.getMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Calculates number of nights between arrivalDate and departureDate.
 * Returns null if either date is missing/invalid or departureDate < arrivalDate.
 */
export function calculateNights(
  arrivalDate?: string,
  departureDate?: string,
): number | null {
  const arrival = parseLocalDate(arrivalDate);
  const departure = parseLocalDate(departureDate);
  if (!arrival || !departure) return null;
  const diff = differenceInCalendarDays(departure, arrival);
  return diff >= 0 ? diff : null;
}

export interface SeasonalArchiveRange {
  startDate: string;
  endDate: string;
  isHistoricalTrip: boolean;
}

function formatYmd(date: Date): string {
  const yyyy = String(date.getFullYear()).padStart(4, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function shiftYearClamped(date: Date, yearOffset: number): Date {
  const targetYear = date.getFullYear() - yearOffset;
  const month = date.getMonth();
  const maxDay = new Date(targetYear, month + 1, 0).getDate();
  return new Date(targetYear, month, Math.min(date.getDate(), maxDay));
}

/**
 * Resolves a valid Open-Meteo ERA5 archive date range for a trip.
 * Past trips (>= 7 days ago and >= 1950) use their actual historical dates;
 * future or recent trips shift backward year-by-year until the end date precedes the archive lag cutoff.
 */
export function resolveSeasonalArchiveRange(
  startDate?: string,
  endDate?: string,
  referenceDate: Date = new Date(),
): SeasonalArchiveRange | null {
  const start = parseLocalDate(startDate);
  if (!start) return null;

  const parsedEnd = parseLocalDate(endDate);
  const rawEnd =
    parsedEnd && parsedEnd.getTime() >= start.getTime()
      ? parsedEnd
      : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);

  const maxEnd = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 29,
  );
  const effectiveEnd =
    rawEnd.getTime() > maxEnd.getTime() ? maxEnd : rawEnd;

  const refStart = startOfDay(referenceDate);
  const archiveCutoff = new Date(
    refStart.getFullYear(),
    refStart.getMonth(),
    refStart.getDate() - 7,
  );

  if (
    effectiveEnd.getTime() <= archiveCutoff.getTime() &&
    start.getFullYear() >= 1950
  ) {
    return {
      startDate: formatYmd(start),
      endDate: formatYmd(effectiveEnd),
      isHistoricalTrip: true,
    };
  }

  for (let offset = 0; offset <= 10; offset++) {
    const shiftedStart = shiftYearClamped(start, offset);
    let shiftedEnd = shiftYearClamped(effectiveEnd, offset);
    if (shiftedEnd.getTime() < shiftedStart.getTime()) {
      shiftedEnd = shiftedStart;
    }
    if (shiftedEnd.getTime() <= archiveCutoff.getTime()) {
      return {
        startDate: formatYmd(shiftedStart),
        endDate: formatYmd(shiftedEnd),
        isHistoricalTrip: false,
      };
    }
  }

  return null;
}

/**
 * Returns true when a trip's dates are either far enough in the future (> 14 days)
 * or already past (< -1 day) that seasonal historical weather is more helpful than a 7-day forecast.
 */
export function shouldDefaultToSeasonalWeather(
  startDate?: string,
  endDate?: string,
  referenceDate: Date = new Date(),
): boolean {
  if (!parseLocalDate(startDate)) return false;
  const daysUntilStart = getDaysUntil(startDate, referenceDate);
  const daysUntilEnd = getDaysUntil(endDate || startDate, referenceDate);
  return (
    (daysUntilStart !== null && daysUntilStart > 14) ||
    (daysUntilEnd !== null && daysUntilEnd < -1)
  );
}
