import {
  BucketList,
  BucketListItem,
  DEFAULT_CURRENCY,
  DocumentType,
  Expense,
  ExpenseCategory,
  ItineraryActivity,
  ItineraryDay,
  Location,
  PackingItem,
  TransportMode,
  Trip,
  TripDocument,
  TripLink,
  TripPhoto,
} from '../models/trip.model';
import {sanitizeHttpUrl} from './sanitize.utils';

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

const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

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

export function normalizeLocations(locations: Location[]): Location[] {
  return [...locations]
    .sort((a, b) => a.order - b.order)
    .map((loc, index) => ({...loc, order: index}));
}

export function compareActivitiesByTime(
  a: ItineraryActivity,
  b: ItineraryActivity,
): number {
  const aTime = a.time?.trim() || '';
  const bTime = b.time?.trim() || '';
  if (aTime && bTime) return aTime.localeCompare(bTime);
  if (aTime) return -1;
  if (bTime) return 1;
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

function reviveLocations(raw: unknown): Location[] {
  if (!Array.isArray(raw)) return [];
  const locations = raw
    .filter(isRecord)
    .filter(
      loc =>
        typeof loc['id'] === 'string' &&
        typeof loc['name'] === 'string' &&
        loc['name'].trim().length > 0 &&
        typeof loc['lat'] === 'number' &&
        Number.isFinite(loc['lat']) &&
        typeof loc['lng'] === 'number' &&
        Number.isFinite(loc['lng']),
    )
    .map((loc, idx) => {
      const rawMode = loc['transportMode'];
      const transportMode =
        typeof rawMode === 'string' &&
        VALID_TRANSPORT_MODES.has(rawMode as TransportMode)
          ? (rawMode as TransportMode)
          : undefined;
      return {
        id: loc['id'] as string,
        name: (loc['name'] as string).trim(),
        lat: loc['lat'] as number,
        lng: loc['lng'] as number,
        order: typeof loc['order'] === 'number' ? loc['order'] : idx,
        countryCode:
          typeof loc['countryCode'] === 'string' && loc['countryCode'].trim()
            ? loc['countryCode'].trim().toUpperCase()
            : undefined,
        countryName:
          typeof loc['countryName'] === 'string' && loc['countryName'].trim()
            ? loc['countryName'].trim()
            : undefined,
        arrivalDate:
          typeof loc['arrivalDate'] === 'string' && loc['arrivalDate'].trim()
            ? loc['arrivalDate'].trim()
            : undefined,
        departureDate:
          typeof loc['departureDate'] === 'string' &&
          loc['departureDate'].trim()
            ? loc['departureDate'].trim()
            : undefined,
        transportMode,
      };
    });
  return normalizeLocations(locations);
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
    const mediaId =
      typeof item['mediaId'] === 'string' && item['mediaId'].trim()
        ? item['mediaId'].trim()
        : undefined;
    if (!url && !mediaId) continue;

    const mimeType =
      typeof item['mimeType'] === 'string' && item['mimeType'].trim()
        ? item['mimeType'].trim()
        : undefined;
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
      caption:
        typeof item['caption'] === 'string' && item['caption'].trim()
          ? item['caption'].trim()
          : undefined,
    });
  }
  return photos;
}

function reviveActivities(raw: unknown): ItineraryActivity[] {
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
      const rawLat = item['lat'];
      const rawLng = item['lng'];
      const hasValidCoords =
        typeof rawLat === 'number' &&
        Number.isFinite(rawLat) &&
        rawLat >= -90 &&
        rawLat <= 90 &&
        typeof rawLng === 'number' &&
        Number.isFinite(rawLng) &&
        rawLng >= -180 &&
        rawLng <= 180;
      return {
        id: item['id'] as string,
        title: (item['title'] as string).trim(),
        time:
          typeof item['time'] === 'string' && item['time'].trim()
            ? item['time'].trim()
            : undefined,
        description:
          typeof item['description'] === 'string' && item['description'].trim()
            ? item['description'].trim()
            : undefined,
        locationId:
          typeof item['locationId'] === 'string' && item['locationId'].trim()
            ? item['locationId'].trim()
            : undefined,
        placeName:
          typeof item['placeName'] === 'string' && item['placeName'].trim()
            ? item['placeName'].trim()
            : undefined,
        lat: hasValidCoords ? rawLat : undefined,
        lng: hasValidCoords ? rawLng : undefined,
      };
    })
    .sort(compareActivitiesByTime);
}

