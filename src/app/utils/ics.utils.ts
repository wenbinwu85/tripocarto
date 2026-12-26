import {Location, Trip} from '../models/trip.model';
import {parseLocalDate, shiftDateString} from './date.utils';

const TIME_HH_MM_RE = /^(\d{1,2}):(\d{2})$/;
const utf8Encoder = new TextEncoder();

function formatDateCompact(date: Date): string {
  const yyyy = String(date.getFullYear()).padStart(4, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function formatDateTimeFloating(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${formatDateCompact(date)}T${hh}${min}00`;
}

function formatUtcStamp(date: Date): string {
  const yyyy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const sec = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${min}${sec}Z`;
}

function nextDayCompact(dateStr: string): string | null {
  const shifted = shiftDateString(dateStr, 1);
  const parsed = parseLocalDate(shifted);
  return parsed ? formatDateCompact(parsed) : null;
}

/**
 * Escapes text values per RFC 5545 §3.3.11.
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Folds an iCalendar line at 75 UTF-8 octets using CRLF + single space,
 * never splitting multi-byte UTF-8 characters (safe for Chinese & emoji).
 */
export function foldIcsLine(line: string): string {
  if (utf8Encoder.encode(line).length <= 75) {
    return line;
  }

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // Account for leading single space on continuation lines
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join('\r\n ');
}

/**
 * Produces a safe .ics filename preserving ASCII and Unicode letters/numbers (including CJK).
 */
export function buildIcsFilename(tripName: string): string {
  const slug = tripName
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${slug}.ics` : 'tripocarto-trip.ics';
}

function parseValidTime(time?: string): {hours: number; minutes: number} | null {
  if (!time) return null;
  const match = TIME_HH_MM_RE.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return {hours, minutes};
}

function formatStopChain(locations: Location[]): string {
  return [...locations]
    .sort((a, b) => a.order - b.order)
    .map(loc => loc.name)
    .join(' → ');
}

/**
 * Counts how many VEVENT blocks buildTripIcs will generate for a trip.
 */
export function countTripCalendarEvents(trip: Trip): number {
  let count = 0;
  if (parseLocalDate(trip.startDate)) {
    count += 1;
  }
  for (const day of trip.itinerary ?? []) {
    if (!parseLocalDate(day.date)) continue;
    count += day.activities.length;
  }
  for (const loc of trip.locations) {
    if (parseLocalDate(loc.arrivalDate)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Generates an RFC 5545 .ics calendar string for a Tripocarto trip.
 */
export function buildTripIcs(
  trip: Trip,
  options?: {generatedAt?: Date; prodId?: string},
): string {
  const dtStamp = formatUtcStamp(options?.generatedAt ?? new Date());
  const prodId = options?.prodId ?? '-//Tripocarto//Atlas Journal//EN';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${prodId}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(trip.name)}`,
  ];

  const locationMap = new Map(trip.locations.map(loc => [loc.id, loc]));

  // 1. All-day trip span event
  const tripStart = parseLocalDate(trip.startDate);
  if (tripStart && trip.startDate) {
    const endDateStr =
      trip.endDate &&
      parseLocalDate(trip.endDate) &&
      parseLocalDate(trip.endDate)!.getTime() >= tripStart.getTime()
        ? trip.endDate
        : trip.startDate;
    const exclusiveEnd = nextDayCompact(endDateStr);
    if (exclusiveEnd) {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:trip-${trip.id}-span@tripocarto.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(tripStart)}`);
      lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
      lines.push(`SUMMARY:${escapeIcsText(trip.name)}`);
      if (trip.locations.length > 0) {
        lines.push(`LOCATION:${escapeIcsText(formatStopChain(trip.locations))}`);
      }
      if (trip.description.trim()) {
        lines.push(`DESCRIPTION:${escapeIcsText(trip.description.trim())}`);
      }
      lines.push('END:VEVENT');
    }
  }

  // 2. Itinerary activities
  for (const day of trip.itinerary ?? []) {
    const dayDate = parseLocalDate(day.date);
    if (!dayDate) continue;

    for (const act of day.activities) {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:trip-${trip.id}-act-${act.id}@tripocarto.app`);
      lines.push(`DTSTAMP:${dtStamp}`);

      const parsedTime = parseValidTime(act.time);
      if (parsedTime) {
        const startDt = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          parsedTime.hours,
          parsedTime.minutes,
        );
        const endDt = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          parsedTime.hours + 1,
          parsedTime.minutes,
        );
        lines.push(`DTSTART:${formatDateTimeFloating(startDt)}`);
        lines.push(`DTEND:${formatDateTimeFloating(endDt)}`);
      } else {
        const exclusiveEnd = nextDayCompact(day.date);
        lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(dayDate)}`);
        if (exclusiveEnd) {
          lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
        }
      }

      lines.push(`SUMMARY:${escapeIcsText(act.title)}`);
      const linkedLoc = act.locationId ? locationMap.get(act.locationId) : undefined;
      const locationText = act.placeName?.trim() || linkedLoc?.name;
      if (locationText) {
        lines.push(`LOCATION:${escapeIcsText(locationText)}`);
      }
      if (
        typeof act.lat === 'number' &&
        Number.isFinite(act.lat) &&
        typeof act.lng === 'number' &&
        Number.isFinite(act.lng)
      ) {
        lines.push(`GEO:${Number(act.lat.toFixed(6))};${Number(act.lng.toFixed(6))}`);
      }
      if (act.description?.trim()) {
        lines.push(`DESCRIPTION:${escapeIcsText(act.description.trim())}`);
      }
      lines.push('END:VEVENT');
    }
  }

  // 3. Dated stop stay events
  for (const loc of [...trip.locations].sort((a, b) => a.order - b.order)) {
    const arrival = parseLocalDate(loc.arrivalDate);
    if (!arrival || !loc.arrivalDate) continue;

    const dep = parseLocalDate(loc.departureDate);
    const endDateStr =
      dep && dep.getTime() >= arrival.getTime()
        ? loc.departureDate!
        : loc.arrivalDate;
    const exclusiveEnd = nextDayCompact(endDateStr);
    if (!exclusiveEnd) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:trip-${trip.id}-stop-${loc.id}@tripocarto.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(arrival)}`);
    lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(loc.name)}`);
    lines.push(`LOCATION:${escapeIcsText(loc.name)}`);
    lines.push(`GEO:${Number(loc.lat.toFixed(6))};${Number(loc.lng.toFixed(6))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
