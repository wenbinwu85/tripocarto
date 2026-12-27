import {
  ActivityCategory,
  BucketList,
  BucketListItem,
  BucketPriority,
  DEFAULT_CURRENCY,
  DocumentType,
  Expense,
  ExpenseCategory,
  GeoPoint,
  ItineraryActivity,
  PackingItem,
  RouteLeg,
  StopDay,
  TransportMode,
  Trip,
  TripDocument,
  TripLink,
  TripPhoto,
  TripStop,
} from '../models/trip.model';
import {parseLocalDate} from './date.utils';
import {sanitizeHttpUrl} from './sanitize.utils';
import {parseTimeToMinutes} from './trip-schedule.utils';

const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'Accommodation',
  'Food',
  'Transport',
  'Activities',
  'Other',
]);

const VALID_DOCUMENT_TYPES = new Set<DocumentType>([
  'Flight',
  'Train',
  'Hotel',
  'Car Rental',
  'Tour',
  'Visa',
  'Insurance',
  'Other',
]);

const VALID_TRANSPORT_MODES = new Set<TransportMode>([
  'flight',
  'train',
  'drive',
  'ferry',
  'walk',
]);

export const VALID_ACTIVITY_CATEGORIES = new Set<ActivityCategory>([
  'sight',
  'food',
  'lodging',
  'transit',
  'activity',
  'note',
]);

export const VALID_BUCKET_PRIORITIES = new Set<BucketPriority>([
  'high',
  'normal',
  'someday',
]);

const ISO_CURRENCY_RE = /^[A-Z]{3}$/;
const YMD_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ParsedTripImportPayload =
  | {ok: true; trips: Trip[]; bucketLists: BucketList[]}
  | {
      ok: false;
      reason:
        | 'invalidJson'
        | 'mustBeObject'
        | 'missingArrays'
        | 'noValidTrips';
    };

export function generateId(): string {
  const cryptoObj = globalThis.crypto;
  if (typeof cryptoObj?.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function reorderArray<T>(
  items: T[],
  fromIndex: number,
  toIndex: number,
): void {
  const [moved] = items.splice(fromIndex, 1);
  items.splice(toIndex, 0, moved);
}

/**
 * Comparator for explicit opt-in sorting of activities by HH:MM time (timed before untimed).
 * Never called automatically inside reviveActivities so manual drag-and-drop order is preserved.
 */
export function compareActivitiesByTime(
  a: ItineraryActivity,
  b: ItineraryActivity,
): number {
  const aMins = parseTimeToMinutes(a.time);
  const bMins = parseTimeToMinutes(b.time);
  if (aMins !== null && bMins !== null) return aMins - bMins;
  if (aMins !== null) return -1;
  if (bMins !== null) return 1;
  return 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeCurrencyCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase();
  return ISO_CURRENCY_RE.test(upper) ? upper : undefined;
}

function reviveOptionalString(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

function hasValidLatLng(lat: unknown, lng: unknown): boolean {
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

export function reviveDurationMinutes(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return undefined;
  }
  const rounded = Math.round(raw);
  return rounded > 0 ? rounded : undefined;
}

export function reviveGeoPoint(raw: unknown): GeoPoint | undefined {
  if (!isRecord(raw)) return undefined;
  const name = reviveOptionalString(raw['name']);
  const lat = raw['lat'];
  const lng = raw['lng'];
  if (!name || !hasValidLatLng(lat, lng)) {
    return undefined;
  }
  return {
    name,
    lat: lat as number,
    lng: lng as number,
    address: reviveOptionalString(raw['address']),
  };
}

function reviveLinks(raw: unknown): TripLink[] {
  if (!Array.isArray(raw)) return [];
  const links: TripLink[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item['id'] !== 'string' ||
      typeof item['title'] !== 'string' ||
      typeof item['url'] !== 'string'
    ) {
      continue;
    }
    const title = item['title'].trim();
    const safeUrl = sanitizeHttpUrl(item['url']);
    if (!title || !safeUrl) continue;
    links.push({id: item['id'], title, url: safeUrl});
  }
  return links;
}

function revivePhotos(raw: unknown): TripPhoto[] {
  if (!Array.isArray(raw)) return [];
  const photos: TripPhoto[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item['id'] !== 'string') continue;
    const url =
      typeof item['url'] === 'string' ? sanitizeHttpUrl(item['url']) : undefined;
    const mediaId = reviveOptionalString(item['mediaId']);
    if (!url && !mediaId) continue;

    const mimeType = reviveOptionalString(item['mimeType']);
    const rawSize = item['sizeBytes'];
    const sizeBytes =
      typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0
        ? rawSize
        : undefined;
    photos.push({
      id: item['id'],
      url,
      mediaId,
      mimeType,
      sizeBytes,
      caption: reviveOptionalString(item['caption']),
    });
  }
  return photos;
}

function reviveActivities(raw: unknown): ItineraryActivity[] {
  if (!Array.isArray(raw)) return [];
  // Deliberately preserve exact array order — never sort by time on load.
  return raw
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['title'] === 'string' &&
        item['title'].trim().length > 0,
    )
    .map(item => {
      const rawCategory = item['category'];
      const category: ActivityCategory =
        typeof rawCategory === 'string' &&
        VALID_ACTIVITY_CATEGORIES.has(rawCategory as ActivityCategory)
          ? (rawCategory as ActivityCategory)
          : 'activity';
      return {
        id: item['id'] as string,
        title: (item['title'] as string).trim(),
        category,
        time: reviveOptionalString(item['time']),
        durationMinutes: reviveDurationMinutes(item['durationMinutes']),
        notes: reviveOptionalString(item['notes']),
        place: reviveGeoPoint(item['place']),
        documentId: reviveOptionalString(item['documentId']),
        expenseId: reviveOptionalString(item['expenseId']),
      };
    });
}

