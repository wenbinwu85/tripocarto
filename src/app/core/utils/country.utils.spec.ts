import {describe, expect, it} from 'vitest';
import {
  extractTrailingCountrySegment,
  resolveCountryIsoCode,
} from './country.utils';

function makeStopRef(overrides: {
  name?: string;
  countryCode?: string;
  countryName?: string;
}) {
  return {
    name: 'Unknown',
    ...overrides,
  };
}

describe('country.utils', () => {
  it('prefers valid ISO countryCode', () => {
    expect(resolveCountryIsoCode(makeStopRef({countryCode: 'jp'}))).toBe('JP');
    expect(resolveCountryIsoCode(makeStopRef({countryCode: 'JPN', name: 'Tokyo, Japan'}))).toBe('JP');
  });

  it('resolves EN and ZH country names and trailing segments', () => {
    expect(resolveCountryIsoCode(makeStopRef({countryName: 'United Kingdom'}))).toBe('GB');
    expect(resolveCountryIsoCode(makeStopRef({name: '大阪，日本'}))).toBe('JP');
    expect(resolveCountryIsoCode(makeStopRef({name: 'Paris, France'}))).toBe('FR');
    expect(resolveCountryIsoCode(makeStopRef({name: 'Reykjavik'}))).toBeNull();
  });

  it('extracts trailing country segment across ASCII and full-width commas', () => {
    expect(extractTrailingCountrySegment('Osaka, Japan')).toBe('Japan');
    expect(extractTrailingCountrySegment('大阪，日本')).toBe('日本');
    expect(extractTrailingCountrySegment('   ')).toBeNull();
  });
});
