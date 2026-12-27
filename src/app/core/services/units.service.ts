import {isPlatformBrowser} from '@angular/common';
import {Injectable, PLATFORM_ID, inject, signal} from '@angular/core';

export type TemperatureUnit = 'c' | 'f';
export type DistanceUnit = 'km' | 'mi';

export const TEMP_UNIT_STORAGE_KEY = 'tripocarto_temp_unit_v1';
export const DIST_UNIT_STORAGE_KEY = 'tripocarto_dist_unit_v1';

const KM_TO_MILES = 0.621371;

function isTemperatureUnit(value: string | null): value is TemperatureUnit {
  return value === 'c' || value === 'f';
}

function isDistanceUnit(value: string | null): value is DistanceUnit {
  return value === 'km' || value === 'mi';
}

@Injectable({providedIn: 'root'})
export class UnitsService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _temperatureUnit = signal<TemperatureUnit>(
    this.loadTemperatureUnit(),
  );
  readonly temperatureUnit = this._temperatureUnit.asReadonly();

  private readonly _distanceUnit = signal<DistanceUnit>(
    this.loadDistanceUnit(),
  );
  readonly distanceUnit = this._distanceUnit.asReadonly();

  setTemperatureUnit(unit: TemperatureUnit): void {
    this._temperatureUnit.set(unit);
    if (this.isBrowser) {
      try {
        localStorage.setItem(TEMP_UNIT_STORAGE_KEY, unit);
      } catch {
        // Ignore storage write errors
      }
    }
  }

  toggleTemperatureUnit(): void {
    this.setTemperatureUnit(this._temperatureUnit() === 'c' ? 'f' : 'c');
  }

  setDistanceUnit(unit: DistanceUnit): void {
    this._distanceUnit.set(unit);
    if (this.isBrowser) {
      try {
        localStorage.setItem(DIST_UNIT_STORAGE_KEY, unit);
      } catch {
        // Ignore storage write errors
      }
    }
  }

  toggleDistanceUnit(): void {
    this.setDistanceUnit(this._distanceUnit() === 'km' ? 'mi' : 'km');
  }

  convertTemp(celsius: number): number {
    return this._temperatureUnit() === 'f'
      ? Math.round((celsius * 9) / 5 + 32)
      : Math.round(celsius);
  }

  formatTemp(celsius: number, withUnit = false): string {
    const value = this.convertTemp(celsius);
    if (!withUnit) return `${value}°`;
    return `${value}°${this._temperatureUnit().toUpperCase()}`;
  }

  convertDistance(km: number): number {
    const safeKm = Math.max(0, km);
    return this._distanceUnit() === 'mi'
      ? Math.round(safeKm * KM_TO_MILES)
      : Math.round(safeKm);
  }

  private loadTemperatureUnit(): TemperatureUnit {
    if (!this.isBrowser) return 'c';
    try {
      const saved = localStorage.getItem(TEMP_UNIT_STORAGE_KEY);
      return isTemperatureUnit(saved) ? saved : 'c';
    } catch {
      return 'c';
    }
  }

  private loadDistanceUnit(): DistanceUnit {
    if (!this.isBrowser) return 'km';
    try {
      const saved = localStorage.getItem(DIST_UNIT_STORAGE_KEY);
      return isDistanceUnit(saved) ? saved : 'km';
    } catch {
      return 'km';
    }
  }
}