function reviveItinerary(raw: unknown): ItineraryDay[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      day =>
        typeof day['id'] === 'string' &&
        typeof day['date'] === 'string' &&
        day['date'].trim().length > 0,
    )
    .map(day => ({
      id: day['id'] as string,
      date: (day['date'] as string).trim(),
      activities: reviveActivities(day['activities']),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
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
      category:
        typeof item['category'] === 'string' && item['category'].trim()
          ? item['category'].trim()
          : 'Other',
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
        date:
          typeof item['date'] === 'string' && item['date'].trim()
            ? item['date'].trim()
            : new Date().toISOString(),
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
      const mediaId =
        typeof item['mediaId'] === 'string' && item['mediaId'].trim()
          ? item['mediaId'].trim()
          : undefined;
      const fileName =
        typeof item['fileName'] === 'string' && item['fileName'].trim()
          ? item['fileName'].trim()
          : undefined;
      const mimeType =
        typeof item['mimeType'] === 'string' && item['mimeType'].trim()
          ? item['mimeType'].trim()
          : undefined;
      const rawSize = item['sizeBytes'];
      const sizeBytes =
        typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0
          ? rawSize
          : undefined;
      return {
        id: item['id'] as string,
        type: VALID_DOCUMENT_TYPES.has(docType) ? docType : 'Other',
        title: (item['title'] as string).trim(),
        referenceNumber:
          typeof item['referenceNumber'] === 'string' &&
          item['referenceNumber'].trim()
            ? item['referenceNumber'].trim()
            : undefined,
        url:
          typeof item['url'] === 'string'
            ? sanitizeHttpUrl(item['url'])
            : undefined,
        notes:
          typeof item['notes'] === 'string' && item['notes'].trim()
            ? item['notes'].trim()
            : undefined,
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
    raw['name'].trim().length === 0
  ) {
    return null;
  }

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
    startDate:
      typeof raw['startDate'] === 'string' && raw['startDate'].trim()
        ? raw['startDate'].trim()
        : undefined,
    endDate:
      typeof raw['endDate'] === 'string' && raw['endDate'].trim()
        ? raw['endDate'].trim()
        : undefined,
    createdAt:
      typeof raw['createdAt'] === 'string' ? raw['createdAt'] : undefined,
    updatedAt:
      typeof raw['updatedAt'] === 'string' ? raw['updatedAt'] : undefined,
    color: typeof raw['color'] === 'string' ? raw['color'] : '#2563eb',
    locations: reviveLocations(raw['locations']),
    notes: typeof raw['notes'] === 'string' ? raw['notes'] : '',
    links: reviveLinks(raw['links']),
    photos: revivePhotos(raw['photos']),
    itinerary: reviveItinerary(raw['itinerary']),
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

export function reviveBucketList(raw: unknown): BucketList | null {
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
      return {
        id: item['id'] as string,
        name: (item['name'] as string).trim(),
        lat: item['lat'] as number,
        lng: item['lng'] as number,
        addedAt: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
        visited: Boolean(item['visited']),
        notes:
          typeof item['notes'] === 'string' && item['notes'].trim()
            ? item['notes'].trim()
            : undefined,
      };
    });

  return {
    id: raw['id'],
    name: raw['name'].trim(),
    color: typeof raw['color'] === 'string' ? raw['color'] : '#d97706',
    items,
  };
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

  const trips = parsed['trips']
    .map(reviveTrip)
    .filter((t): t is Trip => t !== null);
  const bucketLists = parsed['bucketLists']
    .map(reviveBucketList)
    .filter((b): b is BucketList => b !== null);

  if (parsed['trips'].length > 0 && trips.length === 0) {
    return {ok: false, reason: 'noValidTrips'};
  }

  return {ok: true, trips, bucketLists};
}
