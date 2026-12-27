import {RouteLeg, Trip} from '../models/trip.model';
import {parseLocalDate, shiftDateString} from './date.utils';
import {deriveTripSchedule, parseTimeToMinutes} from './trip-schedule.utils';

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

function formatLegSummary(leg: RouteLeg, fromName: string, toName: string): string {
  const route = fromName && toName ? `${fromName} → ${toName}` : toName || fromName || 'Transit';
  if (leg.carrier?.trim()) {
    return `${route} (${leg.carrier.trim()})`;
  }
  return route;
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

/**
 * Counts how many VEVENT blocks buildTripIcs will generate for a v3 trip.
 * Returns 0 when the trip has no valid startDate.
 */
export function countTripCalendarEvents(trip: Trip): number {
  const schedule = deriveTripSchedule(trip);
  if (!schedule.effectiveStartDate) {
    return 0;
  }

  let count = 1; // Trip span event

  for (const stopSchedule of schedule.stops) {
    if (!stopSchedule.isPassThrough && parseLocalDate(stopSchedule.arrivalDate)) {
      count += 1;
    }
  }

  for (const daySchedule of schedule.allDays) {
    if (!parseLocalDate(daySchedule.date)) continue;
    if (daySchedule.isTransferDay) {
      count += daySchedule.transferLegs.length;
    }
    count += daySchedule.day.activities.length;
  }

  return count;
}

/**
 * Generates an RFC 5545 .ics calendar string for a v3 Tripocarto trip
 * using pure derived dates, stop stay anchors, rolled-up transfer legs, and exact durations.
 */
export function buildTripIcs(
  trip: Trip,
  options?: {generatedAt?: Date; prodId?: string},
): string {
  const schedule = deriveTripSchedule(trip);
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

  const startStr = schedule.effectiveStartDate;
  const startDate = parseLocalDate(startStr);

  if (startDate && startStr) {
    // 1. All-day trip span event
    const endDateStr =
      schedule.effectiveEndDate &&
      parseLocalDate(schedule.effectiveEndDate) &&
      parseLocalDate(schedule.effectiveEndDate)!.getTime() >= startDate.getTime()
        ? schedule.effectiveEndDate
        : startStr;
    const exclusiveSpanEnd = nextDayCompact(endDateStr);
    if (exclusiveSpanEnd) {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:trip-${trip.id}-span@tripocarto.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(startDate)}`);
      lines.push(`DTEND;VALUE=DATE:${exclusiveSpanEnd}`);
      lines.push(`SUMMARY:${escapeIcsText(trip.name)}`);
      if (trip.stops.length > 0) {
        const chain = trip.stops.map(s => s.name).join(' → ');
        lines.push(`LOCATION:${escapeIcsText(chain)}`);
      }
      if (trip.description.trim()) {
        lines.push(`DESCRIPTION:${escapeIcsText(trip.description.trim())}`);
      }
      lines.push('END:VEVENT');
    }

    // 2. Stop Stay events (arrivalDate..departureDate, GEO from anchorCoord)
    for (const stopSchedule of schedule.stops) {
      if (stopSchedule.isPassThrough) continue;
      const arrival = parseLocalDate(stopSchedule.arrivalDate);
      if (!arrival || !stopSchedule.arrivalDate) continue;

      const departure = parseLocalDate(stopSchedule.departureDate);
      // Use check-out date directly as exclusive RFC 5545 DTEND when > arrivalDate;
      // bump by +1 day for single-day stays so DTEND > DTSTART remains valid.
      const exclusiveEnd =
        departure && departure.getTime() > arrival.getTime()
          ? formatDateCompact(departure)
          : nextDayCompact(stopSchedule.arrivalDate);
      if (!exclusiveEnd) continue;

      const {stop, anchorCoord} = stopSchedule;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:trip-${trip.id}-stop-${stop.id}@tripocarto.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(arrival)}`);
      lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
      const summary = stop.stay ? `${stop.name} (${stop.stay.name})` : stop.name;
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      const locationText = stop.stay?.address?.trim() || stop.stay?.name || stop.name;
      lines.push(`LOCATION:${escapeIcsText(locationText)}`);
      lines.push(
        `GEO:${Number(anchorCoord.lat.toFixed(6))};${Number(anchorCoord.lng.toFixed(6))}`,
      );
      lines.push('END:VEVENT');
    }

    // 3. Transfer leg transit events & Activity events per derived day
    for (const daySchedule of schedule.allDays) {
      const dayDate = parseLocalDate(daySchedule.date);
      if (!dayDate || !daySchedule.date) continue;

      if (daySchedule.isTransferDay) {
        for (const leg of daySchedule.transferLegs) {
          const fromName = schedule.stopById.get(leg.fromStopId)?.stop.name ?? '';
          const toName = schedule.stopById.get(leg.toStopId)?.stop.name ?? '';
          const startMinutes = parseTimeToMinutes(leg.departureTime);

          lines.push('BEGIN:VEVENT');
          lines.push(`UID:trip-${trip.id}-leg-${leg.id}@tripocarto.app`);
          lines.push(`DTSTAMP:${dtStamp}`);

          if (startMinutes !== null) {
            const duration = leg.durationMinutes ?? 60;
            const startDt = new Date(
              dayDate.getFullYear(),
              dayDate.getMonth(),
              dayDate.getDate(),
              0,
              startMinutes,
            );
            const endDt = new Date(
              dayDate.getFullYear(),
              dayDate.getMonth(),
              dayDate.getDate(),
              0,
              startMinutes + duration,
            );
            lines.push(`DTSTART:${formatDateTimeFloating(startDt)}`);
            lines.push(`DTEND:${formatDateTimeFloating(endDt)}`);
          } else {
            const exclusiveEnd = nextDayCompact(daySchedule.date);
            lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(dayDate)}`);
            if (exclusiveEnd) {
              lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
            }
          }

          lines.push(`SUMMARY:${escapeIcsText(formatLegSummary(leg, fromName, toName))}`);
          if (fromName && toName) {
            lines.push(`LOCATION:${escapeIcsText(`${fromName} → ${toName}`)}`);
          }
          if (leg.notes?.trim()) {
            lines.push(`DESCRIPTION:${escapeIcsText(leg.notes.trim())}`);
          }
          lines.push('END:VEVENT');
        }
      }

      for (const act of daySchedule.day.activities) {
        const startMinutes = parseTimeToMinutes(act.time);
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:trip-${trip.id}-act-${act.id}@tripocarto.app`);
        lines.push(`DTSTAMP:${dtStamp}`);

        if (startMinutes !== null) {
          const duration = act.durationMinutes ?? 60;
          const startDt = new Date(
            dayDate.getFullYear(),
            dayDate.getMonth(),
            dayDate.getDate(),
            0,
            startMinutes,
          );
          const endDt = new Date(
            dayDate.getFullYear(),
            dayDate.getMonth(),
            dayDate.getDate(),
            0,
            startMinutes + duration,
          );
          lines.push(`DTSTART:${formatDateTimeFloating(startDt)}`);
          lines.push(`DTEND:${formatDateTimeFloating(endDt)}`);
        } else {
          const exclusiveEnd = nextDayCompact(daySchedule.date);
          lines.push(`DTSTART;VALUE=DATE:${formatDateCompact(dayDate)}`);
          if (exclusiveEnd) {
            lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
          }
        }

        lines.push(`SUMMARY:${escapeIcsText(act.title)}`);
        const locationText = act.place?.name?.trim() || daySchedule.stop?.name;
        if (locationText) {
          lines.push(`LOCATION:${escapeIcsText(locationText)}`);
        }
        if (
          act.place &&
          Number.isFinite(act.place.lat) &&
          Number.isFinite(act.place.lng)
        ) {
          lines.push(
            `GEO:${Number(act.place.lat.toFixed(6))};${Number(act.place.lng.toFixed(6))}`,
          );
        }
        if (act.notes?.trim()) {
          lines.push(`DESCRIPTION:${escapeIcsText(act.notes.trim())}`);
        }
        lines.push('END:VEVENT');
      }
    }
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
