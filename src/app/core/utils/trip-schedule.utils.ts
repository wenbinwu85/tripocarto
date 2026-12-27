import {
  GeoPoint,
  ItineraryActivity,
  RouteLeg,
  StopDay,
  Trip,
  TripStop,
} from '../models/trip.model';
import {parseLocalDate, shiftDateString} from './date.utils';
import {haversineDistanceKm} from './geo.utils';

const TIME_HH_MM_RE = /^(\d{1,2}):(\d{2})$/;

export interface DerivedDaySchedule {
  day: StopDay;
  dayId: string;
  dayIndex: number; // 0-based across entire trip
  dayNumber: number; // 1-based (dayIndex + 1)
  date?: string; // YYYY-MM-DD when trip.startDate is valid
  stop: TripStop | null; // null for unassignedDays
  stopIndex: number; // -1 for unassignedDays
  dayInStopIndex: number; // 0-based index within stop.days (or unassignedDays)
  isTransferDay: boolean;
  fromStop: TripStop | null;
  toStop: TripStop | null;
  transferLeg?: RouteLeg; // direct incoming adjacent leg to current stop
  transferLegs: RouteLeg[]; // rolled-up incomingLegChain when isTransferDay, else []
  plannedMinutes: number;
}

export interface DerivedStopSchedule {
  stop: TripStop;
  stopIndex: number;
  anchorCoord: GeoPoint;
  startDayIndex: number;
  dayCount: number;
  nights: number;
  arrivalDate?: string;
  departureDate?: string;
  isPassThrough: boolean;
  isLastOvernightStop: boolean;
  incomingLeg?: RouteLeg;
  incomingLegChain: RouteLeg[];
  days: DerivedDaySchedule[];
}

export interface DerivedTripSchedule {
  effectiveStartDate?: string;
  effectiveEndDate?: string;
  totalDays: number;
  totalNights: number;
  stops: DerivedStopSchedule[];
  allDays: DerivedDaySchedule[];
  dayById: Map<string, DerivedDaySchedule>;
  stopById: Map<string, DerivedStopSchedule>;
  lastOvernightStopIndex: number;
}

/**
 * Parses an HH:MM string into minutes since midnight (0..1439), or null if invalid.
 */