function reviveStopDays(raw: unknown): StopDay[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(day => typeof day['id'] === 'string' && day['id'].trim().length > 0)
    .map(day => ({
      id: (day['id'] as string).trim(),
      title: reviveOptionalString(day['title']),
      activities: reviveActivities(day['activities']),
    }));
}

function reviveStops(raw: unknown): TripStop[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      stop =>
        typeof stop['id'] === 'string' &&
        stop['id'].trim().length > 0 &&
        typeof stop['name'] === 'string' &&
        stop['name'].trim().length > 0 &&
        hasValidLatLng(stop['lat'], stop['lng']),
    )
    .map(stop => {
      const rawCountryCode = reviveOptionalString(stop['countryCode']);
      return {
        id: (stop['id'] as string).trim(),
        name: (stop['name'] as string).trim(),
        lat: stop['lat'] as number,
        lng: stop['lng'] as number,
        countryCode: rawCountryCode?.toUpperCase(),
        countryName: reviveOptionalString(stop['countryName']),
        stay: reviveGeoPoint(stop['stay']),
        days: reviveStopDays(stop['days']),
        ideas: reviveActivities(stop['ideas']),
      };
    });
}

function reviveLegs(raw: unknown, validStopIds: Set<string>): RouteLeg[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(leg => {
      const id = leg['id'];
      const fromStopId = leg['fromStopId'];
      const toStopId = leg['toStopId'];
      return (
        typeof id === 'string' &&
        id.trim().length > 0 &&
        typeof fromStopId === 'string' &&
        typeof toStopId === 'string' &&
        fromStopId !== toStopId &&
        validStopIds.has(fromStopId) &&
        validStopIds.has(toStopId)
      );
    })
    .map(leg => {
      const rawMode = leg['mode'];
      const mode =
        typeof rawMode === 'string' &&
        VALID_TRANSPORT_MODES.has(rawMode as TransportMode)
          ? (rawMode as TransportMode)
          : undefined;
      return {
        id: (leg['id'] as string).trim(),
        fromStopId: leg['fromStopId'] as string,
        toStopId: leg['toStopId'] as string,
        mode,
        departureTime: reviveOptionalString(leg['departureTime']),
        durationMinutes: reviveDurationMinutes(leg['durationMinutes']),
        carrier: reviveOptionalString(leg['carrier']),
        notes: reviveOptionalString(leg['notes']),
        documentId: reviveOptionalString(leg['documentId']),
        expenseId: reviveOptionalString(leg['expenseId']),
      };
    });
}

function revivePackingList(raw: unknown): PackingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['name'] === 'string' &&
        item['name'].trim().length > 0,
    )
    .map(item => ({
      id: item['id'] as string,
      name: (item['name'] as string).trim(),
      packed: Boolean(item['packed']),
      category: reviveOptionalString(item['category']) ?? 'Other',
    }));
}

