import {TranslationKey} from '../i18n/en';

export function getWeatherIcon(code: number): string {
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

export function getWeatherTranslationKey(code: number): TranslationKey {
  switch (code) {
    case 0:
      return 'weather.0';
    case 1:
      return 'weather.1';
    case 2:
      return 'weather.2';
    case 3:
      return 'weather.3';
    case 45:
    case 48:
      return 'weather.45';
    case 51:
    case 53:
    case 55:
      return 'weather.51';
    case 56:
    case 57:
      return 'weather.56';
    case 61:
    case 63:
    case 65:
      return 'weather.61';
    case 66:
    case 67:
      return 'weather.66';
    case 71:
    case 73:
    case 75:
      return 'weather.71';
    case 77:
      return 'weather.77';
    case 80:
    case 81:
    case 82:
      return 'weather.80';
    case 85:
    case 86:
      return 'weather.85';
    case 95:
      return 'weather.95';
    case 96:
    case 99:
      return 'weather.96';
    default:
      return 'weather.unknown';
  }
}
