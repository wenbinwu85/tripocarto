import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, map, of, timeout} from 'rxjs';
import {EN_MESSAGES} from '../i18n/en';
import {
  getWeatherIcon,
  getWeatherTranslationKey,
} from '../utils/weather.utils';

const WEATHER_TIMEOUT_MS = 10_000;
const MAX_SEASONAL_CACHE_ENTRIES = 50;

export interface DailyWeather {
  date: string;
  maxTemp: number;
  minTemp: number;
  weatherCode: number;
  icon: string;
  description: string;
}

export interface SeasonalWeatherSummary {
  avgHigh: number;
  avgLow: number;
  rainyDays: number;
  totalDays: number;
  dominantWeatherCode: number;
  icon: string;
  description: string;
  archiveStartDate: string;
  archiveEndDate: string;
}

interface OpenMeteoResponse {
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
    weather_code?: (number | null)[];
    weathercode?: (number | null)[];
  };
}

@Injectable({providedIn: 'root'})
export class WeatherService {
  private readonly http = inject(HttpClient);
  private readonly seasonalCache = new Map<
    string,
    SeasonalWeatherSummary | null
  >();

  get7DayForecast(lat: number, lng: number): Observable<DailyWeather[]> {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto`;
    return this.http.get<OpenMeteoResponse>(url).pipe(
      timeout(WEATHER_TIMEOUT_MS),
      map(response => {
        const daily = response.daily;
        const times = daily?.time;
        if (!daily || !times?.length) return [];

        const codes = daily.weather_code ?? daily.weathercode ?? [];
        const maxTemps = daily.temperature_2m_max ?? [];
        const minTemps = daily.temperature_2m_min ?? [];

        const forecast: DailyWeather[] = [];
        for (let i = 0; i < times.length; i++) {
          const code = codes[i] ?? -1;
          forecast.push({
            date: times[i],
            maxTemp: Math.round(maxTemps[i] ?? 0),
            minTemp: Math.round(minTemps[i] ?? 0),
            weatherCode: code,
            icon: this.getWeatherIcon(code),
            description: this.getWeatherDescription(code),
          });
        }
        return forecast;
      }),
    );
  }

  getSeasonalWeather(
    lat: number,
    lng: number,
    archiveStartDate: string,
    archiveEndDate: string,
  ): Observable<SeasonalWeatherSummary | null> {
    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}:${archiveStartDate}:${archiveEndDate}`;
    if (this.seasonalCache.has(cacheKey)) {
      return of(this.seasonalCache.get(cacheKey) ?? null);
    }

    const url =
      `https://archive-api.open-meteo.com/v1/archive` +
      `?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lng)}` +
      `&start_date=${encodeURIComponent(archiveStartDate)}` +
      `&end_date=${encodeURIComponent(archiveEndDate)}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;

    return this.http.get<OpenMeteoResponse>(url).pipe(
      timeout(WEATHER_TIMEOUT_MS),
      map(response => {
        const daily = response.daily;
        const times = daily?.time;
        if (!daily || !times?.length) {
          this.storeSeasonalCache(cacheKey, null);
          return null;
        }

        const maxTemps = (daily.temperature_2m_max ?? []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v),
        );
        const minTemps = (daily.temperature_2m_min ?? []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v),
        );
        if (maxTemps.length === 0 || minTemps.length === 0) {
          this.storeSeasonalCache(cacheKey, null);
          return null;
        }

        const precip = daily.precipitation_sum ?? [];
        let rainyDays = 0;
        for (const p of precip) {
          if (typeof p === 'number' && Number.isFinite(p) && p >= 1.0) {
            rainyDays += 1;
          }
        }

        const codes = daily.weather_code ?? daily.weathercode ?? [];
        const codeCounts = new Map<number, number>();
        for (const code of codes) {
          if (typeof code === 'number' && Number.isFinite(code) && code >= 0) {
            codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
          }
        }

        let dominantWeatherCode = 0;
        let highestCount = -1;
        for (const [code, count] of codeCounts.entries()) {
          if (count > highestCount) {
            highestCount = count;
            dominantWeatherCode = code;
          }
        }

        const avgHigh = Math.round(
          maxTemps.reduce((sum, v) => sum + v, 0) / maxTemps.length,
        );
        const avgLow = Math.round(
          minTemps.reduce((sum, v) => sum + v, 0) / minTemps.length,
        );

        const summary: SeasonalWeatherSummary = {
          avgHigh,
          avgLow,
          rainyDays,
          totalDays: times.length,
          dominantWeatherCode,
          icon: this.getWeatherIcon(dominantWeatherCode),
          description: this.getWeatherDescription(dominantWeatherCode),
          archiveStartDate,
          archiveEndDate,
        };
        this.storeSeasonalCache(cacheKey, summary);
        return summary;
      }),
    );
  }

  getWeatherIcon(code: number): string {
    return getWeatherIcon(code);
  }

  getWeatherDescription(code: number): string {
    return EN_MESSAGES[getWeatherTranslationKey(code)];
  }

  private storeSeasonalCache(
    key: string,
    value: SeasonalWeatherSummary | null,
  ): void {
    if (this.seasonalCache.has(key)) {
      this.seasonalCache.delete(key);
    }
    this.seasonalCache.set(key, value);
    while (this.seasonalCache.size > MAX_SEASONAL_CACHE_ENTRIES) {
      const oldestKey = this.seasonalCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.seasonalCache.delete(oldestKey);
    }
  }
}
