import {DecimalPipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  ActivityCategory,
  DEFAULT_CURRENCY,
  Expense,
  ExpenseCategory,
  PackingItem,
  RouteLeg,
  Trip,
} from '../../../../core/models/trip.model';
import {getExpenseHomeAmount} from '../../../../core/services/currency.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {formatByteSize} from '../../../../core/services/media-storage.service';
import {calculateTripDurationDays} from '../../../../core/utils/date.utils';
import {
  calculateRouteDistanceKm,
  haversineDistanceKm,
} from '../../../../core/utils/geo.utils';
import {
  DerivedStopSchedule,
  deriveTripSchedule,
  formatDurationMinutes,
} from '../../../../core/utils/trip-schedule.utils';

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

  protected readonly schedule = computed(() => deriveTripSchedule(this.trip()));

  protected readonly hasItinerarySection = computed(() => {
    const s = this.schedule();
    return (
      s.allDays.length > 0 || s.stops.some(st => st.stop.ideas.length > 0)
    );
  });

  protected readonly dateRangeLabel = computed(() => {
    const s = this.schedule();
    return this.i18n.formatTripDateRange(
      s.effectiveStartDate,
      s.effectiveEndDate,
    );
  });

  protected readonly durationLabel = computed(() => {
    const s = this.schedule();
    const days =
      s.totalDays > 0
        ? s.totalDays
        : calculateTripDurationDays(s.effectiveStartDate, s.effectiveEndDate);
    return days !== null && days > 0 ? this.i18n.formatDaysCount(days) : null;
  });

  protected readonly routeDistanceLabel = computed(() => {
    const stops = this.trip().stops;
    if (stops.length < 2) return null;
    const km = calculateRouteDistanceKm(stops);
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
    const current = this.trip();
    const days =
      this.schedule().totalDays ||
      calculateTripDurationDays(current.startDate, current.endDate);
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

  private readonly documentById = computed(() => {
    const map = new Map<string, Trip['documents'][number]>();
    for (const doc of this.trip().documents ?? []) {
      map.set(doc.id, doc);
    }
    return map;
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

  protected getStopStayLabel(stopSchedule: DerivedStopSchedule): string {
    if (stopSchedule.isPassThrough) {
      const passLabel = this.i18n.t('journey.passThrough');
      return stopSchedule.arrivalDate
        ? `${this.i18n.formatMonthDay(stopSchedule.arrivalDate)} · ${passLabel}`
        : passLabel;
    }

    if (stopSchedule.arrivalDate) {
      const startLabel = this.i18n.formatMonthDay(stopSchedule.arrivalDate);
      const range =
        stopSchedule.departureDate &&
        stopSchedule.departureDate !== stopSchedule.arrivalDate
          ? `${startLabel} – ${this.i18n.formatMonthDay(stopSchedule.departureDate)}`
          : startLabel;
      const countLabel =
        stopSchedule.nights > 0
          ? this.i18n.formatNightsCount(stopSchedule.nights)
          : this.i18n.formatDaysCount(stopSchedule.dayCount);
      return `${range} (${countLabel})`;
    }

    if (stopSchedule.nights > 0) {
      return `${this.i18n.formatDaysCount(stopSchedule.dayCount)} · ${this.i18n.formatNightsCount(stopSchedule.nights)}`;
    }
    return this.i18n.formatDaysCount(stopSchedule.dayCount);
  }

  protected getLegDistanceLabel(leg?: RouteLeg, stopIndex?: number): string | null {
    const stopById = this.schedule().stopById;
    if (leg) {
      const from = stopById.get(leg.fromStopId)?.stop;
      const to = stopById.get(leg.toStopId)?.stop;
      if (from && to) {
        const km = haversineDistanceKm(from, to);
        return km > 0 ? this.i18n.formatDistance(km) : null;
      }
    }
    if (stopIndex !== undefined && stopIndex > 0) {
      const stops = this.trip().stops;
      if (stopIndex < stops.length) {
        const km = haversineDistanceKm(stops[stopIndex - 1], stops[stopIndex]);
        return km > 0 ? this.i18n.formatDistance(km) : null;
      }
    }
    return null;
  }

  protected getLegRouteLabel(leg: RouteLeg): string {
    const stopById = this.schedule().stopById;
    const fromName = stopById.get(leg.fromStopId)?.stop.name ?? '';
    const toName = stopById.get(leg.toStopId)?.stop.name ?? '';
    return this.i18n.t('leg.transferTitle', {from: fromName, to: toName});
  }

  protected formatLegMeta(leg?: RouteLeg, stopIndex?: number): string | null {
    const parts: string[] = [];
    if (leg?.mode) {
      parts.push(this.i18n.getTransportModeLabel(leg.mode));
    }
    if (leg?.carrier) {
      parts.push(leg.carrier);
    }
    if (leg?.departureTime) {
      parts.push(leg.departureTime);
    }
    if (leg?.durationMinutes) {
      parts.push(formatDurationMinutes(leg.durationMinutes, this.i18n.isZh()));
    }
    const dist = this.getLegDistanceLabel(leg, stopIndex);
    if (dist) {
      parts.push(dist);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }

  protected getDocumentRefLabel(documentId?: string): string | null {
    if (!documentId) return null;
    const doc = this.documentById().get(documentId);
    if (!doc) return null;
    return doc.referenceNumber
      ? `${doc.title} (${doc.referenceNumber})`
      : doc.title;
  }

  protected getActivityCategoryLabel(category: ActivityCategory): string {
    switch (category) {
      case 'sight':
        return this.i18n.t('activityCat.sight');
      case 'food':
        return this.i18n.t('activityCat.food');
      case 'lodging':
        return this.i18n.t('activityCat.lodging');
      case 'transit':
        return this.i18n.t('activityCat.transit');
      case 'note':
        return this.i18n.t('activityCat.note');
      case 'activity':
      default:
        return this.i18n.t('activityCat.activity');
    }
  }

  protected formatDuration(minutes?: number): string | null {
    return minutes ? formatDurationMinutes(minutes, this.i18n.isZh()) : null;
  }

  protected formatMediaSize(bytes: number): string {
    return formatByteSize(bytes);
  }
}
