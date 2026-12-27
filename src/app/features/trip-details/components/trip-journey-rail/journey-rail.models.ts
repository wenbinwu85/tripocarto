import {CdkDrag} from '@angular/cdk/drag-drop';
import {TranslationKey} from '../../../../core/i18n/en';
import {
  ActivityCategory,
  GeoPoint,
  TransportMode,
} from '../../../../core/models/trip.model';
import {GeocodingResult} from '../../../../core/services/geocoding.service';

export type PinTargetRequest =
  | {kind: 'activity'; dayId: string; editingActivityId?: string}
  | {kind: 'hotel'; stopId: string};

export interface CapturedPinEvent {
  target: PinTargetRequest;
  place: {name: string; lat: number; lng: number};
  suggestedCategory?: ActivityCategory;
  seq: number;
}

export interface OpenQuickAddRequest {
  dayId: string;
  seq: number;
}

export interface OpenLegRequest {
  fromStopId: string;
  toStopId: string;
  seq: number;
}

export interface LegPairRef {
  fromStopId: string;
  toStopId: string;
}

export interface DragItemData {
  dragKind: 'activity' | 'stop';
}

export interface ActivityCategoryOption {
  readonly id: ActivityCategory;
  readonly icon: string;
  readonly labelKey: TranslationKey;
  readonly activeClass: string;
  readonly badgeClass: string;
}

export interface TransportModeOption {
  readonly id: TransportMode | null;
  readonly icon: string;
  readonly labelKey: TranslationKey;
}

export const MIN_STOP_DAYS = 0;
export const MAX_STOP_DAYS = 31;
export const DEFAULT_INITIAL_STOP_DAYS = 2;
export const DURATION_PRESETS = [30, 60, 90, 120, 180] as const;

export const INTRA_DAY_MIN_DISTANCE_KM = 0.05;
export const INTRA_DAY_WALK_MAX_KM = 3;
export const INTRA_DAY_MAX_HOP_KM = 40;

export const ACTIVITY_CATEGORY_OPTIONS: readonly ActivityCategoryOption[] = [
  {
    id: 'sight',
    icon: 'photo_camera',
    labelKey: 'activityCat.sight',
    activeClass:
      'border-[#d95d39]/40 bg-[#d95d39]/12 text-[#b84323] dark:border-[#f28564]/50 dark:bg-[#e06a46]/20 dark:text-[#f28564]',
    badgeClass:
      'bg-[#d95d39]/12 text-[#b84323] dark:bg-[#e06a46]/20 dark:text-[#f28564]',
  },
  {
    id: 'food',
    icon: 'restaurant',
    labelKey: 'activityCat.food',
    activeClass:
      'border-amber-600/40 bg-amber-500/12 text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/18 dark:text-amber-300',
    badgeClass:
      'bg-amber-500/12 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
  },
  {
    id: 'lodging',
    icon: 'hotel',
    labelKey: 'activityCat.lodging',
    activeClass:
      'border-indigo-600/40 bg-indigo-500/12 text-indigo-800 dark:border-indigo-400/50 dark:bg-indigo-400/18 dark:text-indigo-300',
    badgeClass:
      'bg-indigo-500/12 text-indigo-800 dark:bg-indigo-400/18 dark:text-indigo-300',
  },
  {
    id: 'transit',
    icon: 'directions_transit',
    labelKey: 'activityCat.transit',
    activeClass:
      'border-sky-600/40 bg-sky-500/12 text-sky-800 dark:border-sky-400/50 dark:bg-sky-400/18 dark:text-sky-300',
    badgeClass:
      'bg-sky-500/12 text-sky-800 dark:bg-sky-400/18 dark:text-sky-300',
  },
  {
    id: 'activity',
    icon: 'local_activity',
    labelKey: 'activityCat.activity',
    activeClass:
      'border-teal-600/40 bg-teal-500/12 text-teal-800 dark:border-teal-400/50 dark:bg-teal-400/18 dark:text-teal-300',
    badgeClass:
      'bg-teal-500/12 text-teal-800 dark:bg-teal-400/18 dark:text-teal-300',
  },
  {
    id: 'note',
    icon: 'sticky_note_2',
    labelKey: 'activityCat.note',
    activeClass:
      'border-slate-500/40 bg-slate-500/12 text-slate-800 dark:border-slate-400/45 dark:bg-slate-400/18 dark:text-slate-200',
    badgeClass:
      'bg-slate-500/12 text-slate-700 dark:bg-slate-400/18 dark:text-slate-300',
  },
];

