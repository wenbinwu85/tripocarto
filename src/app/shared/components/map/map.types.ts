import type * as MapLibreGL from 'maplibre-gl';
import {BucketList, Trip} from '../../../core/models/trip.model';
import {TranslationKey} from '../../../core/i18n/en';

export type BasemapStyle =
  | 'bright'
  | 'liberty'
  | 'positron'
  | 'dark'
  | 'satellite';

export interface MapFitPadding {
  topLeft: [number, number];
  bottomRight: [number, number];
}

export interface FocusedCoordinate {
  lat: number;
  lng: number;
  seq: number;
  zoom?: number;
}

export interface DraftPin {
  lat: number;
  lng: number;
  label?: string;
}

export interface ActivityMarkerSelectEvent {
  containerKind: 'day' | 'ideas';
  containerId: string;
  activityId: string;
}

export interface BucketItemRef {
  listId: string;
  itemId: string;
}

export interface BucketItemPromoteEvent {
  listId: string;
  itemId: string;
  action: 'new-trip' | 'add-stop' | 'add-idea';
  stopId?: string;
}

export interface BucketPopupOptions {
  inTripDetailMode: boolean;
  linkedTripName?: string;
  nearestStopId?: string;
  nearestStopName?: string;
}

export interface RouteLineFeature {
  type: 'Feature';
  properties: {
    tripId: string;
    color: string;
    styleKind: 'solid' | 'planned' | 'flight';
    focused: boolean;
    dimmed: boolean;
  };
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

export interface RouteFeatureCollection {
  type: 'FeatureCollection';
  features: RouteLineFeature[];
}

export const MAP_STYLE_STORAGE_KEY = 'tripocarto_map_style_v1';
export const ROUTES_SOURCE_ID = 'tripocarto-trip-routes';
export const ROUTES_SOLID_LAYER_ID = 'tripocarto-routes-solid';
export const ROUTES_PLANNED_LAYER_ID = 'tripocarto-routes-planned';
export const ROUTES_FLIGHT_LAYER_ID = 'tripocarto-routes-flight';
export const ACTIVITY_CONNECTORS_SOURCE_ID = 'tripocarto-activity-connectors';
export const ACTIVITY_SPOKES_LAYER_ID = 'tripocarto-activity-spokes';
export const ACTIVITY_CHAIN_CASING_LAYER_ID = 'tripocarto-activity-chain-casing';
export const ACTIVITY_CHAIN_LAYER_ID = 'tripocarto-activity-chain';
export const COUNTRIES_SOURCE_ID = 'tripocarto-countries-source';
export const COUNTRIES_FILL_LAYER_ID = 'tripocarto-countries-fill';
export const COUNTRIES_OUTLINE_LAYER_ID = 'tripocarto-countries-outline';
export const MAPLIBRE_CSS_LINK_ID = 'maplibre-gl-css';
export const MAX_UNCACHED_LEGS_PER_SYNC = 6;
export const GEODESIC_THRESHOLD_KM = 200;
export const DAY_PATH_WALK_MAX_KM = 3;
export const DAY_PATH_DRIVE_MAX_KM = 120;
export const DEFAULT_STOP_FOCUS_ZOOM = 13;

const ESRI_ATTRIBUTION =
  'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors';

export const BASEMAP_OPTIONS: {id: BasemapStyle; labelKey: TranslationKey}[] = [
  {id: 'bright', labelKey: 'map.styleBright'},
  {id: 'liberty', labelKey: 'map.styleLiberty'},
  {id: 'positron', labelKey: 'map.stylePositron'},
  {id: 'dark', labelKey: 'map.styleDark'},
  {id: 'satellite', labelKey: 'map.styleSatellite'},
];

export const SATELLITE_STYLE: MapLibreGL.StyleSpecification = {
  version: 8,
  sources: {
    'esri-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: ESRI_ATTRIBUTION,
    },
    'esri-labels': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
    },
  },
  layers: [
    {
      id: 'esri-imagery-layer',
      type: 'raster',
      source: 'esri-imagery',
    },
    {
      id: 'esri-labels-layer',
      type: 'raster',
      source: 'esri-labels',
    },
  ],
};

