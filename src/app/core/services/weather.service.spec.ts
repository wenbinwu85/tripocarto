import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {
  WeatherService,
  type DailyWeather,
  type SeasonalWeatherSummary,
} from './weather.service';

describe('WeatherService', () => {
  let service: WeatherService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WeatherService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('requests daily=weather_code and maps forecast values', () => {
    let result: DailyWeather[] = [];
    service.get7DayForecast(51.5074, -0.1278).subscribe(data => {
      result = data;
    });

    const req = httpMock.expectOne(r =>
      r.url.startsWith('https://api.open-meteo.com/v1/forecast'),
    );
    expect(req.request.url).toContain('daily=weather_code,');
    req.flush({
      daily: {
        time: ['2026-12-25', '2026-12-26'],
        temperature_2m_max: [12.6, 8.2],
        temperature_2m_min: [5.1, 1.9],
        weather_code: [0, 56],
      },
    });

    expect(result).toEqual([
      {
        date: '2026-12-25',
        maxTemp: 13,
        minTemp: 5,
        weatherCode: 0,
        icon: 'wb_sunny',
        description: 'Clear sky',
      },
      {
        date: '2026-12-26',
        maxTemp: 8,
        minTemp: 2,
        weatherCode: 56,
        icon: 'water_drop',
        description: 'Freezing drizzle',
      },
    ]);
  });

  it('returns an empty array when daily payload is missing', () => {
    let result: DailyWeather[] | undefined;
    service.get7DayForecast(0, 0).subscribe(data => {
      result = data;
    });

    const req = httpMock.expectOne(r =>
      r.url.startsWith('https://api.open-meteo.com/v1/forecast'),
    );
    req.flush({});

    expect(result).toEqual([]);
  });

  it('covers freezing rain and snow grains WMO descriptions', () => {
    expect(service.getWeatherDescription(66)).toBe('Freezing rain');
    expect(service.getWeatherDescription(67)).toBe('Freezing rain');
    expect(service.getWeatherDescription(77)).toBe('Snow grains');
    expect(service.getWeatherIcon(77)).toBe('ac_unit');
  });

  it('fetches and caches seasonal archive weather summaries', () => {
    let summary: SeasonalWeatherSummary | null = null;
    service
      .getSeasonalWeather(35.6762, 139.6503, '2026-04-10', '2026-04-12')
      .subscribe(data => {
        summary = data;
      });

    const req = httpMock.expectOne(r =>
      r.url.startsWith('https://archive-api.open-meteo.com/v1/archive'),
    );
    expect(req.request.url).toContain('start_date=2026-04-10');
    expect(req.request.url).toContain('end_date=2026-04-12');
    req.flush({
      daily: {
        time: ['2026-04-10', '2026-04-11', '2026-04-12'],
        temperature_2m_max: [20, 22, 18],
        temperature_2m_min: [10, 12, 8],
        precipitation_sum: [0, 3.2, 1.0],
        weather_code: [61, 61, 2],
      },
    });

    expect(summary).toEqual({
      avgHigh: 20,
      avgLow: 10,
      rainyDays: 2,
      totalDays: 3,
      dominantWeatherCode: 61,
      icon: 'water_drop',
      description: 'Rain',
      archiveStartDate: '2026-04-10',
      archiveEndDate: '2026-04-12',
    });

    // Cached repeat call triggers zero HTTP requests
    let cached: SeasonalWeatherSummary | null = null;
    service
      .getSeasonalWeather(35.6762, 139.6503, '2026-04-10', '2026-04-12')
      .subscribe(data => {
        cached = data;
      });
    expect(cached).toEqual(summary);
    httpMock.expectNone(() => true);

    // Empty payload resolves to null
    let empty: SeasonalWeatherSummary | null | undefined;
    service
      .getSeasonalWeather(0, 0, '2026-04-10', '2026-04-12')
      .subscribe(data => {
        empty = data;
      });
    const emptyReq = httpMock.expectOne(r =>
      r.url.startsWith('https://archive-api.open-meteo.com/v1/archive'),
    );
    emptyReq.flush({});
    expect(empty).toBeNull();
  });
});
