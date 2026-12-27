import {
  ActivityCategory,
  GeoPoint,
  ItineraryActivity,
  Trip,
  TripStop,
} from '../models/trip.model';
import {haversineDistanceKm} from './geo.utils';
import {sanitizeHexColor} from './sanitize.utils';
import {deriveTripSchedule} from './trip-schedule.utils';

const DISTINCT_POINT_KM = 0.05;

export interface HotelPinItem {
  stop: TripStop;
  stopIndex: number;
  stay: GeoPoint;
  tripId: string;
  color: string;
}

export interface ActivityPinItem {
  activity: ItineraryActivity & {place: GeoPoint};
  activityId: string;
  containerKind: 'day' | 'ideas';
  containerId: string; // dayId for 'day', stopId for 'ideas'
  category: ActivityCategory;
  dayId: string | null;
  dayDate: string | null;
  dayNumber: number | null;
  orderInDay: number | null;
  parentStop: TripStop | null;
  anchorCoord: GeoPoint | null;
  spokeAnchor: GeoPoint | null; // Transfer Day: origin stop anchor if closer than destination anchor
  tripId: string;
  color: string;
}

export interface ActivityConnectorFeature {
  type: 'Feature';
  properties: {
    kind: 'spoke' | 'day-chain';
    color: string;
    dimmed: boolean;
  };
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

export interface ActivityConnectorFeatureCollection {
  type: 'FeatureCollection';
  features: ActivityConnectorFeature[];
}

function hasValidPlace(
  act: ItineraryActivity,
): act is ItineraryActivity & {place: GeoPoint} {
  const place = act.place;
  return Boolean(
    place &&
      place.name.trim().length > 0 &&
      typeof place.lat === 'number' &&
      Number.isFinite(place.lat) &&
      place.lat >= -90 &&
      place.lat <= 90 &&
      typeof place.lng === 'number' &&
      Number.isFinite(place.lng) &&
      place.lng >= -180 &&
      place.lng <= 180,
  );
}

function isDistinctPoint(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number},
): boolean {
  return haversineDistanceKm(a, b) > DISTINCT_POINT_KM;
}

/**
 * Builds the canonical lookup key for optional routed segment geometries in day-chain lines.
 */
