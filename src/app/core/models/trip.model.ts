export type TripStatus = 'past' | 'planned';

export type TripSortOption = 'soonest' | 'updated' | 'newest' | 'name';

export type PackingPresetId = 'none' | 'city' | 'beach' | 'international';

export type TransportMode = 'flight' | 'train' | 'drive' | 'ferry' | 'walk';

export interface Location {
  id: string;
  name: string;
  lat: number;
  lng: number;
  order: number;
  countryCode?: string;
  countryName?: string;
  arrivalDate?: string;
  departureDate?: string;
  transportMode?: TransportMode;
}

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
  startDate?: string;
  endDate?: string;
  createdAt?: string;
  updatedAt?: string;
  locations: Location[];
  notes: string;
  links: TripLink[];
  photos: TripPhoto[];
  color: string; // Hex color for map lines/pins
  itinerary?: ItineraryDay[];
  packingList?: PackingItem[];
  budget?: TripBudget;
  documents?: TripDocument[];
}

export type ActivityCategory =
  | 'sight'
  | 'food'
  | 'lodging'
  | 'transit'
  | 'activity'
  | 'note';

export interface ItineraryActivity {
  id: string;
  time?: string;
  title: string;
  description?: string;
  locationId?: string;
  placeName?: string;
  lat?: number;
  lng?: number;
}

export interface ItineraryDay {
  id: string;
  date: string;
  activities: ItineraryActivity[];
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
