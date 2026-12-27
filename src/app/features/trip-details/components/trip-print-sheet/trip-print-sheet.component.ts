import {DecimalPipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  DEFAULT_CURRENCY,
  Expense,
  ExpenseCategory,
  Location,
  PackingItem,
  Trip,
} from '../../../../core/models/trip.model';
import {getExpenseHomeAmount} from '../../../../core/services/currency.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {formatByteSize} from '../../../../core/services/media-storage.service';
import {
  calculateNights,
  calculateTripDurationDays,
} from '../../../../core/utils/date.utils';
import {
  calculateRouteDistanceKm,
  haversineDistanceKm,
} from '../../../../core/utils/geo.utils';

@Component({
  selector: 'app-trip-print-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  templateUrl: './trip-print-sheet.component.html',
})
export class TripPrintSheetComponent {
  readonly trip = input.required<Trip>();
  readonly parsedNotesHtml = input<string>('');
  readonly i18n = inject(I18nService);

  protected readonly printedDateLabel = computed(() =>
    this.i18n.formatShortDate(new Date()),
  );

  protected readonly sortedLocations = computed(() =>
    [...this.trip().locations].sort((a, b) => a.order - b.order),
  );

  protected readonly dateRangeLabel = computed(() =>
    this.i18n.formatTripDateRange(this.trip().startDate, this.trip().endDate),
  );

  protected readonly durationLabel = computed(() => {
    const days = calculateTripDurationDays(
      this.trip().startDate,
      this.trip().endDate,
    );
    return days !== null ? this.i18n.formatDaysCount(days) : null;
  });

  protected readonly routeDistanceLabel = computed(() => {
    const locs = this.sortedLocations();
    if (locs.length < 2) return null;
    const km = calculateRouteDistanceKm(locs);
    return km > 0 ? this.i18n.formatDistance(km) : null;
  });

  protected readonly homeCurrency = computed(
    () => this.trip().budget?.currency || DEFAULT_CURRENCY,
  );

  protected readonly travelersCount = computed(() =>
    Math.min(99, Math.max(1, Math.trunc(this.trip().budget?.travelers ?? 1))),
  );

  protected readonly totalSpent = computed(() => {
    const home = this.homeCurrency();
    return (
      this.trip().budget?.expenses.reduce(
        (sum, exp) => sum + getExpenseHomeAmount(exp, home),
        0,
      ) ?? 0
    );
  });

  protected readonly perDaySpent = computed<number | null>(() => {
    const spent = this.totalSpent();
    const days = calculateTripDurationDays(
      this.trip().startDate,
      this.trip().endDate,
    );
    return spent > 0 && days && days > 0 ? spent / days : null;
  });

  protected readonly perPersonSpent = computed<number | null>(() => {
    const spent = this.totalSpent();
    const travelers = this.travelersCount();
    return spent > 0 && travelers > 1 ? spent / travelers : null;
  });

  protected readonly expensesByCategory = computed(() => {
    const home = this.homeCurrency();
    const map = new Map<ExpenseCategory, number>();
    for (const exp of this.trip().budget?.expenses ?? []) {
      map.set(
        exp.category,
        (map.get(exp.category) ?? 0) + getExpenseHomeAmount(exp, home),
      );
    }
    return [...map.entries()]
      .map(([category, amount]) => ({category, amount}))
      .sort((a, b) => b.amount - a.amount);
  });

  protected readonly packingGroups = computed(() => {
    const map = new Map<string, PackingItem[]>();
    for (const item of this.trip().packingList ?? []) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()].map(([category, items]) => ({category, items}));
  });

  protected getHomeAmount(exp: Expense): number {
    return getExpenseHomeAmount(exp, this.homeCurrency());
  }

  protected isForeignExpense(exp: Expense): boolean {
    return (
      Boolean(exp.currency) &&
      exp.currency!.toUpperCase() !== this.homeCurrency().toUpperCase()
    );
  }

  protected getStopStayLabel(loc: Location): string | null {
    if (!loc.arrivalDate) return null;
    const range = loc.departureDate
      ? `${this.i18n.formatMonthDay(loc.arrivalDate)} – ${this.i18n.formatMonthDay(loc.departureDate)}`
      : this.i18n.formatMonthDay(loc.arrivalDate);
    const nights = calculateNights(loc.arrivalDate, loc.departureDate);
    if (nights !== null && nights > 0) {
      return `${range} (${this.i18n.formatNightsCount(nights)})`;
    }
    return range;
  }

  protected getLegDistanceLabel(index: number): string | null {
    const locs = this.sortedLocations();
    if (index <= 0 || index >= locs.length) return null;
    const km = haversineDistanceKm(locs[index - 1], locs[index]);
    return km > 0 ? this.i18n.formatDistance(km) : null;
  }

  protected getLinkedStopName(locationId?: string): string | null {
    if (!locationId) return null;
    return this.sortedLocations().find(l => l.id === locationId)?.name ?? null;
  }

  protected formatMediaSize(bytes: number): string {
    return formatByteSize(bytes);
  }
}
