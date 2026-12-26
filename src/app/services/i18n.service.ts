import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {
  DEFAULT_CURRENCY,
  DocumentType,
  ExpenseCategory,
  PackingPresetId,
  TransportMode,
} from '../models/trip.model';
import {AppLocale, EN_MESSAGES, TranslationKey} from '../i18n/en';
import {parseLocalDate} from '../utils/date.utils';
import {UnitsService} from './units.service';

export const LOCALE_STORAGE_KEY = 'tripocarto_locale_v1';

const WEEKDAY_HEADERS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const WEEKDAY_HEADERS_ZH = ['日', '一', '二', '三', '四', '五', '六'] as const;

const COLOR_SWATCH_KEYS: Record<string, TranslationKey> = {
  '#2563eb': 'color.cobalt',
  '#d95d39': 'color.terracotta',
  '#0d9488': 'color.teal',
  '#7c3aed': 'color.violet',
  '#d97706': 'color.amber',
  '#e11d48': 'color.crimson',
  '#334155': 'color.slate',
};

const PRESET_ITEM_SPECS: Record<
  Exclude<PackingPresetId, 'none'>,
  {key: TranslationKey; category: string}[]
> = {
  city: [
    {key: 'preset.city.item1', category: 'Clothing'},
    {key: 'preset.city.item2', category: 'Essentials'},
    {key: 'preset.city.item3', category: 'Electronics'},
    {key: 'preset.city.item4', category: 'Clothing'},
    {key: 'preset.city.item5', category: 'Essentials'},
    {key: 'preset.city.item6', category: 'Toiletries'},
  ],
  beach: [
    {key: 'preset.beach.item1', category: 'Clothing'},
    {key: 'preset.beach.item2', category: 'Toiletries'},
    {key: 'preset.beach.item3', category: 'Essentials'},
    {key: 'preset.beach.item4', category: 'Clothing'},
    {key: 'preset.beach.item5', category: 'Essentials'},
    {key: 'preset.beach.item6', category: 'Toiletries'},
  ],
  international: [
    {key: 'preset.international.item1', category: 'Essentials'},
    {key: 'preset.international.item2', category: 'Electronics'},
    {key: 'preset.international.item3', category: 'Essentials'},
    {key: 'preset.international.item4', category: 'Toiletries'},
    {key: 'preset.international.item5', category: 'Essentials'},
    {key: 'preset.international.item6', category: 'Electronics'},
    {key: 'preset.international.item7', category: 'Electronics'},
  ],
};

function isAppLocale(value: string | null): value is AppLocale {
  return value === 'en' || value === 'zh-CN';
}

