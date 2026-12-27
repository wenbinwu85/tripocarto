import {ItineraryActivity, Location, Trip} from '../models/trip.model';
import {haversineDistanceKm} from './geo.utils';
import {sanitizeHexColor} from './sanitize.utils';

const DISTINCT_POINT_KM = 0.05;

export interface ActivityPinItem {
  activity: ItineraryActivity & {lat: number; lng: number};
  dayId: string;
  dayDate: string;
  dayIndex: number;
  orderInDay: number;
  parentStop: Location | null;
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

function hasValidCoordinates(
  act: ItineraryActivity,
): act is ItineraryActivity & {lat: number; lng: number} {
  return (
    typeof act.lat === 'number' &&
    Number.isFinite(act.lat) &&
    act.lat >= -90 &&
    act.lat <= 90 &&
    typeof act.lng === 'number' &&
    Number.isFinite(act.lng) &&
    act.lng >= -180 &&
    act.lng <= 180
  );
}

function isDistinctPoint(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number},
): boolean {
  return haversineDistanceKm(a, b) > DISTINCT_POINT_KM;
}

/**
 * Collects all geocoded itinerary activities for a trip with 1-based day and intra-day sequence numbers.
 */
export function collectTripActivityPins(trip: Trip): ActivityPinItem[] {
  const stopMap = new Map(trip.locations.map(loc => [loc.id, loc]));
  const color = sanitizeHexColor(trip.color);
  const pins: ActivityPinItem[] = [];

  (trip.itinerary ?? []).forEach((day, dIdx) => {
    let orderInDay = 0;
    for (const activity of day.activities) {
      if (!hasValidCoordinates(activity)) continue;
      orderInDay += 1;
      const parentStop = activity.locationId
        ? (stopMap.get(activity.locationId) ?? null)
        : null;
      pins.push({
        activity,
        dayId: day.id,
        dayDate: day.date,
        dayIndex: dIdx + 1,
        orderInDay,
        parentStop,
        tripId: trip.id,
        color,
      });
    }
  });

  return pins;
}

/**
 * Builds GeoJSON connector lines for itinerary activity pins:
 * - Overview (`activeDayId === null`): hub-and-spoke lines from parent stop to each venue pin.
 * - Active Day (`activeDayId !== null`): chronological intra-day path linking that day's venues in order,
 *   while keeping other days' hub-and-spoke lines softly dimmed in the background.
 */
export function buildActivityConnectorGeoJson(
  trip: Trip,
  activeDayId: string | null,
): ActivityConnectorFeatureCollection {
  const pins = collectTripActivityPins(trip);
  const features: ActivityConnectorFeature[] = [];

  if (!activeDayId) {
    for (const pin of pins) {
      if (pin.parentStop && isDistinctPoint(pin.parentStop, pin.activity)) {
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
              [pin.parentStop.lng, pin.parentStop.lat],
              [pin.activity.lng, pin.activity.lat],
            ],
          },
        });
      }
    }
    return {type: 'FeatureCollection', features};
  }

  // Dimmed spokes for non-active days
  for (const pin of pins) {
    if (pin.dayId === activeDayId) continue;
    if (pin.parentStop && isDistinctPoint(pin.parentStop, pin.activity)) {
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
            [pin.parentStop.lng, pin.parentStop.lat],
            [pin.activity.lng, pin.activity.lat],
          ],
        },
      });
    }
  }

  // Chronological obsidian chain for active day
  const activePins = pins.filter(p => p.dayId === activeDayId);
  if (activePins.length > 0) {
    const chainCoords: [number, number][] = [];
    const first = activePins[0];
    if (first.parentStop && isDistinctPoint(first.parentStop, first.activity)) {
      chainCoords.push([first.parentStop.lng, first.parentStop.lat]);
    }
    for (const pin of activePins) {
      const prev = chainCoords.at(-1);
      if (
        !prev ||
        isDistinctPoint(
          {lat: prev[1], lng: prev[0]},
          {lat: pin.activity.lat, lng: pin.activity.lng},
        )
      ) {
        chainCoords.push([pin.activity.lng, pin.activity.lat]);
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
