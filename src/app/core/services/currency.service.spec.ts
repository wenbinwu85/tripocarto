import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {
  CurrencyService,
  FX_CACHE_STORAGE_KEY,
  getExpenseHomeAmount,
} from './currency.service';

describe('CurrencyService', () => {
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

  it('returns rate 1 without HTTP calls when source and target currencies match', async () => {
    const service = TestBed.inject(CurrencyService);
    const result = await firstValueFrom(service.getRate('usd', 'USD'));
    expect(result).toEqual({rate: 1, source: 'cache'});
    httpTesting.expectNone(() => true);
  });

  it('fetches live Frankfurter rate, caches it, and reuses direct and inverse cache entries', async () => {
    const service = TestBed.inject(CurrencyService);

    const livePromise = firstValueFrom(service.getRate('JPY', 'USD'));
    const req = httpTesting.expectOne(
      'https://api.frankfurter.dev/v1/latest?base=JPY',
    );
    req.flush({
      base: 'JPY',
      date: '2026-12-24',
      rates: {USD: 0.006452, EUR: 0.005921},
    });

    const liveResult = await livePromise;
    expect(liveResult).toEqual({
      rate: 0.006452,
      source: 'live',
      updatedAt: '2026-12-24',
    });

    // Stored in localStorage under FX_CACHE_STORAGE_KEY
    const rawCache = localStorage.getItem(FX_CACHE_STORAGE_KEY);
    expect(rawCache).not.toBeNull();
    expect(JSON.parse(rawCache!)).toHaveProperty('JPY');

    // Direct cache hit -> no HTTP call
    const directCached = await firstValueFrom(service.getRate('JPY', 'USD'));
    expect(directCached).toEqual({
      rate: 0.006452,
      source: 'cache',
      updatedAt: '2026-12-24',
    });

    // Inverse cache hit (USD -> JPY) -> no HTTP call
    const inverseCached = await firstValueFrom(service.getRate('USD', 'JPY'));
    expect(inverseCached.source).toBe('cache');
    expect(inverseCached.updatedAt).toBe('2026-12-24');
    expect(inverseCached.rate).toBeCloseTo(154.99, 1);
    httpTesting.expectNone(() => true);
  });

  it('falls back to stale cache when HTTP fails, or built-in rates when no cache exists', async () => {
    // Seed stale cache before injecting service
    localStorage.setItem(
      FX_CACHE_STORAGE_KEY,
      JSON.stringify({
        EUR: {
          date: '2026-01-01',
          fetchedAt: Date.now() - 48 * 60 * 60 * 1000,
          rates: {USD: 1.07},
        },
      }),
    );

    const serviceWithStale = TestBed.inject(CurrencyService);
    const stalePromise = firstValueFrom(serviceWithStale.getRate('EUR', 'USD'));
    const staleReq = httpTesting.expectOne(
      'https://api.frankfurter.dev/v1/latest?base=EUR',
    );
    staleReq.error(new ProgressEvent('error'));
    expect(await stalePromise).toEqual({
      rate: 1.07,
      source: 'cache',
      updatedAt: '2026-01-01',
    });

    // No cache at all -> fallback table
    TestBed.resetTestingModule();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);

    const freshService = TestBed.inject(CurrencyService);
    const fallbackPromise = firstValueFrom(freshService.getRate('JPY', 'USD'));
    const fallbackReq = httpTesting.expectOne(
      'https://api.frankfurter.dev/v1/latest?base=JPY',
    );
    fallbackReq.error(new ProgressEvent('error'));
    const fallbackResult = await fallbackPromise;
    expect(fallbackResult.source).toBe('fallback');
    expect(fallbackResult.rate).toBeGreaterThan(0);
    expect(fallbackResult.rate).toBeCloseTo(1 / 155, 5);
  });

  it('computes home currency amounts accurately with getExpenseHomeAmount', () => {
    const baseExpense = {
      id: 'e1',
      amount: 1000,
      category: 'Food' as const,
      description: 'Ramen',
      date: '2027-04-12',
    };

    // No currency (defaults to home)
    expect(getExpenseHomeAmount(baseExpense, 'USD')).toBe(1000);
    // Same currency as home ignores exchangeRate
    expect(
      getExpenseHomeAmount(
        {...baseExpense, currency: 'usd', exchangeRate: 2},
        'USD',
      ),
    ).toBe(1000);
    // Valid foreign currency and rate
    expect(
      getExpenseHomeAmount(
        {...baseExpense, currency: 'JPY', exchangeRate: 0.0065},
        'USD',
      ),
    ).toBeCloseTo(6.5, 4);
    // Missing or invalid rates fall back to 1
    expect(
      getExpenseHomeAmount({...baseExpense, currency: 'JPY'}, 'USD'),
    ).toBe(1000);
    expect(
      getExpenseHomeAmount(
        {...baseExpense, currency: 'JPY', exchangeRate: -1},
        'USD',
      ),
    ).toBe(1000);
    expect(
      getExpenseHomeAmount(
        {...baseExpense, currency: 'JPY', exchangeRate: 0},
        'USD',
      ),
    ).toBe(1000);
    expect(
      getExpenseHomeAmount(
        {...baseExpense, currency: 'JPY', exchangeRate: Number.NaN},
        'USD',
      ),
    ).toBe(1000);
  });
});
