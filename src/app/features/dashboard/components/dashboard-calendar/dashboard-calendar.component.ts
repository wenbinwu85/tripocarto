import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {Trip} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {isDateInTripRange} from '../../../../core/utils/date.utils';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';

@Component({
  selector: 'app-dashboard-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="rounded-2xl border border-slate-900/8 bg-white/85 p-3.5 shadow-sm">
      <div class="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          (click)="prevMonth()"
          class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950 md:h-7 md:w-7"
          [attr.aria-label]="i18n.t('dashboard.prevMonth')"
        >
          <mat-icon class="h-5 w-5 text-[20px]">chevron_left</mat-icon>
        </button>
        <div class="flex items-center gap-2">
          <h3 class="font-serif text-sm font-semibold text-slate-900">
            {{ i18n.formatMonthYear(currentMonth(), 'long') }}
          </h3>
          <button
            type="button"
            (click)="goToToday()"
            class="min-h-9 cursor-pointer rounded-full border border-slate-900/10 bg-[#f3f0ea] px-3 py-1 font-mono text-[9.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-900 hover:text-white md:min-h-0 md:px-2 md:py-0.5"
          >
            {{ i18n.t('common.today') }}
          </button>
        </div>
        <button
          type="button"
          (click)="nextMonth()"
          class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950 md:h-7 md:w-7"
          [attr.aria-label]="i18n.t('dashboard.nextMonth')"
        >
          <mat-icon class="h-5 w-5 text-[20px]">chevron_right</mat-icon>
        </button>
      </div>

      <div class="mb-1 grid grid-cols-7 gap-1 text-center font-mono text-[9.5px] font-medium uppercase text-slate-400">
        @for (wd of i18n.getWeekdayHeaders(); track wd) {
          <div>{{ wd }}</div>
        }
      </div>

      <div class="grid grid-cols-7 gap-1">
        @for (day of calendarDays(); track day.date.toISOString()) {
          <div
            class="flex h-14 flex-col overflow-hidden rounded-lg border p-1 transition-colors"
            [class]="
              (day.isCurrentMonth
                ? 'border-slate-900/6 bg-white'
                : 'border-transparent bg-[#f3f0ea]/55 opacity-55') +
              (day.isToday ? ' ring-1 ring-inset ring-[#d95d39]' : '')
            "
          >
            <span
              class="mb-0.5 font-mono text-[9.5px] font-semibold leading-none"
              [class]="day.isToday ? 'text-[#d95d39]' : 'text-slate-600'"
            >
              {{ day.date.getDate() }}
            </span>
            <div class="hud-scrollbar flex flex-1 flex-col gap-0.5 overflow-y-auto">
              @for (trip of day.trips; track trip.id) {
                <a
                  [routerLink]="['/trip', trip.id]"
                  class="block cursor-pointer truncate rounded-[3px] px-1 py-1 text-[9.5px] font-semibold leading-tight text-white transition-opacity hover:opacity-85 md:py-0.5 md:text-[8.5px]"
                  [style.backgroundColor]="trip.color"
                  [title]="trip.name"
                  (mouseenter)="hoverTrip.emit(trip.id)"
                  (mouseleave)="hoverTrip.emit(null)"
                >
                  {{ trip.name }}
                </a>
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class DashboardCalendarComponent {
  readonly trips = input.required<Trip[]>();
  readonly hoverTrip = output<string | null>();

  readonly i18n = inject(I18nService);
  readonly currentMonth = signal(new Date());

  readonly calendarDays = computed(() => {
    const month = this.currentMonth();
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    const days = eachDayOfInterval({start, end});
    const currentTrips = this.trips();
    const scheduledTrips = currentTrips.map(trip => ({
      trip,
      schedule: deriveTripSchedule(trip),
    }));

    return days.map(date => ({
      date,
      isCurrentMonth: isSameMonth(date, month),
      isToday: isToday(date),
      trips: scheduledTrips
        .filter(({schedule}) =>
          isDateInTripRange(
            date,
            schedule.effectiveStartDate,
            schedule.effectiveEndDate,
          ),
        )
        .map(({trip}) => trip),
    }));
  });

  protected nextMonth(): void {
    this.currentMonth.update(d => addMonths(d, 1));
  }

  protected prevMonth(): void {
    this.currentMonth.update(d => subMonths(d, 1));
  }

  protected goToToday(): void {
    this.currentMonth.set(new Date());
  }
}
