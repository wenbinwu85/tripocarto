import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {ActivityCategory} from '../models/trip.model';
import {GeocodingService} from './geocoding.service';

describe('GeocodingService', () => {
  let service: GeocodingService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(GeocodingService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('maps Photon osm_key/osm_value to suggestedCategory and kind', async () => {
    const cases: {
      name: string;
      osm_key?: string;
      osm_value?: string;
      expectedCategory: ActivityCategory;
      expectedKind: 'city' | 'venue';
    }[] = [
      {name: 'Sushi Dai', osm_key: 'amenity', osm_value: 'restaurant', expectedCategory: 'food', expectedKind: 'venue'},
      {name: 'Blue Bottle', osm_key: 'amenity', osm_value: 'cafe', expectedCategory: 'food', expectedKind: 'venue'},
      {name: 'Irish Pub', osm_key: 'amenity', osm_value: 'pub', expectedCategory: 'food', expectedKind: 'venue'},
      {name: 'City Bakery', osm_key: 'amenity', osm_value: 'bakery', expectedCategory: 'food', expectedKind: 'venue'},
      {name: 'Park Hyatt', osm_key: 'tourism', osm_value: 'hotel', expectedCategory: 'lodging', expectedKind: 'venue'},
      {name: 'Riverside Hostel', osm_key: 'tourism', osm_value: 'hostel', expectedCategory: 'lodging', expectedKind: 'venue'},
      {name: 'Alpine Chalet', osm_key: 'tourism', osm_value: 'chalet', expectedCategory: 'lodging', expectedKind: 'venue'},
      {name: 'Louvre Museum', osm_key: 'tourism', osm_value: 'museum', expectedCategory: 'sight', expectedKind: 'venue'},
      {name: 'Sky Viewpoint', osm_key: 'tourism', osm_value: 'viewpoint', expectedCategory: 'sight', expectedKind: 'venue'},
      {name: 'Colosseum', osm_key: 'historic', osm_value: 'monument', expectedCategory: 'sight', expectedKind: 'venue'},
      {name: 'Ueno Park', osm_key: 'leisure', osm_value: 'park', expectedCategory: 'sight', expectedKind: 'venue'},
      {name: 'Botanic Garden', osm_key: 'leisure', osm_value: 'garden', expectedCategory: 'sight', expectedKind: 'venue'},
      {name: 'Tokyo Station', osm_key: 'railway', osm_value: 'station', expectedCategory: 'transit', expectedKind: 'venue'},
      {name: 'Haneda Airport', osm_key: 'aeroway', osm_value: 'aerodrome', expectedCategory: 'transit', expectedKind: 'venue'},
      {name: 'Shibuya Platform', osm_key: 'public_transport', osm_value: 'platform', expectedCategory: 'transit', expectedKind: 'venue'},
      {name: 'Star Ferry Pier', osm_key: 'amenity', osm_value: 'ferry_terminal', expectedCategory: 'transit', expectedKind: 'venue'},
      {name: 'Shinjuku Bus Terminal', osm_key: 'amenity', osm_value: 'bus_station', expectedCategory: 'transit', expectedKind: 'venue'},
      {name: 'Local Market', osm_key: 'shop', osm_value: 'supermarket', expectedCategory: 'activity', expectedKind: 'venue'},
      {name: 'Mystery Spot', expectedCategory: 'activity', expectedKind: 'venue'},
      {name: 'Kyoto', osm_key: 'place', osm_value: 'city', expectedCategory: 'activity', expectedKind: 'city'},
      {name: 'Kamakura', osm_key: 'place', osm_value: 'town', expectedCategory: 'activity', expectedKind: 'city'},
      {name: 'Shirakawa', osm_key: 'place', osm_value: 'village', expectedCategory: 'activity', expectedKind: 'city'},
    ];

    const promise = firstValueFrom(service.searchVenues('test'));
    const req = httpTesting.expectOne(r =>
      r.url.startsWith('https://photon.komoot.io/api/'),
    );
    req.flush({
      features: cases.map((c, idx) => ({
        geometry: {coordinates: [139.65 + idx * 0.01, 35.67]},
        properties: {
          name: c.name,
          osm_key: c.osm_key,
          osm_value: c.osm_value,
          country: 'Japan',
          countrycode: 'jp',
        },
      })),
    });

    const results = await promise;
    expect(results).toHaveLength(cases.length);
    for (let i = 0; i < cases.length; i++) {
      expect(results[i].suggestedCategory, cases[i].name).toBe(
        cases[i].expectedCategory,
      );
      expect(results[i].kind, cases[i].name).toBe(cases[i].expectedKind);
    }
  });

  it('reverseGeocode returns mapped GeocodingResult and falls back to null on HTTP error or empty features', async () => {
    const validPromise = firstValueFrom(service.reverseGeocode(35.681236, 139.767125));
    const validReq = httpTesting.expectOne(
      'https://photon.komoot.io/reverse?lon=139.767125&lat=35.681236',
    );
    validReq.flush({
      features: [
        // Invalid leading feature should be skipped
        {geometry: {coordinates: [Number.NaN, 35.68]}, properties: {name: 'Broken'}},
        {
          geometry: {coordinates: [139.7671249, 35.6812359]},
          properties: {
            name: 'Tokyo Station',
            city: 'Tokyo',
            state: 'Tokyo',
            country: 'Japan',
            countrycode: 'jp',
            osm_key: 'railway',
            osm_value: 'station',
          },
        },
      ],
    });
    expect(await validPromise).toEqual({
      name: 'Tokyo Station',
      displayName: 'Tokyo Station, Tokyo, Japan',
      lat: 35.681236,
      lng: 139.767125,
      country: 'Japan',
      countryCode: 'JP',
      admin1: 'Tokyo',
      kind: 'venue',
      suggestedCategory: 'transit',
    });

    // Falls back to street when name is omitted
    const streetPromise = firstValueFrom(service.reverseGeocode(48.8566, 2.3522));
    httpTesting
      .expectOne('https://photon.komoot.io/reverse?lon=2.3522&lat=48.8566')
      .flush({
        features: [
          {
            geometry: {coordinates: [2.3522, 48.8566]},
            properties: {
              street: 'Rue de Rivoli',
              city: 'Paris',
              country: 'France',
              countrycode: 'fr',
              osm_key: 'highway',
              osm_value: 'residential',
            },
          },
        ],
      });
    expect(await streetPromise).toMatchObject({
      name: 'Rue de Rivoli',
      displayName: 'Rue de Rivoli, Paris, France',
      kind: 'venue',
      suggestedCategory: 'activity',
    });

    // Falls back to city when name and street are omitted
    const cityPromise = firstValueFrom(service.reverseGeocode(35.0116, 135.7681));
    httpTesting
      .expectOne('https://photon.komoot.io/reverse?lon=135.7681&lat=35.0116')
      .flush({
        features: [
          {
            geometry: {coordinates: [135.7681, 35.0116]},
            properties: {
              city: 'Kyoto',
              country: 'Japan',
              countrycode: 'JP',
              osm_key: 'place',
              osm_value: 'city',
            },
          },
        ],
      });
    expect(await cityPromise).toMatchObject({
      name: 'Kyoto',
      displayName: 'Kyoto, Japan',
      kind: 'city',
      suggestedCategory: 'activity',
    });

    // Empty features -> null
    const emptyPromise = firstValueFrom(service.reverseGeocode(10, 20));
    httpTesting
      .expectOne('https://photon.komoot.io/reverse?lon=20&lat=10')
      .flush({features: []});
    expect(await emptyPromise).toBeNull();

    // HTTP error -> null
    const errPromise = firstValueFrom(service.reverseGeocode(10, 20));
    httpTesting
      .expectOne('https://photon.komoot.io/reverse?lon=20&lat=10')
      .error(new ProgressEvent('error'));
    expect(await errPromise).toBeNull();

    // Non-finite coordinates -> null without HTTP
    expect(await firstValueFrom(service.reverseGeocode(Number.NaN, 20))).toBeNull();
    httpTesting.expectNone(() => true);
  });

  it('searchAll runs raw Photon and Open-Meteo in parallel, tags venue vs city, deduplicates within 0.1 km, caps at 6 results, and still returns Open-Meteo cities when Photon fails', async () => {
    // Short query triggers no HTTP
    expect(await firstValueFrom(service.searchAll(' a '))).toEqual([]);
    httpTesting.expectNone(() => true);

    const promise = firstValueFrom(
      service.searchAll('Paris', {lat: 48.8566, lng: 2.3522}),
    );

    const photonReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://photon.komoot.io/api/'),
    );
    const meteoReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://geocoding-api.open-meteo.com/v1/search'),
    );
    expect(photonReq.request.url).toContain('q=Paris');
    expect(photonReq.request.url).toContain('lat=48.8566');
    expect(photonReq.request.url).toContain('lon=2.3522');

    photonReq.flush({
      features: [
        {
          geometry: {coordinates: [2.3522, 48.8566]},
          properties: {
            name: 'Paris',
            country: 'France',
            countrycode: 'FR',
            osm_key: 'place',
            osm_value: 'city',
          },
        },
        {
          geometry: {coordinates: [2.3376, 48.8606]},
          properties: {
            name: 'Louvre Museum',
            city: 'Paris',
            country: 'France',
            countrycode: 'FR',
            osm_key: 'tourism',
            osm_value: 'museum',
          },
        },
        {
          geometry: {coordinates: [2.2945, 48.8584]},
          properties: {
            name: 'Eiffel Tower',
            city: 'Paris',
            country: 'France',
            countrycode: 'FR',
            osm_key: 'tourism',
            osm_value: 'attraction',
          },
        },
        {
          geometry: {coordinates: [2.332, 48.868]},
          properties: {
            name: 'Cafe Flore',
            city: 'Paris',
            country: 'France',
            countrycode: 'FR',
            osm_key: 'amenity',
            osm_value: 'cafe',
          },
        },
      ],
    });

    meteoReq.flush({
      results: [
        // Duplicate of Photon Paris (~45m apart, within 0.1 km)
        {
          name: 'Paris',
          latitude: 48.857,
          longitude: 2.3522,
          country: 'France',
          country_code: 'fr',
          admin1: 'Île-de-France',
        },
        // Distinct cities (> 0.1 km away)
        {name: 'Paris, TX', latitude: 33.6609, longitude: -95.5555, country: 'United States', country_code: 'US', admin1: 'Texas'},
        {name: 'Paris, TN', latitude: 36.302, longitude: -88.3267, country: 'United States', country_code: 'US', admin1: 'Tennessee'},
        {name: 'Paris, KY', latitude: 38.2098, longitude: -84.253, country: 'United States', country_code: 'US', admin1: 'Kentucky'},
      ],
    });

    const combined = await promise;
    expect(combined).toHaveLength(6);
    expect(combined.map(r => [r.name, r.kind, r.suggestedCategory])).toEqual([
      ['Paris', 'city', 'activity'],
      ['Louvre Museum', 'venue', 'sight'],
      ['Eiffel Tower', 'venue', 'sight'],
      ['Cafe Flore', 'venue', 'food'],
      ['Paris, TX', 'city', undefined],
      ['Paris, TN', 'city', undefined],
    ]);

    // When Photon fails, Open-Meteo is called ONLY ONCE and still returns cities
    const fallbackPromise = firstValueFrom(service.searchAll('Tokyo'));
    const failPhotonReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://photon.komoot.io/api/'),
    );
    const singleMeteoReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://geocoding-api.open-meteo.com/v1/search'),
    );
    failPhotonReq.error(new ProgressEvent('error'));
    singleMeteoReq.flush({
      results: [
        {
          name: 'Tokyo',
          latitude: 35.6895,
          longitude: 139.6917,
          country: 'Japan',
          country_code: 'JP',
          admin1: 'Tokyo',
        },
      ],
    });

    expect(await fallbackPromise).toEqual([
      {
        name: 'Tokyo',
        displayName: 'Tokyo, Japan',
        lat: 35.6895,
        lng: 139.6917,
        country: 'Japan',
        countryCode: 'JP',
        admin1: 'Tokyo',
        kind: 'city',
      },
    ]);

    // When Open-Meteo fails, Photon results are still returned
    const meteoFailPromise = firstValueFrom(service.searchAll('Louvre'));
    const okPhotonReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://photon.komoot.io/api/'),
    );
    const failMeteoReq = httpTesting.expectOne(r =>
      r.url.startsWith('https://geocoding-api.open-meteo.com/v1/search'),
    );
    failMeteoReq.error(new ProgressEvent('error'));
    okPhotonReq.flush({
      features: [
        {
          geometry: {coordinates: [2.3376, 48.8606]},
          properties: {
            name: 'Louvre Museum',
            city: 'Paris',
            country: 'France',
            countrycode: 'FR',
            osm_key: 'tourism',
            osm_value: 'museum',
          },
        },
      ],
    });

    expect(await meteoFailPromise).toEqual([
      {
        name: 'Louvre Museum',
        displayName: 'Louvre Museum, Paris, France',
        lat: 48.8606,
        lng: 2.3376,
        country: 'France',
        countryCode: 'FR',
        admin1: undefined,
        kind: 'venue',
        suggestedCategory: 'sight',
      },
    ]);
  });

  it('searchVenues falls back to Open-Meteo when Photon returns empty or errors', async () => {
    const emptyPromise = firstValueFrom(service.searchVenues('Osaka'));
    httpTesting
      .expectOne(r => r.url.startsWith('https://photon.komoot.io/api/'))
      .flush({features: []});
    httpTesting
      .expectOne(r => r.url.startsWith('https://geocoding-api.open-meteo.com/v1/search'))
      .flush({
        results: [
          {
            name: 'Osaka',
            latitude: 34.6937,
            longitude: 135.5023,
            country: 'Japan',
            country_code: 'JP',
          },
        ],
      });
    expect((await emptyPromise)[0].name).toBe('Osaka');

    const errorPromise = firstValueFrom(service.searchVenues('Nara'));
    httpTesting
      .expectOne(r => r.url.startsWith('https://photon.komoot.io/api/'))
      .error(new ProgressEvent('error'));
    httpTesting
      .expectOne(r => r.url.startsWith('https://geocoding-api.open-meteo.com/v1/search'))
      .flush({
        results: [
          {
            name: 'Nara',
            latitude: 34.6851,
            longitude: 135.8048,
            country: 'Japan',
            country_code: 'JP',
          },
        ],
      });
    expect((await errorPromise)[0].name).toBe('Nara');
  });
});
