import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {ROUTE_CACHE_STORAGE_KEY, RoutingService} from './routing.service';

describe('RoutingService', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('fetches driving and foot routes from OSRM and reuses localStorage cache', async () => {
    const service = TestBed.inject(RoutingService);
    const tokyo = {lat: 35.6762, lng: 139.6503};
    const kyoto = {lat: 35.0116, lng: 135.7681};

    const drivePromise = firstValueFrom(service.getLegRoute(tokyo, kyoto, 'drive'));
    const driveReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://router.project-osrm.org/route/v1/driving/'),
    );
    expect(driveReq.request.url).toContain('overview=simplified&geometries=geojson');
    driveReq.flush({
      code: 'Ok',
      routes: [
        {
          distance: 455800,
          duration: 21600,
          geometry: {
            type: 'LineString',
            coordinates: [
              [139.6503, 35.6762],
              [137.5, 35.2],
              [135.7681, 35.0116],
            ],
          },
        },
      ],
    });

    const driveRoute = await drivePromise;
    expect(driveRoute).toMatchObject({
      distanceKm: 455.8,
      durationMinutes: 360,
      profile: 'driving',
      source: 'osrm',
    });
    expect(localStorage.getItem(ROUTE_CACHE_STORAGE_KEY)).not.toBeNull();

    // Synchronous cache lookup and async cache hit avoid HTTP
    expect(service.getCachedLegRoute(tokyo, kyoto, 'drive')?.source).toBe('cache');
    const cached = await firstValueFrom(service.getLegRoute(tokyo, kyoto, 'drive'));
    expect(cached?.source).toBe('cache');
    httpTesting.expectNone(() => true);

    // Foot profile uses /foot/ endpoint
    const a = {lat: 48.8566, lng: 2.3522};
    const b = {lat: 48.8584, lng: 2.2945};
    const footPromise = firstValueFrom(service.getLegRoute(a, b, 'walk'));
    const footReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://router.project-osrm.org/route/v1/foot/'),
    );
    footReq.flush({
      code: 'Ok',
      routes: [
        {
          distance: 5100,
          duration: 3600,
          geometry: {
            type: 'LineString',
            coordinates: [
              [2.3522, 48.8566],
              [2.2945, 48.8584],
            ],
          },
        },
      ],
    });
    expect((await footPromise)?.profile).toBe('foot');
  });

  it('skips HTTP requests when leg distances exceed bounds or are coincident', async () => {
    const service = TestBed.inject(RoutingService);
    const london = {lat: 51.5074, lng: -0.1278};
    const tokyo = {lat: 35.6762, lng: 139.6503};
    const kyoto = {lat: 35.0116, lng: 135.7681};

    expect(await firstValueFrom(service.getLegRoute(london, london, 'drive'))).toBeNull();
    expect(await firstValueFrom(service.getLegRoute(london, tokyo, 'drive'))).toBeNull();
    expect(await firstValueFrom(service.getLegRoute(tokyo, kyoto, 'walk'))).toBeNull();
    httpTesting.expectNone(() => true);
  });

  it('returns null gracefully on HTTP failure or NoRoute responses', async () => {
    const service = TestBed.inject(RoutingService);
    const a = {lat: 35.6762, lng: 139.6503};
    const b = {lat: 35.0116, lng: 135.7681};

    const errPromise = firstValueFrom(service.getLegRoute(a, b, 'drive'));
    const errReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://router.project-osrm.org/route/v1/driving/'),
    );
    errReq.error(new ProgressEvent('error'));
    expect(await errPromise).toBeNull();

    const noRoutePromise = firstValueFrom(service.getLegRoute(a, b, 'drive'));
    const noRouteReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://router.project-osrm.org/route/v1/driving/'),
    );
    noRouteReq.flush({code: 'NoRoute', routes: []});
    expect(await noRoutePromise).toBeNull();
  });
});
