import {
  ActivityCategory,
  BucketList,
  BucketListItem,
  Trip,
  TripStop,
} from '../../../core/models/trip.model';
import {TranslationKey} from '../../../core/i18n/en';
import {I18nService} from '../../../core/services/i18n.service';
import {UnitsService} from '../../../core/services/units.service';
import {DailyWeather} from '../../../core/services/weather.service';
import {ActivityPinItem} from '../../../core/utils/activity-map.utils';
import {escapeHtml, sanitizeHexColor} from '../../../core/utils/sanitize.utils';
import {
  DerivedStopSchedule,
  formatDurationMinutes,
} from '../../../core/utils/trip-schedule.utils';

const ACTIVITY_CATEGORY_KEYS: Record<ActivityCategory, TranslationKey> = {
  sight: 'activityCat.sight',
  food: 'activityCat.food',
  lodging: 'activityCat.lodging',
  transit: 'activityCat.transit',
  activity: 'activityCat.activity',
  note: 'activityCat.note',
};

const ACTIVITY_CATEGORY_COLORS: Record<ActivityCategory, string> = {
  sight: '#d95d39',
  food: '#d97706',
  lodging: '#4f46e5',
  transit: '#0284c7',
  activity: '#0d9488',
  note: '#64748b',
};

function formatStopStaySummary(
  stopSchedule: DerivedStopSchedule,
  i18n: I18nService,
): string {
  const {arrivalDate, departureDate, dayCount, nights, isPassThrough} =
    stopSchedule;
  if (isPassThrough) {
    const passLabel = i18n.t('journey.passThrough');
    if (arrivalDate) {
      return `${passLabel} · ${i18n.formatMonthDay(arrivalDate)}`;
    }
    return passLabel;
  }

  const spanParts: string[] = [];
  if (arrivalDate && departureDate) {
    const startLabel = i18n.formatMonthDay(arrivalDate);
    const endLabel = i18n.formatMonthDay(departureDate);
    spanParts.push(
      arrivalDate === departureDate ? startLabel : `${startLabel} – ${endLabel}`,
    );
  }
  if (nights > 0) {
    spanParts.push(i18n.formatNightsCount(nights));
  } else if (dayCount > 0) {
    spanParts.push(i18n.formatDaysCount(dayCount));
  }
  return spanParts.join(' · ');
}

function formatStopCountsSummary(
  stop: TripStop,
  i18n: I18nService,
): string {
  const activityCount = stop.days.reduce(
    (sum, day) => sum + day.activities.length,
    0,
  );
  const ideaCount = stop.ideas.length;
  const parts: string[] = [
    activityCount === 1
      ? i18n.t('map.activityCountOne')
      : i18n.t('map.activitiesCount', {count: activityCount}),
  ];
  if (ideaCount > 0) {
    parts.push(
      ideaCount === 1
        ? i18n.t('map.ideaCountOne')
        : i18n.t('map.ideasCount', {count: ideaCount}),
    );
  }
  return parts.join(' · ');
}

