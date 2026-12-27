import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, catchError, map, of, switchMap, timeout} from 'rxjs';
import {I18nService} from './i18n.service';

const HTTP_TIMEOUT_MS = 10_000;

export interface GeocodingResult {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  country?: string;
  countryCode?: string;
  admin1?: string;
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
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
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

    let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=5`;
    if (
      bias &&
      Number.isFinite(bias.lat) &&
      Number.isFinite(bias.lng)
    ) {
      url += `&lat=${encodeURIComponent(bias.lat)}&lon=${encodeURIComponent(bias.lng)}`;
    }

    return this.http.get<PhotonResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        const features = response.features ?? [];
        const mapped: GeocodingResult[] = [];
        for (const f of features) {
          const coords = f.geometry?.coordinates;
          const props = f.properties;
          const name = props?.name?.trim();
          if (
            !name ||
            !Array.isArray(coords) ||
            coords.length < 2 ||
            !Number.isFinite(coords[0]) ||
            !Number.isFinite(coords[1])
          ) {
            continue;
          }
          const parts: string[] = [name];
          for (const extra of [props?.city, props?.state, props?.country]) {
            const cleaned = extra?.trim();
            if (cleaned && !parts.includes(cleaned)) {
              parts.push(cleaned);
            }
          }
          const countryCode = props?.countrycode?.trim().toUpperCase();
          mapped.push({
            name,
            displayName: parts.join(', '),
            lat: Number(coords[1].toFixed(6)),
            lng: Number(coords[0].toFixed(6)),
            country: props?.country,
            countryCode:
              countryCode && /^[A-Z]{2}$/.test(countryCode)
                ? countryCode
                : undefined,
            admin1: props?.state,
          });
        }
        return mapped;
      }),
      switchMap(results =>
        results.length > 0 ? of(results) : this.searchPlaces(trimmed),
      ),
      catchError(() => this.searchPlaces(trimmed)),
    );
  }
}
