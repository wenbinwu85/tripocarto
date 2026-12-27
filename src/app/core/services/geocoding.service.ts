import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, catchError, forkJoin, map, of, switchMap, timeout} from 'rxjs';
import {ActivityCategory} from '../models/trip.model';
import {haversineDistanceKm} from '../utils/geo.utils';
import {I18nService} from './i18n.service';

const HTTP_TIMEOUT_MS = 10_000;
const DEDUPE_DISTANCE_KM = 0.1;
const MAX_SEARCH_ALL_RESULTS = 6;

const CITY_OSM_VALUES = new Set(['city', 'town', 'village']);
const FOOD_AMENITY_VALUES = new Set([
  'restaurant',
  'cafe',
  'bar',
  'pub',
  'fast_food',
  'bakery',
  'ice_cream',
  'food_court',
]);
const LODGING_TOURISM_VALUES = new Set([
  'hotel',
  'hostel',
  'motel',
  'guest_house',
  'apartment',
  'chalet',
  'resort',
]);
const SIGHT_TOURISM_VALUES = new Set([
  'attraction',
  'museum',
  'gallery',
  'viewpoint',
  'artwork',
  'theme_park',
  'zoo',
  'aquarium',
]);
const SIGHT_LEISURE_VALUES = new Set(['park', 'garden']);
const TRANSIT_OSM_KEYS = new Set(['railway', 'aeroway', 'public_transport']);
const TRANSIT_AMENITY_VALUES = new Set(['ferry_terminal', 'bus_station']);

export interface GeocodingResult {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  country?: string;
  countryCode?: string;
  admin1?: string;
  kind?: 'city' | 'venue';
  suggestedCategory?: ActivityCategory;
}

interface OpenMeteoGeocodingItem {
  name?: string;
  latitude?: number;
  longitude?: number;
  country?: string;
  country_code?: string;
  admin1?: string;
}

interface OpenMeteoGeocodingResponse {
  results?: OpenMeteoGeocodingItem[];
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    street?: string;
    osm_key?: string;
    osm_value?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

function inferActivityCategory(
  osmKey?: string,
  osmValue?: string,
): ActivityCategory {
  const key = osmKey?.trim().toLowerCase() ?? '';
  const value = osmValue?.trim().toLowerCase() ?? '';

  if (key === 'amenity' && FOOD_AMENITY_VALUES.has(value)) {
    return 'food';
  }
  if (key === 'tourism' && LODGING_TOURISM_VALUES.has(value)) {
    return 'lodging';
  }
  if (
    (key === 'tourism' && SIGHT_TOURISM_VALUES.has(value)) ||
    key === 'historic' ||
    (key === 'leisure' && SIGHT_LEISURE_VALUES.has(value))
  ) {
    return 'sight';
  }
  if (
    TRANSIT_OSM_KEYS.has(key) ||
    (key === 'amenity' && TRANSIT_AMENITY_VALUES.has(value))
  ) {
    return 'transit';
  }
  return 'activity';
}

function mapPhotonFeature(
  feature: PhotonFeature,
  allowAddressNameFallback: boolean,
): GeocodingResult | null {
  const coords = feature.geometry?.coordinates;
  const props = feature.properties;
  const name = allowAddressNameFallback
    ? props?.name?.trim() || props?.street?.trim() || props?.city?.trim()
    : props?.name?.trim();
  if (
    !name ||
    !Array.isArray(coords) ||
    coords.length < 2 ||
    !Number.isFinite(coords[0]) ||
    !Number.isFinite(coords[1])
  ) {
    return null;
  }

  const parts: string[] = [name];
  for (const extra of [props?.city, props?.state, props?.country]) {
    const cleaned = extra?.trim();
    if (cleaned && !parts.includes(cleaned)) {
      parts.push(cleaned);
    }
  }

  const countryCode = props?.countrycode?.trim().toUpperCase();
  const osmValue = props?.osm_value?.trim().toLowerCase() ?? '';
  const kind: 'city' | 'venue' = CITY_OSM_VALUES.has(osmValue)
    ? 'city'
    : 'venue';

  return {
    name,
    displayName: parts.join(', '),
    lat: Number(coords[1].toFixed(6)),
    lng: Number(coords[0].toFixed(6)),
    country: props?.country,
    countryCode:
      countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : undefined,
    admin1: props?.state,
    kind,
    suggestedCategory: inferActivityCategory(props?.osm_key, props?.osm_value),
  };
}

@Injectable({providedIn: 'root'})
export class GeocodingService {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18nService);