export function buildTripPopupHtml(
  trip: Trip,
  stopSchedule: DerivedStopSchedule,
  weatherHtml: string,
  i18n: I18nService,
  inTripDetailMode = false,
): string {
  const stop = stopSchedule.stop;
  const safeColor = sanitizeHexColor(trip.color);
  const safeTripName = escapeHtml(trip.name);
  const safeStopName = escapeHtml(stop.name);
  const safeStopId = escapeHtml(stop.id);

  if (inTripDetailMode) {
    const staySummary = escapeHtml(formatStopStaySummary(stopSchedule, i18n));
    const countsSummary = escapeHtml(formatStopCountsSummary(stop, i18n));
    const safeHotelName = stop.stay?.name ? escapeHtml(stop.stay.name) : '';
    const viewInJourneyLabel = escapeHtml(i18n.t('map.viewInJourney'));
    const addActivityLabel = escapeHtml(i18n.t('map.addActivityHere'));
    const stopNumber = stopSchedule.stopIndex + 1;

    return `
      <div class="p-3.5 min-w-[220px] max-w-[265px]">
        <div class="flex items-center gap-2 mb-1.5 pr-5">
          <span class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white shadow-xs" style="background-color: ${safeColor}">${stopNumber}</span>
          <h3 class="font-serif font-semibold text-slate-900 text-sm truncate" title="${safeStopName}">${safeStopName}</h3>
        </div>
        ${
          staySummary
            ? `<p class="text-[11px] font-medium text-slate-600 mb-1 flex items-center gap-1">
                 <span class="material-icons text-slate-400" style="font-size: 13px;">calendar_today</span>
                 <span>${staySummary}</span>
               </p>`
            : ''
        }
        ${
          safeHotelName
            ? `<p class="text-[11px] font-medium text-slate-700 mb-1 flex items-center gap-1 truncate" title="${safeHotelName}">
                 <span class="material-icons text-[#4f46e5]" style="font-size: 13px;">hotel</span>
                 <span class="truncate">${safeHotelName}</span>
               </p>`
            : ''
        }
        <p class="font-mono text-[10px] text-slate-500 mt-1">${countsSummary}</p>
        ${weatherHtml}
        <div class="flex items-center gap-1.5 mt-3 pt-2.5 border-t border-slate-900/8">
          <button
            type="button"
            data-stop-id="${safeStopId}"
            class="js-focus-stop-in-rail tripocarto-popup-btn inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-900/12 bg-slate-900/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-900/8"
          >
            ${viewInJourneyLabel}
          </button>
          <button
            type="button"
            data-stop-id="${safeStopId}"
            class="js-add-stop-activity tripocarto-popup-btn inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-0.5 rounded-lg bg-[#d95d39] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#b84323]"
          >
            <span class="material-icons" style="font-size: 13px;">add</span>
            <span>${addActivityLabel}</span>
          </button>
        </div>
      </div>
    `;
  }

  const safeDescription = trip.description ? escapeHtml(trip.description) : '';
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
          <span class="material-icons text-[#d95d39]" style="font-size: 13px;">place</span> ${safeStopName}
        </p>
        ${weatherHtml}
        <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-900/8">
          <span class="font-mono text-[9px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full ${statusClasses}">${statusLabel}</span>
          <a href="trip/${safeTripId}" class="js-view-trip-link tripocarto-popup-btn -mr-1 inline-flex min-h-9 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-900 transition-colors hover:text-[#d95d39]">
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
  const safeUnit = escapeHtml(tempUnit.toUpperCase());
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
            <span class="font-semibold text-slate-900">${escapeHtml(units.formatTemp(day.maxTemp))}</span>
            <span class="text-slate-400">${escapeHtml(units.formatTemp(day.minTemp))}</span>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="mt-2 pt-2 border-t border-slate-900/8 w-full">
      <p class="font-mono text-[9.5px] uppercase tracking-wider font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
        <span class="material-icons" style="font-size: 12px;">cloud</span> ${forecastLabel} (&deg;${safeUnit})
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
        <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="tripocarto-popup-btn text-xs text-slate-800 hover:text-[#d95d39] inline-flex min-h-9 items-center gap-1 font-medium transition-colors">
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
  const safePinColor = sanitizeHexColor(pin.color, '#d95d39');
  const catColor = ACTIVITY_CATEGORY_COLORS[pin.category] ?? '#64748b';
  const catLabel = escapeHtml(i18n.t(ACTIVITY_CATEGORY_KEYS[pin.category]));

  const primaryBadge =
    pin.containerKind === 'ideas'
      ? `<span class="rounded-full border border-dashed px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-700" style="border-color: ${catColor}">${escapeHtml(i18n.t('map.ideaBadge'))}</span>`
      : `<span class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white" style="background-color: ${safePinColor}">${escapeHtml(i18n.t('map.activityDayBadge', {day: pin.dayNumber ?? 1}))}</span>`;

  const dayDateLabel =
    pin.containerKind === 'day' && pin.dayDate
      ? `<span class="font-mono text-[9.5px] text-slate-500">${escapeHtml(i18n.formatMonthDay(pin.dayDate))}</span>`
      : '';

  const categoryBadge = `<span class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide" style="background-color: ${catColor}1f; color: ${catColor}">${catLabel}</span>`;

  const timePill = pin.activity.time
    ? `<span class="rounded bg-slate-900/8 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">${escapeHtml(pin.activity.time)}</span>`
    : '';

  const durationPill =
    pin.activity.durationMinutes && pin.activity.durationMinutes > 0
      ? `<span class="rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600">${escapeHtml(formatDurationMinutes(pin.activity.durationMinutes, i18n.isZh()))}</span>`
      : '';

  const safeTitle = escapeHtml(pin.activity.title);
  const safePlace = pin.activity.place.name
    ? `<p class="text-[11px] font-medium text-slate-700 mt-1 flex items-center gap-1"><span class="material-icons" style="font-size: 12px; color: ${catColor};">place</span><span>${escapeHtml(pin.activity.place.name)}</span></p>`
    : '';
  const safeNotes = pin.activity.notes
    ? `<p class="text-[11px] text-slate-500 mt-1 leading-relaxed">${escapeHtml(pin.activity.notes)}</p>`
    : '';
  const parentBadge = pin.parentStop
    ? `<div class="mt-2 font-mono text-[9.5px] text-slate-500">${escapeHtml(pin.parentStop.name)}</div>`
    : '';
  const viewInItineraryLabel = escapeHtml(i18n.t('map.viewInItinerary'));

  return `
    <div class="p-3 min-w-[205px] max-w-[260px]">
      <div class="flex flex-wrap items-center gap-1.5 mb-1.5 pr-5">
        ${primaryBadge}
        ${categoryBadge}
        ${dayDateLabel}
        ${timePill}
        ${durationPill}
      </div>
      <h3 class="font-serif font-semibold text-slate-900 text-xs leading-snug">${safeTitle}</h3>
      ${safePlace}
      ${safeNotes}
      ${parentBadge}
      <div class="mt-2.5 pt-2 border-t border-slate-900/8">
        <button
          type="button"
          class="js-jump-to-activity tripocarto-popup-btn inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-slate-900/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 transition-colors hover:bg-slate-900/8"
        >
          <span>${viewInItineraryLabel}</span>
          <span class="material-icons" style="font-size: 13px;">arrow_forward</span>
        </button>
      </div>
    </div>
  `;
}