function reviveExpenses(raw: unknown): Expense[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['amount'] === 'number' &&
        Number.isFinite(item['amount']) &&
        item['amount'] > 0 &&
        typeof item['description'] === 'string' &&
        item['description'].trim().length > 0,
    )
    .map(item => {
      const cat = item['category'] as ExpenseCategory;
      const currency = normalizeCurrencyCode(item['currency']);
      const rawRate = item['exchangeRate'];
      const exchangeRate =
        typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate > 0
          ? rawRate
          : undefined;
      return {
        id: item['id'] as string,
        amount: item['amount'] as number,
        category: VALID_EXPENSE_CATEGORIES.has(cat) ? cat : 'Other',
        description: (item['description'] as string).trim(),
        date: reviveOptionalString(item['date']) ?? new Date().toISOString(),
        currency,
        exchangeRate,
      };
    });
}

function reviveDocuments(raw: unknown): TripDocument[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['title'] === 'string' &&
        item['title'].trim().length > 0,
    )
    .map(item => {
      const docType = item['type'] as DocumentType;
      const mediaId = reviveOptionalString(item['mediaId']);
      const fileName = reviveOptionalString(item['fileName']);
      const mimeType = reviveOptionalString(item['mimeType']);
      const rawSize = item['sizeBytes'];
      const sizeBytes =
        typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0
          ? rawSize
          : undefined;
      return {
        id: item['id'] as string,
        type: VALID_DOCUMENT_TYPES.has(docType) ? docType : 'Other',
        title: (item['title'] as string).trim(),
        referenceNumber: reviveOptionalString(item['referenceNumber']),
        url:
          typeof item['url'] === 'string'
            ? sanitizeHttpUrl(item['url'])
            : undefined,
        notes: reviveOptionalString(item['notes']),
        mediaId,
        fileName,
        mimeType,
        sizeBytes,
      };
    });
}

export function reviveTrip(raw: unknown): Trip | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw['id'] !== 'string' ||
    typeof raw['name'] !== 'string' ||
    raw['name'].trim().length === 0 ||
    !Array.isArray(raw['stops'])
  ) {
    return null;
  }

  const stops = reviveStops(raw['stops']);
  const validStopIds = new Set(stops.map(s => s.id));
  const legs = reviveLegs(raw['legs'], validStopIds);
  const revivedUnassigned =
    stops.length === 0 ? reviveStopDays(raw['unassignedDays']) : [];

  const status = raw['status'] === 'past' ? 'past' : 'planned';
  const rawBudget = isRecord(raw['budget']) ? raw['budget'] : undefined;
  const budgetTotal =
    typeof rawBudget?.['total'] === 'number' &&
    Number.isFinite(rawBudget['total'])
      ? Math.max(0, rawBudget['total'])
      : 0;
  const budgetCurrency =
    normalizeCurrencyCode(rawBudget?.['currency']) ?? DEFAULT_CURRENCY;
  const rawTravelers = rawBudget?.['travelers'];
  const budgetTravelers =
    typeof rawTravelers === 'number' && Number.isFinite(rawTravelers)
      ? Math.min(99, Math.max(1, Math.trunc(rawTravelers)))
      : 1;

  return {
    id: raw['id'],
    name: raw['name'].trim(),
    description: typeof raw['description'] === 'string' ? raw['description'] : '',
    status,
    startDate: reviveOptionalString(raw['startDate']),
    endDate: reviveOptionalString(raw['endDate']),
    createdAt:
      typeof raw['createdAt'] === 'string' ? raw['createdAt'] : undefined,
    updatedAt:
      typeof raw['updatedAt'] === 'string' ? raw['updatedAt'] : undefined,
    color: typeof raw['color'] === 'string' ? raw['color'] : '#2563eb',
    stops,
    legs,
    unassignedDays: revivedUnassigned.length > 0 ? revivedUnassigned : undefined,
    notes: typeof raw['notes'] === 'string' ? raw['notes'] : '',
    links: reviveLinks(raw['links']),
    photos: revivePhotos(raw['photos']),
    packingList: revivePackingList(raw['packingList']),
    budget: {
      total: budgetTotal,
      expenses: reviveExpenses(rawBudget?.['expenses']),
      currency: budgetCurrency,
      travelers: budgetTravelers,
    },
    documents: reviveDocuments(raw['documents']),
  };
}

export function reviveVisitedAt(
  raw: unknown,
  visited: boolean,
): string | undefined {
  if (!visited) return undefined;
  const trimmed = reviveOptionalString(raw);
  if (!trimmed || !YMD_DATE_RE.test(trimmed)) return undefined;
  return parseLocalDate(trimmed) ? trimmed : undefined;
}

