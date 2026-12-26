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
import {AppLocale} from '../i18n/en';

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

export function createDefaultTrips(locale: AppLocale = 'en'): Trip[] {
  if (locale === 'zh-CN') {
    return [
      {
        id: '1',
        name: '2023 欧洲之行',
        description: '背包穿越西欧经典城市',
        status: 'past',
        startDate: '2023-06-01',
        endDate: '2023-06-30',
        createdAt: '2023-05-01T10:00:00.000Z',
        updatedAt: '2023-07-02T14:30:00.000Z',
        color: '#2563eb',
        locations: [
          {
            id: 'l1',
            name: '伦敦，英国',
            lat: 51.5074,
            lng: -0.1278,
            order: 0,
            countryCode: 'GB',
            countryName: '英国',
          },
          {
            id: 'l2',
            name: '巴黎，法国',
            lat: 48.8566,
            lng: 2.3522,
            order: 1,
            countryCode: 'FR',
            countryName: '法国',
            transportMode: 'train',
          },
          {
            id: 'l3',
            name: '罗马，意大利',
            lat: 41.9028,
            lng: 12.4964,
            order: 2,
            countryCode: 'IT',
            countryName: '意大利',
            transportMode: 'train',
          },
        ],
        notes: '难忘的旅程！罗马的披萨最棒。',
        links: [
          {id: 'link1', title: '欧洲铁路通票', url: 'https://www.eurail.com'},
        ],
        photos: [
          {
            id: 'p1',
            url: 'https://picsum.photos/seed/paris/800/600',
            caption: '埃菲尔铁塔',
          },
        ],
        itinerary: [],
        packingList: [],
        budget: {
          total: 5000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
        documents: [],
      },
      {
        id: '2',
        name: '日本漫游计划',
        description: '探索东京与京都的四季风物',
        status: 'planned',
        startDate: '2027-04-10',
        endDate: '2027-04-24',
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-20T09:15:00.000Z',
        color: '#d95d39',
        locations: [
          {
            id: 'l4',
            name: '东京，日本',
            lat: 35.6762,
            lng: 139.6503,
            order: 0,
            countryCode: 'JP',
            countryName: '日本',
          },
          {
            id: 'l5',
            name: '京都，日本',
            lat: 35.0116,
            lng: 135.7681,
            order: 1,
            countryCode: 'JP',
            countryName: '日本',
            transportMode: 'train',
          },
        ],
        notes: '记得提前预订新干线车票。',
        links: [],
        photos: [],
        itinerary: [],
        packingList: [],
        budget: {
          total: 4000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
        documents: [],
      },
    ];
  }

  return [
    {
      id: '1',
      name: 'Euro Trip 2023',
      description: 'Backpacking across Western Europe',
      status: 'past',
      startDate: '2023-06-01',
      endDate: '2023-06-30',
      createdAt: '2023-05-01T10:00:00.000Z',
      updatedAt: '2023-07-02T14:30:00.000Z',
      color: '#2563eb',
      locations: [
        {
          id: 'l1',
          name: 'London, UK',
          lat: 51.5074,
          lng: -0.1278,
          order: 0,
          countryCode: 'GB',
          countryName: 'United Kingdom',
        },
        {
          id: 'l2',
          name: 'Paris, France',
          lat: 48.8566,
          lng: 2.3522,
          order: 1,
          countryCode: 'FR',
          countryName: 'France',
          transportMode: 'train',
        },
        {
          id: 'l3',
          name: 'Rome, Italy',
          lat: 41.9028,
          lng: 12.4964,
          order: 2,
          countryCode: 'IT',
          countryName: 'Italy',
          transportMode: 'train',
        },
      ],
      notes: 'Amazing trip! Best pizza in Rome.',
      links: [
        {id: 'link1', title: 'Eurail Pass', url: 'https://www.eurail.com'},
      ],
      photos: [
        {
          id: 'p1',
          url: 'https://picsum.photos/seed/paris/800/600',
          caption: 'Eiffel Tower',
        },
      ],
      itinerary: [],
      packingList: [],
      budget: {
          total: 5000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
      documents: [],
    },
    {
      id: '2',
      name: 'Japan Adventure',
      description: 'Exploring Tokyo and Kyoto',
      status: 'planned',
      startDate: '2027-04-10',
      endDate: '2027-04-24',
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-20T09:15:00.000Z',
      color: '#d95d39',
      locations: [
        {
          id: 'l4',
          name: 'Tokyo, Japan',
          lat: 35.6762,
          lng: 139.6503,
          order: 0,
          countryCode: 'JP',
          countryName: 'Japan',
        },
        {
          id: 'l5',
          name: 'Kyoto, Japan',
          lat: 35.0116,
          lng: 135.7681,
          order: 1,
          countryCode: 'JP',
          countryName: 'Japan',
          transportMode: 'train',
        },
      ],
      notes: 'Need to book Shinkansen tickets.',
      links: [],
      photos: [],
      itinerary: [],
      packingList: [],
      budget: {
          total: 4000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
      documents: [],
    },
  ];
}

export function createDefaultBucketLists(
  locale: AppLocale = 'en',
): BucketList[] {
  if (locale === 'zh-CN') {
    return [
      {
        id: 'bl1',
        name: '心愿目的地',
        color: '#d97706',
        items: [
          {
            id: 'b1',
            name: '马丘比丘，秘鲁',
            lat: -13.1631,
            lng: -72.545,
            addedAt: new Date(),
            visited: false,
          },
          {
            id: 'b2',
            name: '圣托里尼，希腊',
            lat: 36.3932,
            lng: 25.4615,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
      {
        id: 'bl2',
        name: '周末短途游',
        color: '#0d9488',
        items: [
          {
            id: 'b3',
            name: '太浩湖，加州',
            lat: 39.0968,
            lng: -120.0324,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'bl1',
      name: 'Dream Destinations',
      color: '#d97706',
      items: [
        {
          id: 'b1',
          name: 'Machu Picchu, Peru',
          lat: -13.1631,
          lng: -72.545,
          addedAt: new Date(),
          visited: false,
        },
        {
          id: 'b2',
          name: 'Santorini, Greece',
          lat: 36.3932,
          lng: 25.4615,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
    {
      id: 'bl2',
      name: 'Weekend Getaways',
      color: '#0d9488',
      items: [
        {
          id: 'b3',
          name: 'Lake Tahoe, CA',
          lat: 39.0968,
          lng: -120.0324,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
  ];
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
  return raw
    .filter(isRecord)
    .filter(
      item =>
        typeof item['id'] === 'string' &&
        typeof item['title'] === 'string' &&
        typeof item['url'] === 'string',
    )
    .map(item => ({
      id: item['id'] as string,
      title: (item['title'] as string).trim(),
      url: (item['url'] as string).trim(),
    }));
}

function revivePhotos(raw: unknown): TripPhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(item => {
      if (typeof item['id'] !== 'string') return false;
      const hasUrl =
        typeof item['url'] === 'string' && item['url'].trim().length > 0;
      const hasMediaId =
        typeof item['mediaId'] === 'string' &&
        item['mediaId'].trim().length > 0;
      return hasUrl || hasMediaId;
    })
    .map(item => {
      const url =
        typeof item['url'] === 'string' && item['url'].trim()
          ? item['url'].trim()
          : undefined;
      const mediaId =
        typeof item['mediaId'] === 'string' && item['mediaId'].trim()
          ? item['mediaId'].trim()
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
        url,
        mediaId,
        mimeType,
        sizeBytes,
        caption:
          typeof item['caption'] === 'string' && item['caption'].trim()
            ? item['caption'].trim()
            : undefined,
      };
    });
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

const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

function normalizeCurrencyCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase();
  return ISO_CURRENCY_RE.test(upper) ? upper : undefined;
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
          typeof item['url'] === 'string' && item['url'].trim()
            ? item['url'].trim()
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
