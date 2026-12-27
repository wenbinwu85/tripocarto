import {
  DEFAULT_CURRENCY,
  ItineraryActivity,
  RouteLeg,
  StopDay,
  Trip,
  TripBudget,
  TripStop,
} from '../models/trip.model';
import {generateId} from './trip-reviver.utils';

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

/**
 * Deep-clones a v3 Trip with fresh IDs across all entities and remaps
 * RouteLeg stop references plus documentId and expenseId links everywhere.
 */
export function cloneTripAsCopy(
  source: Trip,
  copySuffix: string,
  nowIso: string,
): Trip {
  const docIdMap = new Map<string, string>();
  const clonedDocs = source.documents.map(doc => {
    const nextId = generateId();
    docIdMap.set(doc.id, nextId);
    return {...doc, id: nextId};
  });

  const expenseIdMap = new Map<string, string>();
  const clonedExpenses = source.budget.expenses.map(exp => {
    const nextId = generateId();
    expenseIdMap.set(exp.id, nextId);
    return {...exp, id: nextId};
  });

  const cloneActivity = (act: ItineraryActivity): ItineraryActivity => ({
    ...act,
    id: generateId(),
    place: act.place ? {...act.place} : undefined,
    documentId: act.documentId ? docIdMap.get(act.documentId) : undefined,
    expenseId: act.expenseId ? expenseIdMap.get(act.expenseId) : undefined,
  });

  const cloneStopDay = (day: StopDay): StopDay => ({
    id: generateId(),
    title: day.title,
    activities: day.activities.map(cloneActivity),
  });

  const stopIdMap = new Map<string, string>();
  const clonedStops: TripStop[] = source.stops.map(stop => {
    const nextId = generateId();
    stopIdMap.set(stop.id, nextId);
    return {
      ...stop,
      id: nextId,
      stay: stop.stay ? {...stop.stay} : undefined,
      days: stop.days.map(cloneStopDay),
      ideas: stop.ideas.map(cloneActivity),
    };
  });

  const clonedLegs: RouteLeg[] = [];
  for (const leg of source.legs) {
    const mappedFrom = stopIdMap.get(leg.fromStopId);
    const mappedTo = stopIdMap.get(leg.toStopId);
    if (!mappedFrom || !mappedTo) continue;
    clonedLegs.push({
      ...leg,
      id: generateId(),
      fromStopId: mappedFrom,
      toStopId: mappedTo,
      documentId: leg.documentId ? docIdMap.get(leg.documentId) : undefined,
      expenseId: leg.expenseId ? expenseIdMap.get(leg.expenseId) : undefined,
    });
  }

  const clonedUnassignedDays =
    clonedStops.length === 0 && source.unassignedDays?.length
      ? source.unassignedDays.map(cloneStopDay)
      : undefined;

  const clonedPacking = source.packingList.map(item => ({
    ...item,
    id: generateId(),
    packed: false,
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
    stops: clonedStops,
    legs: clonedLegs,
    unassignedDays: clonedUnassignedDays,
    packingList: clonedPacking,
    budget: {
      total: source.budget.total,
      expenses: clonedExpenses,
      currency: source.budget.currency || DEFAULT_CURRENCY,
      travelers: clampTravelers(source.budget.travelers ?? 1),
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
    for (const doc of trip.documents) {
      if (doc.mediaId) target.add(doc.mediaId);
    }
  }
  return target;
}