export function buildActivitySegmentKey(
  from: {lat: number; lng: number},
  to: {lat: number; lng: number},
): string {
  return `${from.lat.toFixed(5)},${from.lng.toFixed(5)}->${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
}

/**
 * Collects pinned hotel/base-camp markers for stops whose stay is > 50m from the stop center.
 */
export function collectTripHotelPins(trip: Trip): HotelPinItem[] {
  const color = sanitizeHexColor(trip.color);
  const pins: HotelPinItem[] = [];

  trip.stops.forEach((stop, stopIndex) => {
    const stay = stop.stay;
    if (!stay) return;
    if (
      !Number.isFinite(stay.lat) ||
      !Number.isFinite(stay.lng) ||
      !isDistinctPoint(stop, stay)
    ) {
      return;
    }
    pins.push({
      stop,
      stopIndex,
      stay,
      tripId: trip.id,
      color,
    });
  });

  return pins;
}

/**
 * Collects all geocoded activities from scheduled days and unscheduled stop ideas.
 * On Transfer Days, assigns spokeAnchor to fromStop's anchorCoord whenever a venue
 * is geographically closer to the origin stop than the destination stop.
 */
export function collectTripActivityPins(trip: Trip): ActivityPinItem[] {
  const schedule = deriveTripSchedule(trip);
  const color = sanitizeHexColor(trip.color);
  const pins: ActivityPinItem[] = [];

  for (const daySchedule of schedule.allDays) {
    const parentStop = daySchedule.stop;
    const anchorCoord = parentStop
      ? (schedule.stopById.get(parentStop.id)?.anchorCoord ?? null)
      : null;

    let orderInDay = 0;
    for (const activity of daySchedule.day.activities) {
      if (!hasValidPlace(activity)) continue;
      orderInDay += 1;

      let spokeAnchor = anchorCoord;
      if (
        daySchedule.isTransferDay &&
        daySchedule.fromStop &&
        daySchedule.toStop
      ) {
        const fromAnchor = schedule.stopById.get(daySchedule.fromStop.id)?.anchorCoord ?? {
          name: daySchedule.fromStop.name,
          lat: daySchedule.fromStop.lat,
          lng: daySchedule.fromStop.lng,
        };
        const toAnchor = schedule.stopById.get(daySchedule.toStop.id)?.anchorCoord ?? {
          name: daySchedule.toStop.name,
          lat: daySchedule.toStop.lat,
          lng: daySchedule.toStop.lng,
        };
        if (
          haversineDistanceKm(activity.place, fromAnchor) <
          haversineDistanceKm(activity.place, toAnchor)
        ) {
          spokeAnchor = fromAnchor;
        }
      }

      pins.push({
        activity,
        activityId: activity.id,
        containerKind: 'day',
        containerId: daySchedule.dayId,
        category: activity.category,
        dayId: daySchedule.dayId,
        dayDate: daySchedule.date ?? null,
        dayNumber: daySchedule.dayNumber,
        orderInDay,
        parentStop,
        anchorCoord,
        spokeAnchor,
        tripId: trip.id,
        color,
      });
    }
  }

  for (const stopSchedule of schedule.stops) {
    for (const idea of stopSchedule.stop.ideas) {
      if (!hasValidPlace(idea)) continue;
      pins.push({
        activity: idea,
        activityId: idea.id,
        containerKind: 'ideas',
        containerId: stopSchedule.stop.id,
        category: idea.category,
        dayId: null,
        dayDate: null,
        dayNumber: null,
        orderInDay: null,
        parentStop: stopSchedule.stop,
        anchorCoord: stopSchedule.anchorCoord,
        spokeAnchor: stopSchedule.anchorCoord,
        tripId: trip.id,
        color,
      });
    }
  }

  return pins;
}

/**
 * Builds GeoJSON connector lines for v3 activity pins:
 * - Overview (`activeDayId === null`): hub-and-spoke lines from each pin's spokeAnchor (days + ideas).
 * - Active Day (`activeDayId !== null`): dimmed spokes for non-active scheduled days (omitting ideas)
 *   plus a chronological day-chain starting from the day's anchorCoord (or spokeAnchor on Transfer Day
 *   origin activities), substituting optional routed segment geometries keyed by buildActivitySegmentKey.
 */
export function buildActivityConnectorGeoJson(
  trip: Trip,
  activeDayId: string | null,
  segmentGeometries?: Map<string, [number, number][]>,
): ActivityConnectorFeatureCollection {
  const pins = collectTripActivityPins(trip);
  const features: ActivityConnectorFeature[] = [];

  if (!activeDayId) {
    for (const pin of pins) {
      if (pin.spokeAnchor && isDistinctPoint(pin.spokeAnchor, pin.activity.place)) {
        features.push({
          type: 'Feature',
          properties: {
            kind: 'spoke',
            color: pin.color,
            dimmed: false,
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [pin.spokeAnchor.lng, pin.spokeAnchor.lat],
              [pin.activity.place.lng, pin.activity.place.lat],
            ],
          },
        });
      }
    }
    return {type: 'FeatureCollection', features};
  }

  // Dimmed spokes for non-active scheduled days (skip unscheduled ideas)
  for (const pin of pins) {
    if (pin.containerKind !== 'day' || pin.dayId === activeDayId) continue;
    if (pin.spokeAnchor && isDistinctPoint(pin.spokeAnchor, pin.activity.place)) {
      features.push({
        type: 'Feature',
        properties: {
          kind: 'spoke',
          color: pin.color,
          dimmed: true,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [pin.spokeAnchor.lng, pin.spokeAnchor.lat],
            [pin.activity.place.lng, pin.activity.place.lat],
          ],
        },
      });
    }
  }

  // Chronological chain for active day
  const activePins = pins.filter(
    p => p.containerKind === 'day' && p.dayId === activeDayId,
  );
  if (activePins.length > 0) {
    const first = activePins[0];
    const waypoints: {lat: number; lng: number}[] = [];
    const startAnchor = first.spokeAnchor ?? first.anchorCoord;
    if (startAnchor && isDistinctPoint(startAnchor, first.activity.place)) {
      waypoints.push({lat: startAnchor.lat, lng: startAnchor.lng});
    }
    for (const pin of activePins) {
      const prev = waypoints.at(-1);
      if (!prev || isDistinctPoint(prev, pin.activity.place)) {
        waypoints.push({lat: pin.activity.place.lat, lng: pin.activity.place.lng});
      }
    }

    const chainCoords: [number, number][] = [];
    for (let i = 1; i < waypoints.length; i++) {
      const from = waypoints[i - 1];
      const to = waypoints[i];
      const segKey = buildActivitySegmentKey(from, to);
      const routed = segmentGeometries?.get(segKey);
      if (routed && routed.length >= 2) {
        if (chainCoords.length === 0) {
          chainCoords.push(...routed);
        } else {
          chainCoords.push(...routed.slice(1));
        }
      } else {
        if (chainCoords.length === 0) {
          chainCoords.push([from.lng, from.lat]);
        }
        chainCoords.push([to.lng, to.lat]);
      }
    }

    if (chainCoords.length >= 2) {
      features.push({
        type: 'Feature',
        properties: {
          kind: 'day-chain',
          color: first.color,
          dimmed: false,
        },
        geometry: {
          type: 'LineString',
          coordinates: chainCoords,
        },
      });
    }
  }

  return {type: 'FeatureCollection', features};
}
