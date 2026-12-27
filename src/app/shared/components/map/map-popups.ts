import {BucketList, BucketListItem, Location, Trip} from '../../../core/models/trip.model';
import {I18nService} from '../../../core/services/i18n.service';
import {UnitsService} from '../../../core/services/units.service';
import {DailyWeather} from '../../../core/services/weather.service';
import {ActivityPinItem} from '../../../core/utils/activity-map.utils';
import {escapeHtml, sanitizeHexColor} from '../../../core/utils/sanitize.utils';

export function buildTripPopupHtml(
  trip: Trip,
  loc: Location,
  weatherHtml: string,
  i18n: I18nService,
): string {
  const safeColor = sanitizeHexColor(trip.color);
  const safeTripName = escapeHtml(trip.name);
  const safeDescription = trip.description ? escapeHtml(trip.description) : '';
  const safeLocName = escapeHtml(loc.name);
  const safeTripId = encodeURIComponent(trip.id);
  const statusLabel = escapeHtml(i18n.getStatusLabel(trip.status));
  const viewTripLabel = escapeHtml(i18n.t('map.viewTrip'));
  const statusClasses =
    trip.status === 'past'
      ? 'bg-slate-900/6 text-slate-600'
      : 'bg-[#d95d39]/12 text-[#b84323]';

  return `
      <div class="p-3.5 min-w-[200px] max-w-[250px]">
        <div class="flex items-center gap-2 mb-1.5 pr-4">
          <span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${safeColor}"></span>
          <h3 class="font-serif font-semibold text-slate-900 text-sm truncate" title="${safeTripName}">${safeTripName}</h3>
        </div>
        ${safeDescription ? `<p class="text-xs text-slate-500 line-clamp-2 mb-2 leading-relaxed">${safeDescription}</p>` : ''}
        <p class="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
          <span class="material-icons text-[#d95d39]" style="font-size: 13px;">place</span> ${safeLocName}
        </p>
        ${weatherHtml}
        <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-900/8">
          <span class="font-mono text-[9px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full ${statusClasses}">${statusLabel}</span>
          <a href="trip/${safeTripId}" class="js-view-trip-link -mr-1 inline-flex min-h-9 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-900 transition-colors hover:text-[#d95d39]">
            ${viewTripLabel} <span class="material-icons" style="font-size: 14px;">arrow_forward</span>
          </a>
        </div>
      </div>
    `;
}

export function buildLoadingWeatherHtml(i18n: I18nService): string {
  const label = escapeHtml(i18n.t('map.loadingWeather'));
  return `
      <div class="mt-2 pt-2 border-t border-slate-900/8 min-h-[48px] flex items-center justify-center">
        <span class="text-xs text-slate-400 flex items-center gap-1">
          <span class="material-icons animate-spin" style="font-size: 14px;">refresh</span> ${label}
        </span>
      </div>
    `;
}

export function buildUnavailableWeatherHtml(i18n: I18nService): string {
  const label = escapeHtml(i18n.t('map.weatherUnavailable'));
  return `<div class="mt-2 pt-2 border-t border-slate-900/8"><p class="text-xs text-slate-500 italic">${label}</p></div>`;
}