export function buildHotelPopupHtml(
  stop: TripStop,
  i18n: I18nService,
): string {
  const stay = stop.stay;
  if (!stay) return '';
  const badgeLabel = escapeHtml(i18n.t('map.hotelBadge'));
  const safeHotelName = escapeHtml(stay.name);
  const safeAddress = stay.address ? escapeHtml(stay.address) : '';
  const safeStopName = escapeHtml(stop.name);

  return `
    <div class="p-3 min-w-[190px] max-w-[250px]">
      <div class="flex items-center gap-1.5 mb-1 pr-5">
        <span class="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
          <span class="material-icons" style="font-size: 11px;">hotel</span>
          <span>${badgeLabel}</span>
        </span>
      </div>
      <h3 class="font-serif font-semibold text-slate-900 text-sm leading-snug">${safeHotelName}</h3>
      ${safeAddress ? `<p class="text-[11px] text-slate-500 mt-1 leading-relaxed">${safeAddress}</p>` : ''}
      <div class="mt-2 pt-1.5 border-t border-slate-900/8 flex items-center gap-1 font-mono text-[9.5px] text-slate-500">
        <span class="material-icons text-[#d95d39]" style="font-size: 12px;">place</span>
        <span class="truncate">${safeStopName}</span>
      </div>
    </div>
  `;
}