export function isBasemapStyle(value: string | null): value is BasemapStyle {
  return (
    value === 'bright' ||
    value === 'liberty' ||
    value === 'positron' ||
    value === 'dark' ||
    value === 'satellite'
  );
}

export function formatCoord(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lng).toFixed(2)}°${lngDir}`;
}

export function getBasemapStyleSpec(
  style: BasemapStyle,
): string | MapLibreGL.StyleSpecification {
  switch (style) {
    case 'liberty':
      return 'https://tiles.openfreemap.org/styles/liberty';
    case 'positron':
      return 'https://tiles.openfreemap.org/styles/positron';
    case 'dark':
      return 'https://tiles.openfreemap.org/styles/dark';
    case 'satellite':
      return SATELLITE_STYLE;
    case 'bright':
    default:
      return 'https://tiles.openfreemap.org/styles/bright';
  }
}

export function clampMapPadding(
  padding: MapFitPadding,
  width: number,
  height: number,
): MapLibreGL.PaddingOptions {
  const safeWidth = width || 1280;
  const safeHeight = height || 800;
  const maxHorizontal = Math.max(40, safeWidth - 160);
  const maxVertical = Math.max(40, safeHeight - 160);

  let left = Math.max(20, padding.topLeft[0]);
  let right = Math.max(20, padding.bottomRight[0]);
  if (left + right > maxHorizontal) {
    const scale = maxHorizontal / (left + right);
    left = Math.round(left * scale);
    right = Math.round(right * scale);
  }

  let top = Math.max(20, padding.topLeft[1]);
  let bottom = Math.max(20, padding.bottomRight[1]);
  if (top + bottom > maxVertical) {
    const scale = maxVertical / (top + bottom);
    top = Math.round(top * scale);
    bottom = Math.round(bottom * scale);
  }

  return {top, bottom, left, right};
}

export function buildLocationsSignature(
  trips: Trip[],
  bucketLists: BucketList[],
): string {
  const tripPart = trips
    .map(trip => {
      const stopsPart = trip.stops
        .map((stop, index) => {
          const stayPart = stop.stay
            ? `~${stop.stay.lat},${stop.stay.lng}`
            : '';
          return `${stop.id}@${stop.lat},${stop.lng}#${index}${stayPart}`;
        })
        .join(';');
      const legsPart = trip.legs
        .map(leg => `${leg.fromStopId}>${leg.toStopId}:${leg.mode ?? ''}`)
        .join(';');
      return `${trip.id}:${stopsPart}[${legsPart}]`;
    })
    .join('|');
  const bucketPart = bucketLists
    .map(
      list =>
        `${list.id}(${list.color}):` +
        list.items
          .map(
            item =>
              `${item.id}@${item.lat},${item.lng}:${item.visited ? 1 : 0}:${item.priority ?? 'normal'}`,
          )
          .join(';'),
    )
    .join('|');
  return `${tripPart}||${bucketPart}`;
}

export function buildCameraStopsSignature(
  trips: Trip[],
  bucketLists: BucketList[],
): string {
  const tripPart = trips
    .map(trip => {
      const stopsPart = trip.stops
        .map((stop, index) => `${stop.id}@${stop.lat},${stop.lng}#${index}`)
        .join(';');
      return `${trip.id}:${stopsPart}`;
    })
    .join('|');
  const bucketPart =
    trips.length === 0
      ? bucketLists
          .map(
            list =>
              `${list.id}:` +
              list.items
                .map(item => `${item.id}@${item.lat},${item.lng}`)
                .join(';'),
          )
          .join('|')
      : '';
  return `${tripPart}||${bucketPart}`;
}
