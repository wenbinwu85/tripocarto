import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, map, of} from 'rxjs';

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
      map(response => {
        const daily = response.daily;
        const times = daily?.time;
        if (!daily || !times?.length) {
          this.seasonalCache.set(cacheKey, null);
          return null;
        }

        const maxTemps = (daily.temperature_2m_max ?? []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v),
        );
        const minTemps = (daily.temperature_2m_min ?? []).filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v),
        );
        if (maxTemps.length === 0 || minTemps.length === 0) {
          this.seasonalCache.set(cacheKey, null);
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
        this.seasonalCache.set(cacheKey, summary);
        return summary;
      }),
    );
  }

  getWeatherIcon(code: number): string {
    if (code === 0) return 'wb_sunny';
    if (code >= 1 && code <= 3) return 'cloud_queue';
    if (code >= 45 && code <= 48) return 'foggy';
    if (code >= 51 && code <= 57) return 'water_drop';
    if (code >= 61 && code <= 67) return 'water_drop';
    if (code >= 71 && code <= 77) return 'ac_unit';
    if (code >= 80 && code <= 82) return 'water_drop';
    if (code >= 85 && code <= 86) return 'ac_unit';
    if (code >= 95 && code <= 99) return 'thunderstorm';
    return 'wb_cloudy';
  }

  getWeatherDescription(code: number): string {
    switch (code) {
      case 0:
        return 'Clear sky';
      case 1:
        return 'Mainly clear';
      case 2:
        return 'Partly cloudy';
      case 3:
        return 'Overcast';
      case 45:
      case 48:
        return 'Fog';
      case 51:
      case 53:
      case 55:
        return 'Drizzle';
      case 56:
      case 57:
        return 'Freezing drizzle';
      case 61:
      case 63:
      case 65:
        return 'Rain';
      case 66:
      case 67:
        return 'Freezing rain';
      case 71:
      case 73:
      case 75:
        return 'Snow';
      case 77:
        return 'Snow grains';
      case 80:
      case 81:
      case 82:
        return 'Rain showers';
      case 85:
      case 86:
        return 'Snow showers';
      case 95:
        return 'Thunderstorm';
      case 96:
      case 99:
        return 'Thunderstorm with hail';
      default:
        return 'Unknown';
    }
  }
}