export const TRANSPORT_MODE_OPTIONS: readonly TransportModeOption[] = [
  {id: 'flight', icon: 'flight', labelKey: 'transport.flight'},
  {id: 'train', icon: 'train', labelKey: 'transport.train'},
  {id: 'drive', icon: 'directions_car', labelKey: 'transport.drive'},
  {id: 'ferry', icon: 'directions_boat', labelKey: 'transport.ferry'},
  {id: 'walk', icon: 'directions_walk', labelKey: 'transport.walk'},
  {id: null, icon: 'block', labelKey: 'transport.none'},
];

const CATEGORY_MAP = new Map<ActivityCategory, ActivityCategoryOption>(
  ACTIVITY_CATEGORY_OPTIONS.map(opt => [opt.id, opt]),
);

export function getCategoryOption(
  category: ActivityCategory,
): ActivityCategoryOption {
  return CATEGORY_MAP.get(category) ?? ACTIVITY_CATEGORY_OPTIONS[4];
}

export function getTransportIcon(mode?: TransportMode): string {
  switch (mode) {
    case 'flight':
      return 'flight';
    case 'train':
      return 'train';
    case 'drive':
      return 'directions_car';
    case 'ferry':
      return 'directions_boat';
    case 'walk':
      return 'directions_walk';
    default:
      return 'moving';
  }
}

export function isValidGeoPoint(place?: GeoPoint): place is GeoPoint {
  return Boolean(
    place &&
      place.name.trim().length > 0 &&
      Number.isFinite(place.lat) &&
      place.lat >= -90 &&
      place.lat <= 90 &&
      Number.isFinite(place.lng) &&
      place.lng >= -180 &&
      place.lng <= 180,
  );
}

/**
 * Estimates intra-day hop mode and duration using Haversine distance.
 * Returns null for tiny (< 50 m) or inter-city (> 40 km) jumps.
 */
export function estimateIntraDayHop(
  distanceKm: number,
): {mode: 'walk' | 'drive'; durationMinutes: number} | null {
  if (
    !Number.isFinite(distanceKm) ||
    distanceKm <= INTRA_DAY_MIN_DISTANCE_KM ||
    distanceKm > INTRA_DAY_MAX_HOP_KM
  ) {
    return null;
  }
  if (distanceKm <= INTRA_DAY_WALK_MAX_KM) {
    return {
      mode: 'walk',
      durationMinutes: Math.max(1, Math.round(((distanceKm * 1.25) / 4.8) * 60)),
    };
  }
  return {
    mode: 'drive',
    durationMinutes: Math.max(1, Math.round(((distanceKm * 1.3) / 35) * 60)),
  };
}

export function formatGeocodingSubtitle(result: GeocodingResult): string {
  const parts = [result.admin1, result.country].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  if (parts.length > 0) {
    return parts.join(', ');
  }
  const prefix = `${result.name}, `;
  if (result.displayName.startsWith(prefix)) {
    return result.displayName.slice(prefix.length);
  }
  return result.displayName !== result.name ? result.displayName : '';
}

export function onlyActivityDragPredicate(drag: CdkDrag<unknown>): boolean {
  const data = drag.data as Partial<DragItemData> | undefined;
  return data?.dragKind === 'activity';
}

export function onlyStopDragPredicate(drag: CdkDrag<unknown>): boolean {
  const data = drag.data as Partial<DragItemData> | undefined;
  return data?.dragKind === 'stop';
}
