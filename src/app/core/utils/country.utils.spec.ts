import {describe, expect, it} from 'vitest';
import {Location} from '../models/trip.model';
import {
  extractTrailingCountrySegment,
  resolveCountryIsoCode,
} from './country.utils';

function makeLoc(overrides: Partial<Location>): Location {
  return {
    id: 'l1',
    name: 'Unknown',
    lat: 0,
    lng: 0,
    order: 0,
    ...overrides,
  };
}

describe('country.utils', () => {
  it('prefers valid ISO countryCode', () => {
    expect(resolveCountryIsoCode(makeLoc({countryCode: 'jp'}))).toBe('JP');
    expect(resolveCountryIsoCode(makeLoc({countryCode: 'JPN', name: 'Tokyo, Japan'}))).toBe('JP');
  });

  it('resolves EN and ZH country names and trailing segments', () => {
    expect(resolveCountryIsoCode(makeLoc({countryName: 'United Kingdom'}))).toBe('GB');
    expect(resolveCountryIsoCode(makeLoc({name: '大阪，日本'}))).toBe('JP');
    expect(resolveCountryIsoCode(makeLoc({name: 'Paris, France'}))).toBe('FR');
    expect(resolveCountryIsoCode(makeLoc({name: 'Reykjavik'}))).toBeNull();
  });

  it('extracts trailing country segment across ASCII and full-width commas', () => {
    expect(extractTrailingCountrySegment('Osaka, Japan')).toBe('Japan');
    expect(extractTrailingCountrySegment('大阪，日本')).toBe('日本');
    expect(extractTrailingCountrySegment('   ')).toBeNull();
  });
});
