import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {EN_MESSAGES, type TranslationKey} from '../i18n/en';
import {ZH_CN_MESSAGES} from '../i18n/zh-CN';
import {I18nService, LOCALE_STORAGE_KEY} from './i18n.service';

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{(\w+)\}/g) ?? [];
  return [...matches].sort();
}

describe('I18nService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    document.title = 'Tripocarto';
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  it('defaults to English Tripocarto, switches to zh-CN 程图, persists, and toggles back', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.init();

    expect(i18n.locale()).toBe('en');
    expect(i18n.isZh()).toBe(false);
    expect(i18n.t('brand.name')).toBe('Tripocarto');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Tripocarto — Atlas Journal');

    await i18n.setLocale('zh-CN');
    expect(i18n.locale()).toBe('zh-CN');
    expect(i18n.isZh()).toBe(true);
    expect(i18n.t('brand.name')).toBe('程图');
    expect(i18n.t('brand.subtitle')).toBe('旅程图志');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.title).toBe('程图 — 旅程图志');

    await i18n.toggleLocale();
    expect(i18n.locale()).toBe('en');
    expect(i18n.t('brand.name')).toBe('Tripocarto');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
  });

  it('has 100% key parity, non-empty strings, and placeholder parity between en and zh-CN', () => {
    const enKeys = Object.keys(EN_MESSAGES) as TranslationKey[];
    const zhKeys = Object.keys(ZH_CN_MESSAGES) as TranslationKey[];

    expect(zhKeys.sort()).toEqual([...enKeys].sort());

    for (const key of enKeys) {
      expect(EN_MESSAGES[key].trim().length, `EN empty: ${key}`).toBeGreaterThan(0);
      expect(ZH_CN_MESSAGES[key].trim().length, `ZH empty: ${key}`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(ZH_CN_MESSAGES[key]),
        `Placeholder mismatch for ${key}`,
      ).toEqual(extractPlaceholders(EN_MESSAGES[key]));
    }
  });

  it('formats dates, distances, days, headers, labels, weather, and presets per locale', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.init();

    // English assertions
    expect(i18n.formatDistance(1449)).toBe('1,449 km');
    expect(i18n.formatDaysCount(1)).toBe('1 day');
    expect(i18n.formatDaysCount(4)).toBe('4 days');
    expect(i18n.formatDurationShort(4)).toBe('4d');
    expect(i18n.getWeekdayHeaders()).toEqual(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']);
    expect(i18n.getExpenseCategoryLabel('Food')).toBe('Food');
    expect(i18n.getDocumentTypeLabel('Flight')).toBe('Flight');
    expect(i18n.getDocumentTypeLabel('Train')).toBe('Train');
    expect(i18n.getDocumentTypeLabel('Visa')).toBe('Visa');
    expect(i18n.getDocumentTypeLabel('Insurance')).toBe('Insurance');
    expect(i18n.getTransportModeLabel('train')).toBe('Train');
    expect(i18n.getTransportModeLabel(undefined)).toBe('Not set');
    expect(i18n.formatNightsCount(1)).toBe('1 night');
    expect(i18n.formatNightsCount(3)).toBe('3 nights');
    expect(i18n.formatDayDelta(5)).toBe('+5d');
    expect(i18n.formatDayDelta(-2)).toBe('-2d');
    expect(i18n.getPackingCategoryLabel('Essentials')).toBe('Essentials');
    expect(i18n.getWeatherDescription(0)).toBe('Clear sky');
    expect(i18n.getPackingPresetItems('city').length).toBe(6);
    expect(i18n.formatTripDateRange('2027-06-10', '2027-06-13')).toContain('Jun 10, 2027');

    // Chinese assertions
    await i18n.setLocale('zh-CN');
    expect(i18n.formatDistance(1449)).toBe('1,449 公里');
    expect(i18n.formatDaysCount(4)).toBe('4 天');
    expect(i18n.formatDurationShort(4)).toBe('4天');
    expect(i18n.getWeekdayHeaders()).toEqual(['日', '一', '二', '三', '四', '五', '六']);
    expect(i18n.getExpenseCategoryLabel('Food')).toBe('餐饮');
    expect(i18n.getDocumentTypeLabel('Flight')).toBe('航班');
    expect(i18n.getDocumentTypeLabel('Train')).toBe('火车');
    expect(i18n.getDocumentTypeLabel('Visa')).toBe('签证');
    expect(i18n.getDocumentTypeLabel('Insurance')).toBe('保险');
    expect(i18n.getTransportModeLabel('flight')).toBe('飞机');
    expect(i18n.formatNightsCount(3)).toBe('3 晚');
    expect(i18n.formatDayDelta(5)).toBe('+5 天');
    expect(i18n.formatDayDelta(-2)).toBe('-2 天');
    expect(i18n.getPackingCategoryLabel('Essentials')).toBe('必备');
    expect(i18n.getWeatherDescription(0)).toBe('晴朗');
    const zhCityItems = i18n.getPackingPresetItems('city');
    expect(zhCityItems.length).toBe(6);
    expect(zhCityItems[0].category).toBe('Clothing');
    expect(zhCityItems[0].name).toBe('舒适步行鞋');
    expect(i18n.formatTripDateRange('2027-06-10', '2027-06-13')).toContain('2027年6月10日');
  });

  it('formats currencies and narrow currency symbols across EN and zh-CN', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.init();

    expect(i18n.getCurrencySymbol('USD')).toBe('$');
    expect(i18n.getCurrencySymbol('EUR')).toBe('€');
    expect(i18n.getCurrencySymbol('JPY')).toBe('¥');
    expect(i18n.getCurrencySymbol('CNY')).toBe('¥');

    expect(i18n.formatCurrency(1234.5, 'USD')).toBe('$1,234.50');
    expect(i18n.formatCurrency(1234.5, 'USD', true)).toBe('$1,235');
    expect(i18n.formatCurrency(8500, 'JPY', true)).toBe('¥8,500');
    expect(i18n.formatCurrency(100, 'EUR')).toContain('100.00');
    expect(i18n.formatCurrency(100, 'EUR')).toContain('€');

    await i18n.setLocale('zh-CN');
    expect(i18n.formatCurrency(1234.5, 'USD')).toContain('1,234.50');
    expect(i18n.formatCurrency(1234.5, 'USD')).toContain('$');
    expect(i18n.formatCurrency(8500, 'JPY', true)).toContain('8,500');
    expect(i18n.formatCurrency(250, 'CNY')).toContain('250.00');
    expect(i18n.formatCurrency(250, 'CNY')).toContain('¥');
  });
});
