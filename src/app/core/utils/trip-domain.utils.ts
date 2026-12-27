import {
  DEFAULT_CURRENCY,
  ItineraryActivity,
  Trip,
  TripBudget,
} from '../models/trip.model';
import {shiftDateString} from './date.utils';
import {generateId, normalizeLocations} from './trip-reviver.utils';

export function clampTravelers(value: unknown, fallback = 1): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return Math.min(99, Math.max(1, Math.trunc(fallback)));
  }
  return Math.min(99, Math.max(1, Math.trunc(num)));
}

export function normalizeTripBudget(raw: TripBudget | undefined): TripBudget {
  if (!raw) {
    return {
      total: 0,
      expenses: [],
      currency: DEFAULT_CURRENCY,
      travelers: 1,
    };
  }
  return {
    total: Number.isFinite(raw.total) ? Math.max(0, raw.total) : 0,
    expenses: raw.expenses ?? [],
    currency: raw.currency?.trim().toUpperCase() || DEFAULT_CURRENCY,
    travelers: clampTravelers(raw.travelers ?? 1),
  };
}

export function areValidCoords(
  lat: unknown,
  lng: unknown,
): lat is number {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

export function normalizeActivityCoordinates(
  source: Pick<ItineraryActivity, 'placeName' | 'lat' | 'lng'>,
): {placeName?: string; lat?: number; lng?: number} {
  const valid =
    typeof source.lat === 'number' &&
    Number.isFinite(source.lat) &&
    source.lat >= -90 &&
    source.lat <= 90 &&
    typeof source.lng === 'number' &&
    Number.isFinite(source.lng) &&
    source.lng >= -180 &&
    source.lng <= 180;
  return {
    placeName: valid ? source.placeName?.trim() || undefined : undefined,
    lat: valid ? source.lat : undefined,
    lng: valid ? source.lng : undefined,
  };
}

export function shiftTripDates(trip: Trip, deltaDays: number): Trip {
  return {
    ...trip,
    itinerary: (trip.itinerary ?? [])
      .map(day => ({
        ...day,
        date: shiftDateString(day.date, deltaDays) ?? day.date,
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    locations: normalizeLocations(
      trip.locations.map(loc => ({
        ...loc,
        arrivalDate: shiftDateString(loc.arrivalDate, deltaDays),
        departureDate: shiftDateString(loc.departureDate, deltaDays),
      })),
    ),
  };
}

export function cloneTripAsCopy(
  source: Trip,
  copySuffix: string,
  nowIso: string,
): Trip {
  const locationIdMap = new Map<string, string>();
  const clonedLocations = normalizeLocations(source.locations).map(loc => {
    const nextId = generateId();
    locationIdMap.set(loc.id, nextId);
    return {...loc, id: nextId};
  });

  const clonedItinerary = (source.itinerary ?? []).map(day => ({
    id: generateId(),
    date: day.date,
    activities: day.activities.map(act => ({
      ...act,
      id: generateId(),
      locationId: act.locationId
        ? locationIdMap.get(act.locationId)
        : undefined,
    })),
  }));

  const clonedPacking = (source.packingList ?? []).map(item => ({
    ...item,
    id: generateId(),
    packed: false,
  }));

  const clonedExpenses = (source.budget?.expenses ?? []).map(exp => ({
    ...exp,
    id: generateId(),
  }));

  const clonedDocs = (source.documents ?? []).map(doc => ({
    ...doc,
    id: generateId(),
  }));

  const clonedLinks = source.links.map(link => ({...link, id: generateId()}));
  const clonedPhotos = source.photos.map(photo => ({
    ...photo,
    id: generateId(),
  }));

  return {
    ...source,
    id: generateId(),
    name: `${source.name}${copySuffix}`,
    status: 'planned',
    createdAt: nowIso,
    updatedAt: nowIso,
    locations: clonedLocations,
    itinerary: clonedItinerary,
    packingList: clonedPacking,
    budget: {
      total: source.budget?.total ?? 0,
      expenses: clonedExpenses,
      currency: source.budget?.currency || DEFAULT_CURRENCY,
      travelers: clampTravelers(source.budget?.travelers ?? 1),
    },
    documents: clonedDocs,
    links: clonedLinks,
    photos: clonedPhotos,
  };
}

export function collectReferencedMediaIdsFromTrips(
  trips: readonly Trip[],
  target: Set<string> = new Set<string>(),
): Set<string> {
  for (const trip of trips) {
    for (const photo of trip.photos) {
      if (photo.mediaId) target.add(photo.mediaId);
    }
    for (const doc of trip.documents ?? []) {
      if (doc.mediaId) target.add(doc.mediaId);
    }
  }
  return target;
}