@Injectable({providedIn: 'root'})
export class I18nService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly units = inject(UnitsService);

  readonly locale = signal<AppLocale>(this.detectInitialLocale());
  private readonly zhMessages = signal<Record<TranslationKey, string> | null>(
    null,
  );
  readonly isZh = computed(() => this.locale() === 'zh-CN');

  private zhLoadPromise: Promise<Record<TranslationKey, string>> | null = null;

  async init(): Promise<void> {
    if (this.locale() === 'zh-CN') {
      await this.ensureZhLoaded();
    }
    this.syncDocumentMeta();
  }

  async setLocale(next: AppLocale): Promise<void> {
    if (next === 'zh-CN') {
      await this.ensureZhLoaded();
    }
    this.locale.set(next);
    if (this.isBrowser) {
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in private mode or quota limits
      }
    }
    this.syncDocumentMeta();
  }

  async toggleLocale(): Promise<void> {
    await this.setLocale(this.locale() === 'en' ? 'zh-CN' : 'en');
  }

  t(
    key: TranslationKey,
    params?: Record<string, string | number>,
  ): string {
    const activeLocale = this.locale();
    const zh = this.zhMessages();
    const template =
      activeLocale === 'zh-CN' && zh ? zh[key] : EN_MESSAGES[key];

    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, token: string) => {
      const value = params[token];
      return value !== undefined ? String(value) : match;
    });
  }

  // --- Locale-aware Formatters ---
  formatMonthYear(
    date: Date | string,
    style: 'short' | 'long' = 'long',
  ): string {
    const parsed = typeof date === 'string' ? parseLocalDate(date) : date;
    if (!parsed) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      year: 'numeric',
      month: style,
    }).format(parsed);
  }

  formatShortDate(date: Date | string): string {
    const parsed = typeof date === 'string' ? parseLocalDate(date) : date;
    if (!parsed) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  }

  formatMonthDay(date: Date | string): string {
    const parsed = typeof date === 'string' ? parseLocalDate(date) : date;
    if (!parsed) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  }

  formatFullWeekdayDate(date: Date | string): string {
    const parsed = typeof date === 'string' ? parseLocalDate(date) : date;
    if (!parsed) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  }

  formatWeekdayShort(date: Date | string): string {
    const parsed = typeof date === 'string' ? parseLocalDate(date) : date;
    if (!parsed) return '';
    return new Intl.DateTimeFormat(this.locale(), {
      weekday: 'short',
    }).format(parsed);
  }

  formatShortTime(date: Date): string {
    return new Intl.DateTimeFormat(this.locale(), {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  }

  formatTripDateRange(startDate?: string, endDate?: string): string {
    const start = parseLocalDate(startDate);
    const end = parseLocalDate(endDate);

    if (start && end) {
      return `${this.formatShortDate(start)} – ${this.formatShortDate(end)}`;
    }
    if (start) {
      return this.t('map.dateStarts', {date: this.formatShortDate(start)});
    }
    if (end) {
      return this.t('map.dateEnds', {date: this.formatShortDate(end)});
    }
    return '';
  }

  formatDistance(km: number): string {
    const unit = this.units.distanceUnit();
    const rounded = this.units.convertDistance(km);
    const formatted = rounded.toLocaleString(this.locale());
    return unit === 'mi'
      ? this.t('common.distanceUnitMi', {distance: formatted})
      : this.t('common.distanceUnit', {distance: formatted});
  }

  formatTravelDuration(minutes: number): string {
    const rounded = Math.max(1, Math.round(minutes));
    const hours = Math.floor(rounded / 60);
    const mins = rounded % 60;
    if (hours === 0) {
      return this.t('common.durationMins', {mins});
    }
    return this.t('common.durationHoursMins', {hours, mins});
  }

  formatDaysCount(days: number): string {
    return days === 1
      ? this.t('common.daySingular', {count: days})
      : this.t('common.dayPlural', {count: days});
  }

  formatDurationShort(days: number): string {
    return this.t('common.dayShort', {count: days});
  }

  formatNightsCount(nights: number): string {
    return nights === 1
      ? this.t('common.nightSingular', {count: nights})
      : this.t('common.nightPlural', {count: nights});
  }

  formatDayDelta(deltaDays: number): string {
    const abs = Math.abs(Math.trunc(deltaDays));
    return deltaDays >= 0
      ? this.t('common.deltaDaysPlus', {count: abs})
      : this.t('common.deltaDaysMinus', {count: abs});
  }

  formatCurrency(
    amount: number,
    currency: string = DEFAULT_CURRENCY,
    compact = false,
  ): string {
    const safeCode = (currency || DEFAULT_CURRENCY).trim().toUpperCase();
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    try {
      return new Intl.NumberFormat(this.locale(), {
        style: 'currency',
        currency: safeCode,
        ...(compact ? {maximumFractionDigits: 0} : {}),
      }).format(safeAmount);
    } catch {
      return `${safeCode} ${safeAmount.toFixed(compact ? 0 : 2)}`;
    }
  }

  getCurrencySymbol(currency: string = DEFAULT_CURRENCY): string {
    const safeCode = (currency || DEFAULT_CURRENCY).trim().toUpperCase();
    try {
      const parts = new Intl.NumberFormat(this.locale(), {
        style: 'currency',
        currency: safeCode,
        currencyDisplay: 'narrowSymbol',
      }).formatToParts(0);
      return parts.find(p => p.type === 'currency')?.value ?? safeCode;
    } catch {
      return safeCode;
    }
  }

  getWeekdayHeaders(): readonly string[] {
    return this.isZh() ? WEEKDAY_HEADERS_ZH : WEEKDAY_HEADERS_EN;
  }

  // --- Display Label Mappers (storage stays canonical EN enums) ---
  getStatusLabel(status: 'planned' | 'past'): string {
    return status === 'past' ? this.t('common.past') : this.t('common.planned');
  }

  getExpenseCategoryLabel(category: ExpenseCategory): string {
    switch (category) {
      case 'Transport':
        return this.t('expenseCat.Transport');
      case 'Accommodation':
        return this.t('expenseCat.Accommodation');
      case 'Food':
        return this.t('expenseCat.Food');
      case 'Activities':
        return this.t('expenseCat.Activities');
      case 'Other':
      default:
        return this.t('expenseCat.Other');
    }
  }

  getDocumentTypeLabel(type: DocumentType): string {
    switch (type) {
      case 'Flight':
        return this.t('docType.Flight');
      case 'Train':
        return this.t('docType.Train');
      case 'Hotel':
        return this.t('docType.Hotel');
      case 'Car Rental':
        return this.t('docType.Car Rental');
      case 'Tour':
        return this.t('docType.Tour');
      case 'Visa':
        return this.t('docType.Visa');
      case 'Insurance':
        return this.t('docType.Insurance');
      case 'Other':
      default:
        return this.t('docType.Other');
    }
  }

  getTransportModeLabel(mode?: TransportMode): string {
    switch (mode) {
      case 'flight':
        return this.t('transport.flight');
      case 'train':
        return this.t('transport.train');
      case 'drive':
        return this.t('transport.drive');
      case 'ferry':
        return this.t('transport.ferry');
      case 'walk':
        return this.t('transport.walk');
      default:
        return this.t('transport.none');
    }
  }

  getPackingCategoryLabel(category: string): string {
    switch (category) {
      case 'Essentials':
        return this.t('packingCat.Essentials');
      case 'Clothing':
        return this.t('packingCat.Clothing');
      case 'Toiletries':
        return this.t('packingCat.Toiletries');
      case 'Electronics':
        return this.t('packingCat.Electronics');
      case 'Other':
      default:
        return this.t('packingCat.Other');
    }
  }

  getWeatherDescription(code: number): string {
    switch (code) {
      case 0:
        return this.t('weather.0');
      case 1:
        return this.t('weather.1');
      case 2:
        return this.t('weather.2');
      case 3:
        return this.t('weather.3');
      case 45:
      case 48:
        return this.t('weather.45');
      case 51:
      case 53:
      case 55:
        return this.t('weather.51');
      case 56:
      case 57:
        return this.t('weather.56');
      case 61:
      case 63:
      case 65:
        return this.t('weather.61');
      case 66:
      case 67:
        return this.t('weather.66');
      case 71:
      case 73:
      case 75:
        return this.t('weather.71');
      case 77:
        return this.t('weather.77');
      case 80:
      case 81:
      case 82:
        return this.t('weather.80');
      case 85:
      case 86:
        return this.t('weather.85');
      case 95:
        return this.t('weather.95');
      case 96:
      case 99:
        return this.t('weather.96');
      default:
        return this.t('weather.unknown');
    }
  }

  getColorSwatchLabel(hex: string): string {
    const key = COLOR_SWATCH_KEYS[hex.toLowerCase()];
    return key ? this.t(key) : hex;
  }

  getPackingPresetLabel(id: PackingPresetId): string {
    switch (id) {
      case 'city':
        return this.t('preset.city');
      case 'beach':
        return this.t('preset.beach');
      case 'international':
        return this.t('preset.international');
      case 'none':
      default:
        return this.t('preset.none');
    }
  }

  getPackingPresetItems(
    id: Exclude<PackingPresetId, 'none'>,
  ): {name: string; category: string}[] {
    return PRESET_ITEM_SPECS[id].map(spec => ({
      name: this.t(spec.key),
      category: spec.category,
    }));
  }

  private detectInitialLocale(): AppLocale {
    if (!this.isBrowser) return 'en';
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (isAppLocale(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    const browserLang =
      typeof navigator !== 'undefined' ? navigator.language?.toLowerCase() : '';
    return browserLang?.startsWith('zh') ? 'zh-CN' : 'en';
  }

  private async ensureZhLoaded(): Promise<Record<TranslationKey, string>> {
    const cached = this.zhMessages();
    if (cached) return cached;
    if (!this.zhLoadPromise) {
      this.zhLoadPromise = import('../i18n/zh-CN').then(module => {
        this.zhMessages.set(module.ZH_CN_MESSAGES);
        return module.ZH_CN_MESSAGES;
      });
    }
    return this.zhLoadPromise;
  }

  private syncDocumentMeta(): void {
    if (!this.isBrowser) return;
    document.documentElement.lang = this.locale();
    document.title = this.t('brand.pageTitle');
  }
}
