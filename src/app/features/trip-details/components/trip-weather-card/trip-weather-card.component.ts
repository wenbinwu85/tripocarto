import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {Trip, TripStop} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {UnitsService} from '../../../../core/services/units.service';
import {
  DailyWeather,
  SeasonalWeatherSummary,
  WeatherService,
} from '../../../../core/services/weather.service';
import {
  resolveSeasonalArchiveRange,
  shouldDefaultToSeasonalWeather,
} from '../../../../core/utils/date.utils';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';

@Component({
  selector: 'app-trip-weather-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatIconModule],
  template: `
    @if (stops().length > 0) {
      <div class="border-b border-slate-900/8 px-5 py-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 class="flex items-center gap-1.5 font-serif text-sm font-semibold text-slate-900">
            <mat-icon class="h-[16px] w-[16px] text-[16px] text-slate-400">cloud</mat-icon>
            {{
              seasonalArchiveRange() && weatherMode() === 'seasonal'
                ? i18n.t('details.seasonalWeatherHeading')
                : i18n.t('details.forecastHeading')
            }}
          </h2>
          <div class="flex flex-wrap items-center gap-1.5">
            <div
              class="flex items-center rounded-full border border-slate-900/10 bg-[#f3f0ea]/80 p-0.5"
              role="group"
              [attr.aria-label]="i18n.t('units.temperatureLabel')"
            >
              <button
                type="button"
                (click)="units.setTemperatureUnit('c')"
                class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-1.5 lg:py-0.5"
                [class]="
                  units.temperatureUnit() === 'c'
                    ? 'bg-slate-900 text-[#fcfbf8]'
                    : 'text-slate-600 hover:text-slate-950'
                "
                [attr.aria-pressed]="units.temperatureUnit() === 'c'"
              >
                &deg;C
              </button>
              <button
                type="button"
                (click)="units.setTemperatureUnit('f')"
                class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-1.5 lg:py-0.5"
                [class]="
                  units.temperatureUnit() === 'f'
                    ? 'bg-slate-900 text-[#fcfbf8]'
                    : 'text-slate-600 hover:text-slate-950'
                "
                [attr.aria-pressed]="units.temperatureUnit() === 'f'"
              >
                &deg;F
              </button>
            </div>
            @if (seasonalArchiveRange()) {
              <div class="flex items-center rounded-full border border-slate-900/10 bg-[#f3f0ea]/80 p-0.5">
                <button
                  type="button"
                  (click)="weatherMode.set('seasonal')"
                  class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-2 lg:py-0.5"
                  [class]="
                    weatherMode() === 'seasonal'
                      ? 'bg-slate-900 text-[#fcfbf8]'
                      : 'text-slate-600 hover:text-slate-950'
                  "
                >
                  {{ i18n.t('details.weatherTabSeasonal') }}
                </button>
                <button
                  type="button"
                  (click)="weatherMode.set('live')"
                  class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-2 lg:py-0.5"
                  [class]="
                    weatherMode() === 'live'
                      ? 'bg-slate-900 text-[#fcfbf8]'
                      : 'text-slate-600 hover:text-slate-950'
                  "
                >
                  {{ i18n.t('details.weatherTabLive') }}
                </button>
              </div>
            }
            @if (stops().length > 1) {
              <select
                [attr.aria-label]="i18n.t('details.selectWeatherStopAria')"
                [ngModel]="activeWeatherStop()?.id ?? ''"
                (ngModelChange)="selectedWeatherStopId.set($event)"
                class="min-h-9 max-w-[140px] rounded-full border border-slate-900/10 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-slate-700 focus:border-[#d95d39] focus:outline-none lg:min-h-0 lg:max-w-[120px]"
              >
                @for (stop of stops(); track stop.id) {
                  <option [value]="stop.id">{{ stop.name }}</option>
                }
              </select>
            } @else {
              <span
                class="max-w-[120px] truncate font-mono text-[10.5px] text-slate-500"
                [title]="activeWeatherStop()?.name ?? ''"
              >
                {{ activeWeatherStop()?.name }}
              </span>
            }
          </div>
        </div>

        @if (seasonalArchiveRange() && weatherMode() === 'seasonal') {
          @if (isLoadingSeasonal()) {
            <div class="flex justify-center py-4">
              <mat-icon class="animate-spin text-slate-400">refresh</mat-icon>
            </div>
          } @else if (seasonalWeather(); as seasonal) {
            <div class="rounded-2xl border border-slate-900/8 bg-white/75 p-3.5">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ea] text-[#d95d39]">
                    <mat-icon class="h-[22px] w-[22px] text-[22px]">{{ seasonal.icon }}</mat-icon>
                  </span>
                  <div>
                    <p class="font-mono text-base font-semibold leading-tight text-slate-900">
                      {{ units.formatTemp(seasonal.avgHigh, true) }} /
                      <span class="text-slate-500">{{ units.formatTemp(seasonal.avgLow, true) }}</span>
                    </p>
                    <p class="text-[11px] font-medium text-slate-600">
                      {{ i18n.getWeatherDescription(seasonal.dominantWeatherCode) }}
                    </p>
                  </div>
                </div>
                <div class="text-right">
                  <p class="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    {{ i18n.t('details.avgHighLow') }}
                  </p>
                  <p class="mt-0.5 inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    <mat-icon class="h-[12px] w-[12px] text-[12px] text-sky-600">water_drop</mat-icon>
                    <span>
                      {{
                        i18n.t('details.rainyDays', {
                          rainy: seasonal.rainyDays,
                          total: seasonal.totalDays,
                        })
                      }}
                    </span>
                  </p>
                </div>
              </div>
              <p class="mt-2.5 border-t border-slate-900/6 pt-2 font-mono text-[9.5px] text-slate-500">
                {{
                  i18n.t('details.archiveSource', {
                    range: i18n.formatTripDateRange(
                      seasonal.archiveStartDate,
                      seasonal.archiveEndDate
                    ),
                  })
                }}
              </p>
            </div>
          } @else {
            <p class="text-xs italic text-slate-500">
              {{ i18n.t('details.seasonalUnavailable') }}
            </p>
          }
        } @else if (isLoadingWeather()) {
          <div class="flex justify-center py-4">
            <mat-icon class="animate-spin text-slate-400">refresh</mat-icon>
          </div>
        } @else if (weatherForecast().length > 0) {
          <div class="grid grid-cols-7 gap-1">
            @for (day of weatherForecast(); track day.date) {
              <div
                class="flex flex-col items-center justify-center rounded-xl border border-slate-900/6 bg-white/75 px-0.5 py-2"
                [title]="i18n.getWeatherDescription(day.weatherCode)"
              >
                <span class="mb-1 font-mono text-[9.5px] font-medium text-slate-500">
                  {{ i18n.formatWeekdayShort(day.date) }}
                </span>
                <mat-icon class="mb-1 h-[17px] w-[17px] text-[17px] text-slate-700">
                  {{ day.icon }}
                </mat-icon>
                <div class="flex flex-col items-center font-mono text-[9.5px] leading-tight">
                  <span class="font-semibold text-slate-900">{{ units.formatTemp(day.maxTemp) }}</span>
                  <span class="text-slate-400">{{ units.formatTemp(day.minTemp) }}</span>
                </div>
              </div>
            }
          </div>
        } @else {
          <p class="text-xs italic text-slate-500">
            {{ i18n.t('details.weatherDataUnavailable') }}
          </p>
        }
      </div>
    }
  `,
})
export class TripWeatherCardComponent {
  readonly trip = input.required<Trip>();
  readonly stops = input.required<TripStop[]>();