export function parseTimeToMinutes(time?: string): number | null {
  if (!time) return null;
  const match = TIME_HH_MM_RE.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Pure schedule derivation for a v3 Trip: computes sequential day numbers, optional
 * calendar dates, overnight counts, pass-through clamping, rolled-up transfer leg chains,
 * hub-and-spoke anchor coordinates, and planned day durations.
 */
export function deriveTripSchedule(trip: Trip): DerivedTripSchedule {
  const rawStart = trip.startDate?.trim();
  const effectiveStartDate =
    rawStart && parseLocalDate(rawStart) ? rawStart : undefined;

  const stopSchedules: DerivedStopSchedule[] = [];
  const allDays: DerivedDaySchedule[] = [];
  const dayById = new Map<string, DerivedDaySchedule>();
  const stopById = new Map<string, DerivedStopSchedule>();

  if (trip.stops.length === 0) {
    const unassigned = trip.unassignedDays ?? [];
    const totalDays = unassigned.length;
    const totalNights = Math.max(0, totalDays - 1);
    const effectiveEndDate =
      effectiveStartDate && totalDays > 0
        ? shiftDateString(effectiveStartDate, totalDays - 1)
        : trip.endDate;

    unassigned.forEach((day, idx) => {
      const plannedMinutes = day.activities.reduce(
        (sum, act) => sum + (act.durationMinutes ?? 0),
        0,
      );
      const derived: DerivedDaySchedule = {
        day,
        dayId: day.id,
        dayIndex: idx,
        dayNumber: idx + 1,
        date: effectiveStartDate
          ? shiftDateString(effectiveStartDate, idx)
          : undefined,
        stop: null,
        stopIndex: -1,
        dayInStopIndex: idx,
        isTransferDay: false,
        fromStop: null,
        toStop: null,
        transferLegs: [],
        plannedMinutes,
      };
      allDays.push(derived);
      dayById.set(day.id, derived);
    });

    return {
      effectiveStartDate,
      effectiveEndDate,
      totalDays,
      totalNights,
      stops: stopSchedules,
      allDays,
      dayById,
      stopById,
      lastOvernightStopIndex: -1,
    };
  }

  const totalDays = trip.stops.reduce((sum, s) => sum + s.days.length, 0);
  const totalNights = Math.max(0, totalDays - 1);
  const effectiveEndDate =
    effectiveStartDate && totalDays > 0
      ? shiftDateString(effectiveStartDate, totalDays - 1)
      : trip.endDate;

  let lastOvernightStopIndex = -1;
  for (let i = 0; i < trip.stops.length; i++) {
    if (trip.stops[i].days.length > 0) {
      lastOvernightStopIndex = i;
    }
  }

  const legByPair = new Map<string, RouteLeg>();
  for (const leg of trip.legs) {
    legByPair.set(`${leg.fromStopId}->${leg.toStopId}`, leg);
  }

  let dayCursor = 0;
  let prevOvernightStopIndex = -1;

  for (let i = 0; i < trip.stops.length; i++) {
    const stop = trip.stops[i];
    const startDayIndex = dayCursor;
    const dayCount = stop.days.length;
    const isPassThrough = dayCount === 0;
    const isLastOvernightStop = i === lastOvernightStopIndex;
    const anchorCoord: GeoPoint = stop.stay
      ? {...stop.stay}
      : {name: stop.name, lat: stop.lat, lng: stop.lng};

    const incomingLeg =
      i > 0
        ? legByPair.get(`${trip.stops[i - 1].id}->${stop.id}`)
        : undefined;

    const incomingLegChain: RouteLeg[] = [];
    if (!isPassThrough && prevOvernightStopIndex >= 0) {
      for (let j = prevOvernightStopIndex + 1; j <= i; j++) {
        const segmentLeg = legByPair.get(
          `${trip.stops[j - 1].id}->${trip.stops[j].id}`,
        );
        if (segmentLeg) {
          incomingLegChain.push(segmentLeg);
        }
      }
    }

    let nights: number;
    let arrivalDate: string | undefined;
    let departureDate: string | undefined;

    if (isPassThrough) {
      nights = 0;
      if (effectiveStartDate && totalDays > 0) {
        const clampedIdx = Math.min(startDayIndex, Math.max(0, totalDays - 1));
        const passDate = shiftDateString(effectiveStartDate, clampedIdx);
        arrivalDate = passDate;
        departureDate = passDate;
      }
    } else if (isLastOvernightStop) {
      nights = Math.max(0, dayCount - 1);
      if (effectiveStartDate) {
        arrivalDate = shiftDateString(effectiveStartDate, startDayIndex);
        departureDate = shiftDateString(
          effectiveStartDate,
          startDayIndex + dayCount - 1,
        );
      }
    } else {
      nights = dayCount;
      if (effectiveStartDate) {
        arrivalDate = shiftDateString(effectiveStartDate, startDayIndex);
        departureDate = shiftDateString(
          effectiveStartDate,
          startDayIndex + dayCount,
        );
      }
    }

    const derivedDays: DerivedDaySchedule[] = [];
    const prevOvernightStop =
      prevOvernightStopIndex >= 0 ? trip.stops[prevOvernightStopIndex] : null;

    for (let d = 0; d < dayCount; d++) {
      const day = stop.days[d];
      const dayIndex = dayCursor + d;
      const isTransferDay = d === 0 && prevOvernightStop !== null;
      const transferLegs = isTransferDay ? [...incomingLegChain] : [];
      const activityMinutes = day.activities.reduce(
        (sum, act) => sum + (act.durationMinutes ?? 0),
        0,
      );
      const legMinutes = transferLegs.reduce(
        (sum, leg) => sum + (leg.durationMinutes ?? 0),
        0,
      );

      const derivedDay: DerivedDaySchedule = {
        day,
        dayId: day.id,
        dayIndex,
        dayNumber: dayIndex + 1,
        date: effectiveStartDate
          ? shiftDateString(effectiveStartDate, dayIndex)
          : undefined,
        stop,
        stopIndex: i,
        dayInStopIndex: d,
        isTransferDay,
        fromStop: isTransferDay ? prevOvernightStop : null,
        toStop: isTransferDay ? stop : null,
        transferLeg: isTransferDay ? incomingLeg : undefined,
        transferLegs,
        plannedMinutes: activityMinutes + legMinutes,
      };
      derivedDays.push(derivedDay);
      allDays.push(derivedDay);
      dayById.set(day.id, derivedDay);
    }

    dayCursor += dayCount;
    if (!isPassThrough) {
      prevOvernightStopIndex = i;
    }

    const stopSchedule: DerivedStopSchedule = {
      stop,
      stopIndex: i,
      anchorCoord,
      startDayIndex,
      dayCount,
      nights,
      arrivalDate,
      departureDate,
      isPassThrough,
      isLastOvernightStop,
      incomingLeg,
      incomingLegChain,
      days: derivedDays,
    };
    stopSchedules.push(stopSchedule);
    stopById.set(stop.id, stopSchedule);
  }

  return {
    effectiveStartDate,
    effectiveEndDate,
    totalDays,
    totalNights,
    stops: stopSchedules,
    allDays,
    dayById,
    stopById,
    lastOvernightStopIndex,
  };
}

/**
 * Returns the nearest stop whose anchor (stop.stay ?? stop) lies within maxKm, or null.
 */
export function findNearestStop(
  coords: {lat: number; lng: number},
  stops: readonly TripStop[],
  maxKm = 80,
): TripStop | null {
  let nearest: TripStop | null = null;
  let bestDistance = Infinity;
  for (const stop of stops) {
    const anchor = stop.stay ?? stop;
    const distance = haversineDistanceKm(coords, anchor);
    if (distance <= maxKm && distance < bestDistance) {
      bestDistance = distance;
      nearest = stop;
    }
  }
  return nearest;
}

/**
 * Returns true when 2+ timed activities appear out of chronological clock order.
 */
export function hasOutOfOrderTimedActivities(
  activities: readonly ItineraryActivity[],
): boolean {
  let previousMinutes: number | null = null;
  for (const act of activities) {
    const mins = parseTimeToMinutes(act.time);
    if (mins === null) continue;
    if (previousMinutes !== null && mins < previousMinutes) {
      return true;
    }
    previousMinutes = mins;
  }
  return false;
}

/**
 * Formats a duration in minutes compactly for EN (e.g., "1h 30m") or zh-CN (e.g., "1小时30分").
 */
export function formatDurationMinutes(minutes: number, isZh = false): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (isZh) {
    if (hours === 0) return `${mins}分钟`;
    if (mins === 0) return `${hours}小时`;
    return `${hours}小时${mins}分`;
  }
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}
