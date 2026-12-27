export type TripStatus = 'past' | 'planned';

export type TripSortOption = 'soonest' | 'updated' | 'newest' | 'name';

export type PackingPresetId = 'none' | 'city' | 'beach' | 'international';

export type TransportMode = 'flight' | 'train' | 'drive' | 'ferry' | 'walk';

export type ActivityCategory =
  | 'sight'
  | 'food'
  | 'lodging'
  | 'transit'
  | 'activity'
  | 'note';

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

export interface ItineraryActivity {
  id: string;
  title: string;
  category: ActivityCategory;
  time?: string; // HH:MM optional
  durationMinutes?: number; // positive integer, optional (e.g., 90)
  notes?: string;
  place?: GeoPoint; // exact venue pin on map
  documentId?: string; // optional link to TripDocument.id
  expenseId?: string; // optional link to Expense.id
}

export interface StopDay {
  id: string;
  title?: string; // optional day theme e.g. "Asakusa & Shibuya"
  activities: ItineraryActivity[];
}

export interface TripStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  countryCode?: string;
  countryName?: string;
  stay?: GeoPoint; // optional hotel / base-camp pin
  days: StopDay[]; // ordered trip days spent at this stop
  ideas: ItineraryActivity[]; // unscheduled saved places/ideas for this stop
}

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode?: TransportMode;
  departureTime?: string; // HH:MM optional
  durationMinutes?: number; // optional manual duration override (minutes)
  carrier?: string; // e.g., "Shinkansen Nozomi 21", "Eurostar 9014"
  notes?: string;
  documentId?: string; // optional link to TripDocument.id
  expenseId?: string; // optional link to Expense.id
}

export type ActivityContainer =
  | {kind: 'day'; dayId: string}
  | {kind: 'ideas'; stopId: string};

export interface TripLink {
  id: string;
  title: string;
  url: string;
}

export interface TripPhoto {
  id: string;
  url?: string;
  mediaId?: string;
  mimeType?: string;
  sizeBytes?: number;
  caption?: string;
}

export interface Trip {
  id: string;
  name: string;
  description: string;
  status: TripStatus;
  startDate?: string; // YYYY-MM-DD optional; drives derived calendar dates
  endDate?: string; // fallback end date only when totalDays === 0; otherwise derived
  createdAt?: string;
  updatedAt?: string;
  color: string; // Hex color for map lines/pins
  stops: TripStop[]; // array index IS route order
  legs: RouteLeg[]; // legs between adjacent stops
  unassignedDays?: StopDay[]; // used only when stops.length === 0
  notes: string;
  links: TripLink[];
  photos: TripPhoto[];
  packingList: PackingItem[];
  budget: TripBudget;
  documents: TripDocument[];
}

export interface PackingItem {
  id: string;
  name: string;
  packed: boolean;
  category: string;
}

export const SUPPORTED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'CNY',
  'CAD',
  'AUD',
  'CHF',
  'KRW',
  'SGD',
  'HKD',
  'THB',
  'MXN',
  'NZD',
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const DEFAULT_CURRENCY: CurrencyCode = 'USD';

export type ExpenseCategory = 'Accommodation' | 'Food' | 'Transport' | 'Activities' | 'Other';

export interface Expense {
  id: string;
  amount: number;
  category: ExpenseCategory;
  description: string;
  date: string;
  currency?: string;
  exchangeRate?: number;
}

export interface TripBudget {
  total: number;
  expenses: Expense[];
  currency?: string;
  travelers?: number;
}

export type DocumentType =
  | 'Flight'
  | 'Train'
  | 'Hotel'
  | 'Car Rental'
  | 'Tour'
  | 'Visa'
  | 'Insurance'
  | 'Other';

export interface TripDocument {
  id: string;
  type: DocumentType;
  title: string;
  referenceNumber?: string;
  url?: string;
  notes?: string;
  mediaId?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface BucketListItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  addedAt: Date;
  visited?: boolean;
  notes?: string;
}

export interface BucketList {
  id: string;
  name: string;
  color: string;
  items: BucketListItem[];
}
