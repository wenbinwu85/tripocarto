import {Injectable, PLATFORM_ID, inject} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {Observable, catchError, map, of, timeout} from 'rxjs';
import {DEFAULT_CURRENCY, Expense} from '../models/trip.model';

const HTTP_TIMEOUT_MS = 10_000;

export const FX_CACHE_STORAGE_KEY = 'tripocarto_fx_v1';

const FX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 155,
  CNY: 7.25,
  CAD: 1.4,
  AUD: 1.54,
  CHF: 0.88,
  KRW: 1400,
  SGD: 1.34,
  HKD: 7.78,
  THB: 34.5,
  MXN: 20.1,
  NZD: 1.7,
};

export interface ExchangeRateResult {
  rate: number;
  source: 'live' | 'cache' | 'fallback';
  updatedAt?: string;
}

interface FxCacheEntry {
  date: string;
  fetchedAt: number;
  rates: Record<string, number>;
}

type FxCacheMap = Record<string, FxCacheEntry>;

interface FrankfurterResponse {
  base?: string;
  date?: string;
  rates?: Record<string, number>;
}

function roundRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1;
  if (rate < 0.1) return Number(rate.toFixed(6));
  if (rate < 10) return Number(rate.toFixed(4));
  return Number(rate.toFixed(2));
}

/**
 * Converts an expense amount into the trip's home currency using its stored exchangeRate.
 */
export function getExpenseHomeAmount(
  expense: Expense,
  homeCurrency: string = DEFAULT_CURRENCY,
): number {
  const safeHome = (homeCurrency || DEFAULT_CURRENCY).trim().toUpperCase();
  const expCurrency = expense.currency?.trim().toUpperCase();
  if (!expCurrency || expCurrency === safeHome) {
    return expense.amount;
  }
  const rate =
    expense.exchangeRate &&
    Number.isFinite(expense.exchangeRate) &&
    expense.exchangeRate > 0
      ? expense.exchangeRate
      : 1;
  return expense.amount * rate;
}

@Injectable({providedIn: 'root'})
export class CurrencyService {
  private readonly http = inject(HttpClient);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private cache: FxCacheMap | null = null;

  getRate(from: string, to: string): Observable<ExchangeRateResult> {
    const base = from.trim().toUpperCase();
    const target = to.trim().toUpperCase();

    if (!base || !target || base === target) {
      return of({rate: 1, source: 'cache'});
    }

    const freshCached = this.lookupCache(base, target, false);
    if (freshCached) {
      return of(freshCached);
    }

    const url = `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`;
    return this.http.get<FrankfurterResponse>(url).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map(response => {
        const rates = response.rates;
        if (rates && typeof rates === 'object') {
          this.saveCacheEntry(base, response.date ?? '', rates);
          const direct = rates[target];
          if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
            return {
              rate: roundRate(direct),
              source: 'live' as const,
              updatedAt: response.date,
            };
          }
        }
        return this.resolveOfflineRate(base, target);
      }),
      catchError(() => of(this.resolveOfflineRate(base, target))),
    );
  }

  private resolveOfflineRate(base: string, target: string): ExchangeRateResult {
    const staleCached = this.lookupCache(base, target, true);
    if (staleCached) {
      return staleCached;
    }

    const fromUsd = FALLBACK_USD_RATES[base];
    const toUsd = FALLBACK_USD_RATES[target];
    if (fromUsd && toUsd) {
      return {
        rate: roundRate(toUsd / fromUsd),
        source: 'fallback',
      };
    }

    return {rate: 1, source: 'fallback'};
  }

  private lookupCache(
    base: string,
    target: string,
    allowStale: boolean,
  ): ExchangeRateResult | null {
    const cache = this.loadCache();
    const now = Date.now();

    const directEntry = cache[base];
    if (
      directEntry &&
      (allowStale || now - directEntry.fetchedAt < FX_CACHE_TTL_MS)
    ) {
      const directRate = directEntry.rates[target];
      if (
        typeof directRate === 'number' &&
        Number.isFinite(directRate) &&
        directRate > 0
      ) {
        return {
          rate: roundRate(directRate),
          source: 'cache',
          updatedAt: directEntry.date || undefined,
        };
      }
    }

    const inverseEntry = cache[target];
    if (
      inverseEntry &&
      (allowStale || now - inverseEntry.fetchedAt < FX_CACHE_TTL_MS)
    ) {
      const inverseRate = inverseEntry.rates[base];
      if (
        typeof inverseRate === 'number' &&
        Number.isFinite(inverseRate) &&
        inverseRate > 0
      ) {
        return {
          rate: roundRate(1 / inverseRate),
          source: 'cache',
          updatedAt: inverseEntry.date || undefined,
        };
      }
    }

    return null;
  }

  private loadCache(): FxCacheMap {
    if (this.cache) return this.cache;
    if (!this.isBrowser) {
      this.cache = {};
      return this.cache;
    }
    try {
      const raw = localStorage.getItem(FX_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as FxCacheMap;
          return this.cache;
        }
      }
    } catch {
      // Ignore malformed cache
    }
    this.cache = {};
    return this.cache;
  }

  private saveCacheEntry(
    base: string,
    date: string,
    rates: Record<string, number>,
  ): void {
    const cache = this.loadCache();
    cache[base] = {
      date,
      fetchedAt: Date.now(),
      rates,
    };
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(FX_CACHE_STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore storage errors (quota/private mode)
    }
  }
}