  searchPlaces(query: string): Observable<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return of([]);
    }

    const lang = this.i18n.isZh() ? 'zh' : 'en';
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=5&language=${lang}&format=json`;
    return this.http.get<OpenMeteoGeocodingResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        const results = response.results ?? [];
        return results
          .filter(
            (item): item is Required<Pick<OpenMeteoGeocodingItem, 'name' | 'latitude' | 'longitude'>> & OpenMeteoGeocodingItem =>
              typeof item.name === 'string' &&
              typeof item.latitude === 'number' &&
              typeof item.longitude === 'number',
          )
          .map(item => {
            const parts = [item.name];
            if (item.admin1 && item.admin1 !== item.name) {
              parts.push(item.admin1);
            }
            if (item.country) {
              parts.push(item.country);
            }
            const countryCode =
              typeof item.country_code === 'string' && item.country_code.trim()
                ? item.country_code.trim().toUpperCase()
                : undefined;
            return {
              name: item.name,
              displayName: parts.join(', '),
              lat: Number(item.latitude.toFixed(6)),
              lng: Number(item.longitude.toFixed(6)),
              country: item.country,
              countryCode,
              admin1: item.admin1,
            };
          });
      }),
      catchError(() => of([])),
    );
  }

  /**
   * Reverse geocodes coordinates via Komoot Photon (OpenStreetMap),
   * mapping the first valid feature with street/city name fallback.
   */
  reverseGeocode(lat: number, lng: number): Observable<GeocodingResult | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return of(null);
    }

    const url = `https://photon.komoot.io/reverse?lon=${encodeURIComponent(lng)}&lat=${encodeURIComponent(lat)}`;
    return this.http.get<PhotonResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        for (const feature of response.features ?? []) {
          const mapped = mapPhotonFeature(feature, true);
          if (mapped) {
            return mapped;
          }
        }
        return null;
      }),
      catchError(() => of(null)),
    );
  }

  /**
   * Searches Photon POIs/places and Open-Meteo cities in parallel,
   * tagging venue vs city, deduplicating within 0.1 km, and capping at 6 results.
   */
  searchAll(
    query: string,
    bias?: {lat: number; lng: number},
  ): Observable<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return of([]);
    }

    return forkJoin([
      this.searchPhotonRaw(trimmed, bias),
      this.searchPlaces(trimmed),
    ]).pipe(
      map(([photonResults, cityResults]) => {
        const candidates: GeocodingResult[] = [
          ...photonResults,
          ...cityResults.map(city => ({...city, kind: 'city' as const})),
        ];
        const deduped: GeocodingResult[] = [];
        for (const candidate of candidates) {
          if (
            deduped.some(
              existing =>
                haversineDistanceKm(existing, candidate) <= DEDUPE_DISTANCE_KM,
            )
          ) {
            continue;
          }
          deduped.push(candidate);
          if (deduped.length >= MAX_SEARCH_ALL_RESULTS) {
            break;
          }
        }
        return deduped;
      }),
    );
  }

  /**
   * Searches specific POIs and venues via Komoot Photon (OpenStreetMap),
   * optionally biased around a parent city coordinate, falling back to Open-Meteo city search.
   */
  searchVenues(
    query: string,
    bias?: {lat: number; lng: number},
  ): Observable<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return of([]);
    }

    return this.searchPhotonRaw(trimmed, bias).pipe(
      switchMap(results =>
        results.length > 0 ? of(results) : this.searchPlaces(trimmed),
      ),
    );
  }

  private searchPhotonRaw(
    query: string,
    bias?: {lat: number; lng: number},
  ): Observable<GeocodingResult[]> {
    let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`;
    if (bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng)) {
      url += `&lat=${encodeURIComponent(bias.lat)}&lon=${encodeURIComponent(bias.lng)}`;
    }

    return this.http.get<PhotonResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        const mapped: GeocodingResult[] = [];
        for (const feature of response.features ?? []) {
          const result = mapPhotonFeature(feature, false);
          if (result) {
            mapped.push(result);
          }
        }
        return mapped;
      }),
      catchError(() => of([])),
    );
  }
}
