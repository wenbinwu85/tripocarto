import {TestBed} from '@angular/core/testing';
import {I18nService} from './i18n.service';
import {
  DIST_UNIT_STORAGE_KEY,
  TEMP_UNIT_STORAGE_KEY,
  UnitsService,
} from './units.service';

describe('UnitsService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('defaults to Celsius and kilometers', () => {
    const units = TestBed.inject(UnitsService);
    expect(units.temperatureUnit()).toBe('c');
    expect(units.distanceUnit()).toBe('km');
  });

  it('converts and formats temperatures in Celsius and Fahrenheit', () => {
    const units = TestBed.inject(UnitsService);

    expect(units.convertTemp(0)).toBe(0);
    expect(units.convertTemp(20.4)).toBe(20);
    expect(units.formatTemp(20)).toBe('20°');
    expect(units.formatTemp(20, true)).toBe('20°C');

    units.setTemperatureUnit('f');
    expect(localStorage.getItem(TEMP_UNIT_STORAGE_KEY)).toBe('f');
    expect(units.convertTemp(0)).toBe(32);
    expect(units.convertTemp(20)).toBe(68);
    expect(units.convertTemp(-4)).toBe(25);
    expect(units.formatTemp(20)).toBe('68°');
    expect(units.formatTemp(20, true)).toBe('68°F');

    units.toggleTemperatureUnit();
    expect(units.temperatureUnit()).toBe('c');
    expect(localStorage.getItem(TEMP_UNIT_STORAGE_KEY)).toBe('c');
  });

  it('converts distances and persists preference', () => {
    const units = TestBed.inject(UnitsService);

    expect(units.convertDistance(100)).toBe(100);
    expect(units.convertDistance(-10)).toBe(0);

    units.setDistanceUnit('mi');
    expect(localStorage.getItem(DIST_UNIT_STORAGE_KEY)).toBe('mi');
    expect(units.convertDistance(100)).toBe(62);
    expect(units.convertDistance(1449)).toBe(900);

    units.toggleDistanceUnit();
    expect(units.distanceUnit()).toBe('km');
    expect(localStorage.getItem(DIST_UNIT_STORAGE_KEY)).toBe('km');
  });

  it('restores saved unit preferences from localStorage', () => {
    localStorage.setItem(TEMP_UNIT_STORAGE_KEY, 'f');
    localStorage.setItem(DIST_UNIT_STORAGE_KEY, 'mi');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});

    const units = TestBed.inject(UnitsService);
    expect(units.temperatureUnit()).toBe('f');
    expect(units.distanceUnit()).toBe('mi');
  });

  it('integrates distance unit with I18nService.formatDistance in EN and zh-CN', async () => {
    const units = TestBed.inject(UnitsService);
    const i18n = TestBed.inject(I18nService);
    await i18n.init();

    expect(i18n.formatDistance(1449)).toBe('1,449 km');
    units.setDistanceUnit('mi');
    expect(i18n.formatDistance(1449)).toBe('900 mi');

    await i18n.setLocale('zh-CN');
    expect(i18n.formatDistance(1449)).toBe('900 英里');
    units.setDistanceUnit('km');
    expect(i18n.formatDistance(1449)).toBe('1,449 公里');
  });
});