export function reviveBucketList(
  raw: unknown,
  validTripIds?: ReadonlySet<string>,
): BucketList | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw['id'] !== 'string' ||
    typeof raw['name'] !== 'string' ||
    raw['name'].trim().length === 0
  ) {
    return null;
  }

  const rawItems = Array.isArray(raw['items']) ? raw['items'] : [];
  const items: BucketListItem[] = rawItems
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['name'] === 'string' &&
        item['name'].trim().length > 0 &&
        typeof item['lat'] === 'number' &&
        Number.isFinite(item['lat']) &&
        typeof item['lng'] === 'number' &&
        Number.isFinite(item['lng']),
    )
    .map(item => {
      const parsedDate = item['addedAt']
        ? new Date(item['addedAt'] as string | number | Date)
        : new Date();
      const visited = Boolean(item['visited']);
      const rawCategory = item['category'];
      const category =
        typeof rawCategory === 'string' &&
        VALID_ACTIVITY_CATEGORIES.has(rawCategory as ActivityCategory)
          ? (rawCategory as ActivityCategory)
          : undefined;
      const rawPriority = item['priority'];
      const priority =
        typeof rawPriority === 'string' &&
        VALID_BUCKET_PRIORITIES.has(rawPriority as BucketPriority)
          ? (rawPriority as BucketPriority)
          : undefined;
      const rawCountryCode = reviveOptionalString(item['countryCode']);
      const rawLinkedTripId = reviveOptionalString(item['linkedTripId']);
      const linkedTripId =
        rawLinkedTripId && (!validTripIds || validTripIds.has(rawLinkedTripId))
          ? rawLinkedTripId
          : undefined;
      return {
        id: item['id'] as string,
        name: (item['name'] as string).trim(),
        lat: item['lat'] as number,
        lng: item['lng'] as number,
        addedAt: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
        visited,
        visitedAt: reviveVisitedAt(item['visitedAt'], visited),
        notes: reviveOptionalString(item['notes']),
        category,
        countryCode: rawCountryCode?.toUpperCase(),
        countryName: reviveOptionalString(item['countryName']),
        priority,
        bestSeason: reviveOptionalString(item['bestSeason']),
        url:
          typeof item['url'] === 'string'
            ? sanitizeHttpUrl(item['url'])
            : undefined,
        linkedTripId,
      };
    });

  return {
    id: raw['id'],
    name: raw['name'].trim(),
    color: typeof raw['color'] === 'string' ? raw['color'] : '#d97706',
    description: reviveOptionalString(raw['description']),
    items,
  };
}

export function pruneDanglingBucketTripLinks(
  lists: BucketList[],
  validTripIds: ReadonlySet<string>,
): {lists: BucketList[]; changed: boolean} {
  let changed = false;
  const nextLists = lists.map(list => {
    let listChanged = false;
    const nextItems = list.items.map(item => {
      if (item.linkedTripId && !validTripIds.has(item.linkedTripId)) {
        listChanged = true;
        changed = true;
        return {...item, linkedTripId: undefined};
      }
      return item;
    });
    return listChanged ? {...list, items: nextItems} : list;
  });
  return {lists: changed ? nextLists : lists, changed};
}

export function parseTripImportPayload(rawJson: string): ParsedTripImportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {ok: false, reason: 'invalidJson'};
  }

  if (!isRecord(parsed)) {
    return {ok: false, reason: 'mustBeObject'};
  }

  if (
    !Array.isArray(parsed['trips']) ||
    !Array.isArray(parsed['bucketLists'])
  ) {
    return {ok: false, reason: 'missingArrays'};
  }

  if (
    (parsed['version'] !== undefined && parsed['version'] !== 3) ||
    (parsed['schemaVersion'] !== undefined && parsed['schemaVersion'] !== 3)
  ) {
    return {ok: false, reason: 'noValidTrips'};
  }

  const trips = parsed['trips']
    .map(reviveTrip)
    .filter((t): t is Trip => t !== null);
  const bucketLists = parsed['bucketLists']
    .map(raw => reviveBucketList(raw))
    .filter((b): b is BucketList => b !== null);

  if (parsed['trips'].length > 0 && trips.length === 0) {
    return {ok: false, reason: 'noValidTrips'};
  }

  return {ok: true, trips, bucketLists};
}
