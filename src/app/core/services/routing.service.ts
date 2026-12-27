import {Injectable, PLATFORM_ID, inject} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {Observable, catchError, finalize, map, of, shareReplay, timeout} from 'rxjs';
import {haversineDistanceKm} from '../utils/geo.utils';

const HTTP_TIMEOUT_MS = 10_000;

export const ROUTE_CACHE_STORAGE_KEY = 'tripocarto_routes_v1';

const ROUTE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const MIN_ROUTE_DISTANCE_KM = 0.05;
const MAX_DRIVE_DISTANCE_KM = 3500;
const MAX_WALK_DISTANCE_KM = 80;

export interface RouteLegGeometry {
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
  profile: 'driving' | 'foot';
  source: 'osrm' | 'cache';
}

interface RouteCacheEntry {
  fetchedAt: number;
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
  profile: 'driving' | 'foot';
}

type RouteCacheMap = Record<string, RouteCacheEntry>;

interface OsrmRouteResponse {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: {
      type?: string;
      coordinates?: [number, number][];
    };
  }[];
}

function toProfile(mode: 'drive' | 'walk'): 'driving' | 'foot' {
  return mode === 'walk' ? 'foot' : 'driving';
}

function buildCacheKey(
  from: {lat: number; lng: number},
  to: {lat: number; lng: number},
  profile: 'driving' | 'foot',
): string {
  return `${profile}:${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
}

function isWithinDistanceBounds(
  from: {lat: number; lng: number},
  to: {lat: number; lng: number},
  mode: 'drive' | 'walk',
): boolean {
  const dist = haversineDistanceKm(from, to);
  if (!Number.isFinite(dist) || dist <= MIN_ROUTE_DISTANCE_KM) return false;
  if (mode === 'drive' && dist > MAX_DRIVE_DISTANCE_KM) return false;
  if (mode === 'walk' && dist > MAX_WALK_DISTANCE_KM) return false;
  return true;
}

@Injectable({providedIn: 'root'})
export class RoutingService {
  private readonly http = inject(HttpClient);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private cache: RouteCacheMap | null = null;
  private readonly inFlight = new Map<
    string,
    Observable<RouteLegGeometry | null>
  >();

  /**
   * Synchronously returns a fresh cached OSRM leg route if available.
   */
  getCachedLegRoute(
    from: {lat: number; lng: number},
    to: {lat: number; lng: number},
    mode: 'drive' | 'walk',
  ): RouteLegGeometry | null {
    const profile = toProfile(mode);
    const key = buildCacheKey(from, to, profile);
    const entry = this.loadCache()[key];
    if (!entry) return null;
    if (Date.now() - entry.fetchedAt >= ROUTE_CACHE_TTL_MS) {
      return null;
    }
    if (!Array.isArray(entry.coordinates) || entry.coordinates.length < 2) {
      return null;
    }
    return {
      coordinates: entry.coordinates,
      distanceKm: entry.distanceKm,
      durationMinutes: entry.durationMinutes,
      profile: entry.profile,
      source: 'cache',
    };
  }

  /**
   * Fetches simplified road/walking geometry and ETA from OSRM with localStorage caching
   * and in-flight request deduplication. Fails silently to null when offline or out of bounds.
   */
  getLegRoute(
    from: {lat: number; lng: number},
    to: {lat: number; lng: number},
    mode: 'drive' | 'walk',
  ): Observable<RouteLegGeometry | null> {
    if (!isWithinDistanceBounds(from, to, mode)) {
      return of(null);
    }

    const cached = this.getCachedLegRoute(from, to, mode);
    if (cached) {
      return of(cached);
    }

    const profile = toProfile(mode);
    const key = buildCacheKey(from, to, profile);
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    const coordsPath = `${from.lng},${from.lat};${to.lng},${to.lat}`;
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coordsPath}?overview=simplified&geometries=geojson`;

    const request$ = this.http.get<OsrmRouteResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        const route = response.routes?.[0];
        const coordinates = route?.geometry?.coordinates;
        if (
          response.code !== 'Ok' ||
          !Array.isArray(coordinates) ||
          coordinates.length < 2
        ) {
          return null;
        }
        const distanceKm =
          typeof route?.distance === 'number' && Number.isFinite(route.distance)
            ? route.distance / 1000
            : haversineDistanceKm(from, to);
        const durationMinutes =
          typeof route?.duration === 'number' && Number.isFinite(route.duration)
            ? Math.max(1, Math.round(route.duration / 60))
            : 0;

        this.saveCacheEntry(key, {
          fetchedAt: Date.now(),
          coordinates,
          distanceKm,
          durationMinutes,
          profile,
        });

        return {
          coordinates,
          distanceKm,
          durationMinutes,
          profile,
          source: 'osrm' as const,
        };
      }),
      catchError(() => of(null)),
      finalize(() => {
        this.inFlight.delete(key);
      }),
      shareReplay(1),
    );

    this.inFlight.set(key, request$);
    return request$;
  }

  private loadCache(): RouteCacheMap {
    if (this.cache) return this.cache;
    if (!this.isBrowser) {
      this.cache = {};
      return this.cache;
    }
    try {
      const raw = localStorage.getItem(ROUTE_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as RouteCacheMap;
          return this.cache;
        }
      }
    } catch {
      // Ignore malformed cache
    }
    this.cache = {};
    return this.cache;
  }

  private saveCacheEntry(key: string, entry: RouteCacheEntry): void {
    const cache = this.loadCache();
    if (key in cache) {
      delete cache[key];
    }
    cache[key] = entry;

    const keys = Object.keys(cache);
    while (keys.length > MAX_CACHE_ENTRIES) {
      const oldestKey = keys.shift();
      if (oldestKey) {
        delete cache[oldestKey];
      }
    }

    if (!this.isBrowser) return;
    try {
      localStorage.setItem(ROUTE_CACHE_STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore quota / private-mode storage errors
    }
  }
}