  private readonly weatherService = inject(WeatherService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);
  readonly units = inject(UnitsService);

  readonly weatherMode = signal<'seasonal' | 'live'>('live');
  readonly weatherForecast = signal<DailyWeather[]>([]);
  readonly isLoadingWeather = signal(false);
  readonly seasonalWeather = signal<SeasonalWeatherSummary | null>(null);
  readonly isLoadingSeasonal = signal(false);
  readonly selectedWeatherStopId = signal<string | null>(null);
  private lastWeatherTripKey = '';

  private readonly tripSchedule = computed(() => deriveTripSchedule(this.trip()));

  readonly seasonalArchiveRange = computed(() => {
    const schedule = this.tripSchedule();
    return resolveSeasonalArchiveRange(
      schedule.effectiveStartDate,
      schedule.effectiveEndDate,
    );
  });

  readonly activeWeatherStop = computed(() => {
    const stops = this.stops();
    if (stops.length === 0) return null;
    const selectedId = this.selectedWeatherStopId();
    return stops.find(stop => stop.id === selectedId) ?? stops[0];
  });

  private readonly weatherTarget = computed(
    () => {
      const stop = this.activeWeatherStop();
      return stop ? {lat: stop.lat, lng: stop.lng} : null;
    },
    {equal: (a, b) => a?.lat === b?.lat && a?.lng === b?.lng},
  );

  constructor() {
    effect(() => {
      const current = this.trip();
      const schedule = this.tripSchedule();
      const tripKey = `${current.id}:${schedule.effectiveStartDate ?? ''}:${schedule.effectiveEndDate ?? ''}`;
      if (tripKey === this.lastWeatherTripKey) return;
      this.lastWeatherTripKey = tripKey;
      this.weatherMode.set(
        shouldDefaultToSeasonalWeather(
          schedule.effectiveStartDate,
          schedule.effectiveEndDate,
        )
          ? 'seasonal'
          : 'live',
      );
    });

    effect(onCleanup => {
      const target = this.weatherTarget();
      const mode = this.weatherMode();
      const archiveRange = this.seasonalArchiveRange();

      if (!target || !this.isBrowser) {
        this.weatherForecast.set([]);
        this.isLoadingWeather.set(false);
        this.seasonalWeather.set(null);
        this.isLoadingSeasonal.set(false);
        return;
      }

      if (mode === 'seasonal' && archiveRange) {
        this.isLoadingSeasonal.set(true);
        const sub = this.weatherService
          .getSeasonalWeather(
            target.lat,
            target.lng,
            archiveRange.startDate,
            archiveRange.endDate,
          )
          .subscribe({
            next: summary => {
              this.seasonalWeather.set(summary);
              this.isLoadingSeasonal.set(false);
            },
            error: () => {
              this.seasonalWeather.set(null);
              this.isLoadingSeasonal.set(false);
            },
          });
        onCleanup(() => sub.unsubscribe());
        return;
      }

      this.isLoadingWeather.set(true);
      const sub = this.weatherService
        .get7DayForecast(target.lat, target.lng)
        .subscribe({
          next: forecast => {
            this.weatherForecast.set(forecast);
            this.isLoadingWeather.set(false);
          },
          error: () => {
            this.weatherForecast.set([]);
            this.isLoadingWeather.set(false);
          },
        });
      onCleanup(() => sub.unsubscribe());
    });
  }
}