export function buildForecastWeatherHtml(
  forecast: DailyWeather[],
  tempUnit: string,
  i18n: I18nService,
  units: UnitsService,
): string {
  const forecastLabel = escapeHtml(i18n.t('map.forecast'));
  const daysHtml = forecast
    .slice(0, 3)
    .map(day => {
      const label = escapeHtml(i18n.formatWeekdayShort(day.date));
      const icon = escapeHtml(day.icon);
      const desc = escapeHtml(i18n.getWeatherDescription(day.weatherCode));
      return `
        <div class="flex flex-col items-center justify-center min-w-[46px] p-1.5 rounded-lg bg-[#f3f0ea]/80 border border-slate-900/6">
          <span class="font-mono text-[9.5px] font-medium text-slate-500 mb-0.5">${label}</span>
          <span class="material-icons text-slate-700 mb-0.5" style="font-size: 14px;" title="${desc}">${icon}</span>
          <div class="flex gap-1 font-mono text-[10px]">
            <span class="font-semibold text-slate-900">${units.formatTemp(day.maxTemp)}</span>
            <span class="text-slate-400">${units.formatTemp(day.minTemp)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="mt-2 pt-2 border-t border-slate-900/8 w-full">
      <p class="font-mono text-[9.5px] uppercase tracking-wider font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
        <span class="material-icons" style="font-size: 12px;">cloud</span> ${forecastLabel} (&deg;${tempUnit.toUpperCase()})
      </p>
      <div class="flex gap-1.5">
        ${daysHtml}
      </div>
    </div>
  `;
}

export function buildBucketPopupHtml(
  list: BucketList,
  item: BucketListItem,
  i18n: I18nService,
): string {
  const listColor = sanitizeHexColor(list.color, '#d95d39');
  const safeListName = escapeHtml(list.name);
  const safeItemName = escapeHtml(item.name);
  const wikiHost = i18n.isZh() ? 'zh.wikipedia.org' : 'en.wikipedia.org';
  const wikiLabel = escapeHtml(i18n.t('map.wikipedia'));
  const wikiUrl = `https://${wikiHost}/wiki/Special:Search?search=${encodeURIComponent(item.name)}`;

  return `
    <div class="p-3.5 min-w-[180px] max-w-[235px]">
      <div class="flex items-center gap-2 mb-2 pr-4">
        <span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${listColor}"></span>
        <h3 class="font-serif font-semibold text-slate-900 text-sm truncate" title="${safeItemName}">${safeItemName}</h3>
      </div>
      <span class="inline-block px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase rounded-full tracking-wider mb-2" style="background-color: ${listColor}22; color: ${listColor}">${safeListName}</span>
      <div class="mt-2 pt-2 border-t border-slate-900/8">
        <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="text-xs text-slate-800 hover:text-[#d95d39] flex items-center gap-1 font-medium transition-colors">
          <span class="material-icons" style="font-size: 14px;">travel_explore</span> ${wikiLabel}
        </a>
      </div>
    </div>
  `;
}

export function buildActivityPopupHtml(
  pin: ActivityPinItem,
  i18n: I18nService,
): string {
  const dayBadge = escapeHtml(i18n.t('map.activityDayBadge', {day: pin.dayIndex}));
  const dayDateLabel = escapeHtml(i18n.formatMonthDay(pin.dayDate));
  const timePill = pin.activity.time
    ? `<span class="rounded bg-slate-900/8 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">${escapeHtml(pin.activity.time)}</span>`
    : '';
  const safeTitle = escapeHtml(pin.activity.title);
  const safePlace = pin.activity.placeName
    ? `<p class="text-[11px] font-medium text-slate-700 mt-1 flex items-center gap-1"><span class="material-icons text-[#d95d39]" style="font-size: 12px;">place</span><span>${escapeHtml(pin.activity.placeName)}</span></p>`
    : '';
  const safeDesc = pin.activity.description
    ? `<p class="text-[11px] text-slate-500 mt-1 leading-relaxed">${escapeHtml(pin.activity.description)}</p>`
    : '';
  const parentBadge = pin.parentStop
    ? `<div class="mt-2 pt-1.5 border-t border-slate-900/8 font-mono text-[9.5px] text-slate-500">${escapeHtml(pin.parentStop.name)}</div>`
    : '';

  return `
    <div class="p-3 min-w-[190px] max-w-[250px]">
      <div class="flex items-center gap-1.5 mb-1 pr-4">
        <span class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white" style="background-color: ${pin.color}">${dayBadge}</span>
        <span class="font-mono text-[9.5px] text-slate-500">${dayDateLabel}</span>
        ${timePill}
      </div>
      <h3 class="font-serif font-semibold text-slate-900 text-xs leading-snug">${safeTitle}</h3>
      ${safePlace}
      ${safeDesc}
      ${parentBadge}
    </div>
  `;
}
