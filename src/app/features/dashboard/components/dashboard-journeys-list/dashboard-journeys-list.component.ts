import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {Trip, TripSortOption} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {calculateTripDurationDays} from '../../../../core/utils/date.utils';
import {calculateRouteDistanceKm} from '../../../../core/utils/geo.utils';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';

@Component({
  selector: 'app-dashboard-journeys-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, MatIconModule],
  template: `
    <div class="mb-2.5 flex items-center justify-between gap-2">
      <span class="font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
        {{ i18n.t('dashboard.sortBy') }}
      </span>
      <select
        [attr.aria-label]="i18n.t('dashboard.sortAria')"
        [ngModel]="sortBy()"
        (ngModelChange)="onSortChange($event)"
        class="min-h-9 cursor-pointer rounded-full border border-slate-900/10 bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#d95d39] focus:outline-none md:min-h-0 md:px-2.5 md:py-1"
      >
        <option value="soonest">{{ i18n.t('dashboard.sortSoonest') }}</option>
        <option value="updated">{{ i18n.t('dashboard.sortUpdated') }}</option>
        <option value="newest">{{ i18n.t('dashboard.sortNewest') }}</option>
        <option value="name">{{ i18n.t('dashboard.sortName') }}</option>
      </select>
    </div>

    <div class="flex flex-col gap-3">
      @for (card of tripCards(); track card.trip.id) {
        @let trip = card.trip;
        <div
          (mouseenter)="hoverTrip.emit(trip.id)"
          (mouseleave)="hoverTrip.emit(null)"
          class="group relative overflow-hidden rounded-2xl border border-slate-900/8 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-900/18 hover:bg-white hover:shadow-md"
        >
          <div
            class="absolute top-0 bottom-0 left-0 w-1"
            [style.backgroundColor]="trip.color"
          ></div>

          <a
            [routerLink]="['/trip', trip.id]"
            (focus)="hoverTrip.emit(trip.id)"
            (blur)="hoverTrip.emit(null)"
            class="block cursor-pointer p-4 pb-2.5 pl-5"
          >
            <div class="mb-1.5 flex items-start justify-between gap-2">
              <h3 class="truncate font-serif text-[16px] font-semibold tracking-tight text-slate-900 transition-colors group-hover:text-[#d95d39]">
                {{ trip.name }}
              </h3>
              <span
                class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider"
                [class]="
                  trip.status === 'past'
                    ? 'bg-slate-900/6 text-slate-600'
                    : 'bg-[#d95d39]/12 text-[#b84323]'
                "
              >
                <span
                  class="h-1.5 w-1.5 rounded-full"
                  [class]="trip.status === 'past' ? 'bg-slate-400' : 'bg-[#d95d39]'"
                ></span>
                {{ i18n.getStatusLabel(trip.status) }}
              </span>
            </div>

            @if (trip.description) {
              <p class="mb-2.5 line-clamp-1 text-xs text-slate-500">
                {{ trip.description }}
              </p>
            }

            @if (trip.stops.length > 0) {
              <div class="mb-2.5 flex items-center gap-1.5 overflow-hidden rounded-xl bg-[#f3f0ea]/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                <span
                  class="h-1.5 w-1.5 shrink-0 rounded-full"
                  [style.backgroundColor]="trip.color"
                ></span>
                <span class="truncate">{{ card.stopChain }}</span>
                @if (trip.stops.length > 3) {
                  <span class="shrink-0 rounded bg-white/80 px-1 font-mono text-[9.5px] text-slate-500">
                    +{{ trip.stops.length - 3 }}
                  </span>
                }
              </div>
            }

            <div class="flex items-center justify-between gap-2 font-mono text-[10.5px] text-slate-500">
              <div class="flex flex-wrap items-center gap-2.5">
                <span class="flex items-center gap-0.5">
                  <mat-icon class="h-[13px] w-[13px] text-[13px] text-slate-400">place</mat-icon>
                  {{ trip.stops.length }}
                </span>
                @if (card.durationLabel; as dur) {
                  <span>{{ dur }}</span>
                }
                @if (card.distanceLabel; as dist) {
                  <span>{{ dist }}</span>
                }
              </div>
              @if (card.effectiveStartDate; as startDate) {
                <span class="shrink-0">{{ i18n.formatMonthYear(startDate, 'short') }}</span>
              }
            </div>
          </a>

          <div class="flex items-center justify-end gap-1 border-t border-slate-900/6 bg-[#f6f4ef]/45 px-3 py-1.5 pl-5 opacity-100 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:opacity-75">
            <button
              type="button"
              (click)="toggleStatus.emit(trip.id)"
              class="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[10.5px] font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-950 md:min-h-0 md:px-2 md:py-0.5"
              [title]="
                trip.status === 'planned'
                  ? i18n.t('dashboard.markPastTitle')
                  : i18n.t('dashboard.reopenTitle')
              "
            >
              <mat-icon class="h-[13px] w-[13px] text-[13px]">
                {{ trip.status === 'planned' ? 'check_circle' : 'schedule' }}
              </mat-icon>
              <span>
                {{
                  trip.status === 'planned'
                    ? i18n.t('dashboard.markPast')
                    : i18n.t('dashboard.reopen')
                }}
              </span>
            </button>
            <button
              type="button"
              (click)="duplicateTrip.emit(trip.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-white hover:text-slate-950 md:h-7 md:w-7"
              [title]="i18n.t('dashboard.duplicateTripTitle')"
              [attr.aria-label]="i18n.t('dashboard.duplicateTripAria', {name: trip.name})"
            >
              <mat-icon class="h-[15px] w-[15px] text-[15px] md:h-[14px] md:w-[14px] md:text-[14px]">content_copy</mat-icon>
            </button>
            <button
              type="button"
              (click)="deleteTrip.emit(trip.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-600 md:h-7 md:w-7"
              [title]="i18n.t('dashboard.deleteTripTitle')"
              [attr.aria-label]="i18n.t('dashboard.deleteTripAria', {name: trip.name})"
            >
              <mat-icon class="h-[15px] w-[15px] text-[15px] md:h-[14px] md:w-[14px] md:text-[14px]">delete</mat-icon>
            </button>
          </div>
        </div>
      } @empty {
        <div class="rounded-2xl border border-dashed border-slate-900/15 bg-white/60 px-4 py-10 text-center">
          <mat-icon class="mb-2 h-8 w-8 text-[32px] text-slate-300">flight_takeoff</mat-icon>
          <p class="font-serif text-sm font-semibold text-slate-700">
            {{ i18n.t('dashboard.noJourneysTitle') }}
          </p>
          <p class="mt-1 text-xs text-slate-500">
            {{ i18n.t('dashboard.noJourneysHint') }}
          </p>
        </div>
      }
    </div>
  `,
})
export class DashboardJourneysListComponent {
  readonly trips = input.required<Trip[]>();
  readonly sortBy = input.required<TripSortOption>();

  readonly sortByChange = output<TripSortOption>();
  readonly hoverTrip = output<string | null>();
  readonly toggleStatus = output<string>();
  readonly duplicateTrip = output<string>();
  readonly deleteTrip = output<string>();

  readonly i18n = inject(I18nService);

  protected readonly tripCards = computed(() =>
    this.trips().map(trip => {
      const schedule = deriveTripSchedule(trip);
      const totalDays =
        schedule.totalDays > 0
          ? schedule.totalDays
          : calculateTripDurationDays(
              schedule.effectiveStartDate,
              schedule.effectiveEndDate,
            );
      const km =
        trip.stops.length >= 2 ? calculateRouteDistanceKm(trip.stops) : 0;
      return {
        trip,
        stopChain: trip.stops
          .slice(0, 3)
          .map(stop => stop.name.split(',')[0].trim())
          .join(' → '),
        durationLabel:
          totalDays !== null && totalDays > 0
            ? this.i18n.formatDurationShort(totalDays)
            : null,
        distanceLabel: km > 0 ? this.i18n.formatDistance(km) : null,
        effectiveStartDate: schedule.effectiveStartDate,
      };
    }),
  );

  protected onSortChange(value: string): void {
    this.sortByChange.emit(value as TripSortOption);
  }
}
