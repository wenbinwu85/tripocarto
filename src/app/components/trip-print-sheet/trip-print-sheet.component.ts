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
} from '../../models/trip.model';
import {getExpenseHomeAmount} from '../../services/currency.service';
import {I18nService} from '../../services/i18n.service';
import {formatByteSize} from '../../services/media-storage.service';
import {
  calculateNights,
  calculateTripDurationDays,
} from '../../utils/date.utils';
import {
  calculateRouteDistanceKm,
  haversineDistanceKm,
} from '../../utils/geo.utils';

@Component({
  selector: 'app-trip-print-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <article class="tripocarto-print-sheet hidden bg-white text-slate-900">
      <!-- Accent Bar -->
      <div class="mb-5 h-1.5 w-full rounded-full" [style.backgroundColor]="trip().color"></div>

      <!-- Editorial Masthead -->
      <header class="print-avoid-break mb-6 border-b border-slate-300 pb-4">
        <div class="mb-2 flex items-center justify-between text-[11px] text-slate-500">
          <span class="font-serif font-semibold tracking-tight text-slate-800">
            {{ i18n.t('brand.name') }} · {{ i18n.t('brand.subtitle') }}
          </span>
          <span class="font-mono">
            {{ i18n.t('print.generatedOn', {date: printedDateLabel()}) }}
          </span>
        </div>

        <div class="flex items-start justify-between gap-4">
          <div>
            <h1 class="font-serif text-3xl font-semibold tracking-tight text-slate-950">
              {{ trip().name }}
            </h1>
            @if (trip().description) {
              <p class="mt-1 text-sm text-slate-600">{{ trip().description }}</p>
            }
          </div>
          <span class="shrink-0 rounded-full border border-slate-300 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-700">
            {{ i18n.getStatusLabel(trip().status) }}
          </span>
        </div>

        <div class="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-slate-700">
          @if (dateRangeLabel(); as range) {
            <span>{{ range }}</span>
          }
          @if (durationLabel(); as dur) {
            <span>{{ dur }}</span>
          }
          @if (routeDistanceLabel(); as dist) {
            <span>{{ dist }}</span>
          }
          <span>
            {{
              travelersCount() === 1
                ? i18n.t('budget.travelerOne')
                : i18n.t('budget.travelerMany', {count: travelersCount()})
            }}
          </span>
        </div>
      </header>

      <!-- Route & Stops -->
      @if (sortedLocations().length > 0) {
        <section class="print-avoid-break mb-6">
          <h2 class="mb-2.5 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.routeSection') }}
          </h2>
          <table class="w-full border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-slate-200 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <th class="py-1.5 pr-2">#</th>
                <th class="py-1.5 pr-3">{{ i18n.t('locationModal.nameLabel') }}</th>
                <th class="py-1.5 pr-3">{{ i18n.t('locationModal.arrivalDate') }}</th>
                <th class="py-1.5 pr-3">{{ i18n.t('locationModal.transportMode') }}</th>
                <th class="py-1.5 text-right">Coords</th>
              </tr>
            </thead>
            <tbody>
              @for (loc of sortedLocations(); track loc.id; let idx = $index) {
                <tr class="border-b border-slate-100">
                  <td class="py-1.5 pr-2 font-mono font-semibold text-slate-600">{{ idx + 1 }}</td>
                  <td class="py-1.5 pr-3 font-medium text-slate-900">{{ loc.name }}</td>
                  <td class="py-1.5 pr-3 font-mono text-[11px] text-slate-600">
                    {{ getStopStayLabel(loc) || '—' }}
                  </td>
                  <td class="py-1.5 pr-3 text-slate-700">
                    @if (idx > 0 && loc.transportMode) {
                      {{ i18n.getTransportModeLabel(loc.transportMode) }}
                      @if (getLegDistanceLabel(idx); as legDist) {
                        <span class="font-mono text-[10px] text-slate-500"> · {{ legDist }}</span>
                      }
                    } @else if (idx > 0 && getLegDistanceLabel(idx); as legDist) {
                      <span class="font-mono text-[10px] text-slate-500">{{ legDist }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td class="py-1.5 text-right font-mono text-[10.5px] text-slate-500">
                    {{ loc.lat | number: '1.2-2' }}, {{ loc.lng | number: '1.2-2' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }

      <!-- Day-by-Day Itinerary -->
      @if ((trip().itinerary?.length ?? 0) > 0) {
        <section class="mb-6">
          <h2 class="mb-2.5 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.itinerarySection') }}
          </h2>
          <div class="flex flex-col gap-3">
            @for (day of trip().itinerary; track day.id) {
              <div class="print-avoid-break rounded-lg border border-slate-200 p-3">
                <h3 class="mb-2 font-serif text-sm font-semibold text-slate-900">
                  {{ i18n.formatFullWeekdayDate(day.date) }}
                </h3>
                @if (day.activities.length > 0) {
                  <ul class="flex flex-col gap-1.5 text-xs">
                    @for (act of day.activities; track act.id) {
                      <li class="flex items-start gap-2.5">
                        <span class="w-12 shrink-0 font-mono text-[11px] font-semibold text-slate-500">
                          {{ act.time || '—' }}
                        </span>
                        <div class="min-w-0 flex-1">
                          <span class="font-semibold text-slate-900">{{ act.title }}</span>
                          @if (act.placeName || getLinkedStopName(act.locationId); as stopName) {
                            <span class="ml-1.5 font-mono text-[10px] text-slate-500">({{ stopName }})</span>
                          }
                          @if (act.description) {
                            <p class="text-[11px] text-slate-600">{{ act.description }}</p>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="text-xs italic text-slate-400">
                    {{ i18n.t('itinerary.noActivities') }}
                  </p>
                }
              </div>
            }
          </div>
        </section>
      }

      <!-- Budget & Expenses -->
      @if ((trip().budget?.total ?? 0) > 0 || (trip().budget?.expenses?.length ?? 0) > 0) {
        <section class="print-avoid-break mb-6">
          <h2 class="mb-2.5 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.budgetSection') }}
          </h2>
          <div class="mb-3 grid grid-cols-4 gap-2 rounded-lg border border-slate-200 p-2.5 font-mono text-xs">
            <div>
              <p class="text-[9.5px] uppercase text-slate-500">{{ i18n.t('budget.totalSpent') }}</p>
              <p class="font-semibold text-slate-950">{{ i18n.formatCurrency(totalSpent(), homeCurrency()) }}</p>
            </div>
            <div>
              <p class="text-[9.5px] uppercase text-slate-500">{{ i18n.t('budget.budget') }}</p>
              <p class="font-semibold text-slate-950">{{ i18n.formatCurrency(trip().budget?.total ?? 0, homeCurrency()) }}</p>
            </div>
            <div>
              <p class="text-[9.5px] uppercase text-slate-500">{{ i18n.t('budget.perDay') }}</p>
              <p class="font-semibold text-slate-950">
                {{ perDaySpent() !== null ? i18n.formatCurrency(perDaySpent()!, homeCurrency()) : '—' }}
              </p>
            </div>
            <div>
              <p class="text-[9.5px] uppercase text-slate-500">{{ i18n.t('budget.perPerson') }}</p>
              <p class="font-semibold text-slate-950">
                {{ perPersonSpent() !== null ? i18n.formatCurrency(perPersonSpent()!, homeCurrency()) : '—' }}
              </p>
            </div>
          </div>

          @if (expensesByCategory().length > 0) {
            <div class="mb-3 flex flex-wrap gap-2 text-[11px]">
              <span class="font-semibold text-slate-600">{{ i18n.t('print.categoryBreakdown') }}:</span>
              @for (item of expensesByCategory(); track item.category) {
                <span class="rounded border border-slate-200 px-2 py-0.5 font-mono">
                  {{ i18n.getExpenseCategoryLabel(item.category) }}:
                  {{ i18n.formatCurrency(item.amount, homeCurrency()) }}
                </span>
              }
            </div>
          }

          @if ((trip().budget?.expenses?.length ?? 0) > 0) {
            <table class="w-full border-collapse text-left text-xs">
              <tbody>
                @for (exp of trip().budget?.expenses; track exp.id) {
                  <tr class="border-b border-slate-100">
                    <td class="py-1 pr-2 font-medium text-slate-900">{{ exp.description }}</td>
                    <td class="py-1 pr-2 font-mono text-[10.5px] text-slate-500">
                      {{ i18n.getExpenseCategoryLabel(exp.category) }} · {{ i18n.formatMonthDay(exp.date) }}
                    </td>
                    <td class="py-1 text-right font-mono font-semibold text-slate-900">
                      {{ i18n.formatCurrency(getHomeAmount(exp), homeCurrency()) }}
                      @if (isForeignExpense(exp)) {
                        <span class="block text-[9.5px] font-normal text-slate-500">
                          {{ i18n.formatCurrency(exp.amount, exp.currency!) }}
                          @if (exp.exchangeRate; as r) {
                            · {{ i18n.t('budget.rateAt', {rate: r}) }}
                          }
                        </span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </section>
      }

      <!-- Documents & Bookings -->
      @if ((trip().documents?.length ?? 0) > 0) {
        <section class="print-avoid-break mb-6">
          <h2 class="mb-2.5 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.docsSection') }}
          </h2>
          <div class="grid grid-cols-2 gap-2.5 text-xs">
            @for (doc of trip().documents; track doc.id) {
              <div class="print-avoid-break rounded-lg border border-slate-200 p-2.5">
                <p class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                  {{ i18n.getDocumentTypeLabel(doc.type) }}
                </p>
                <p class="font-semibold text-slate-900">{{ doc.title }}</p>
                @if (doc.referenceNumber) {
                  <p class="mt-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {{ doc.referenceNumber }}
                  </p>
                }
                @if (doc.notes) {
                  <p class="mt-0.5 text-[11px] text-slate-600">{{ doc.notes }}</p>
                }
                @if (doc.url) {
                  <p class="mt-0.5 break-all font-mono text-[9.5px] text-slate-500">{{ doc.url }}</p>
                }
                @if (doc.fileName) {
                  <p class="mt-0.5 font-mono text-[9.5px] text-slate-600">
                    {{ i18n.t('print.attachmentLabel', {name: doc.fileName}) }}
                    @if (doc.sizeBytes; as sz) {
                      ({{ formatMediaSize(sz) }})
                    }
                  </p>
                }
              </div>
            }
          </div>
        </section>
      }

      <!-- Packing Checklist -->
      @if (packingGroups().length > 0) {
        <section class="print-avoid-break mb-6">
          <h2 class="mb-2.5 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.packingSection') }}
          </h2>
          <div class="grid grid-cols-2 gap-3 text-xs">
            @for (group of packingGroups(); track group.category) {
              <div class="print-avoid-break">
                <h3 class="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {{ i18n.getPackingCategoryLabel(group.category) }}
                </h3>
                <ul class="flex flex-col gap-0.5">
                  @for (item of group.items; track item.id) {
                    <li class="flex items-center gap-1.5">
                      <span class="font-mono">{{ item.packed ? '☑' : '☐' }}</span>
                      <span [class]="item.packed ? 'text-slate-400 line-through' : 'text-slate-800'">
                        {{ item.name }}
                      </span>
                    </li>
                  }
                </ul>
              </div>
            }
          </div>
        </section>
      }

      <!-- Notes -->
      @if (trip().notes && parsedNotesHtml()) {
        <section class="print-avoid-break mb-6">
          <h2 class="mb-2 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.notesSection') }}
          </h2>
          <div
            class="prose prose-sm max-w-none text-slate-800 prose-headings:font-serif"
            [innerHTML]="parsedNotesHtml()"
          ></div>
        </section>
      }

      <!-- Links -->
      @if (trip().links.length > 0) {
        <section class="print-avoid-break">
          <h2 class="mb-2 border-b border-slate-200 pb-1 font-serif text-lg font-semibold text-slate-900">
            {{ i18n.t('print.linksSection') }}
          </h2>
          <ul class="flex flex-col gap-1 text-xs">
            @for (link of trip().links; track link.id) {
              <li>
                <span class="font-semibold text-slate-900">{{ link.title }}</span>
                <span class="ml-2 font-mono text-[10.5px] text-slate-500">{{ link.url }}</span>
              </li>
            }
          </ul>
        </section>
      }
    </article>
  `,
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
