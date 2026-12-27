import {DecimalPipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {arc, pie, type PieArcDatum} from 'd3-shape';
import type {Subscription} from 'rxjs';
import {
  DEFAULT_CURRENCY,
  Expense,
  ExpenseCategory,
  SUPPORTED_CURRENCIES,
  Trip,
} from '../../../../core/models/trip.model';
import {
  CurrencyService,
  type ExchangeRateResult,
  getExpenseHomeAmount,
} from '../../../../core/services/currency.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {calculateTripDurationDays} from '../../../../core/utils/date.utils';
import {deriveTripSchedule} from '../../../../core/utils/trip-schedule.utils';

interface ExpenseDatum {
  category: ExpenseCategory;
  amount: number;
  color: string;
}

@Component({
  selector: 'app-trip-budget-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FormsModule, MatIconModule],
  templateUrl: './trip-budget-tab.component.html',
})
export class TripBudgetTabComponent implements OnDestroy {
  readonly trip = input.required<Trip>();

  private readonly tripService = inject(TripService);
  private readonly currencyService = inject(CurrencyService);
  readonly i18n = inject(I18nService);

  protected readonly supportedCurrencies = SUPPORTED_CURRENCIES;
  private newRateSub: Subscription | null = null;
  private editRateSub: Subscription | null = null;

  readonly showEditBudget = signal(false);
  readonly newBudgetTotal = signal(0);
  readonly showAddExpense = signal(false);
  readonly newExpenseAmount = signal<number | null>(null);
  readonly newExpenseCurrency = signal<string>(DEFAULT_CURRENCY);
  readonly newExpenseRate = signal<number | null>(null);
  readonly newRateSource = signal<ExchangeRateResult['source'] | null>(null);
  readonly isLoadingNewRate = signal(false);
  readonly newExpenseCategory = signal<ExpenseCategory>('Other');
  readonly newExpenseDesc = signal('');
  readonly editingExpenseId = signal<string | null>(null);
  readonly editExpenseAmount = signal<number | null>(null);
  readonly editExpenseCurrency = signal<string>(DEFAULT_CURRENCY);
  readonly editExpenseRate = signal<number | null>(null);
  readonly editRateSource = signal<ExchangeRateResult['source'] | null>(null);
  readonly isLoadingEditRate = signal(false);
  readonly editExpenseCategory = signal<ExpenseCategory>('Other');
  readonly editExpenseDesc = signal('');

  readonly homeCurrency = computed(
    () => this.trip().budget?.currency || DEFAULT_CURRENCY,
  );

  readonly travelersCount = computed(() =>
    Math.min(99, Math.max(1, Math.trunc(this.trip().budget?.travelers ?? 1))),
  );

  readonly totalSpent = computed(() => {
    const home = this.homeCurrency();
    return (
      this.trip().budget?.expenses.reduce(
        (sum, e) => sum + getExpenseHomeAmount(e, home),
        0,
      ) ?? 0
    );
  });

  readonly budgetRemaining = computed(
    () => (this.trip().budget?.total ?? 0) - this.totalSpent(),
  );

  readonly budgetProgress = computed(() => {
    const total = this.trip().budget?.total ?? 0;
    return total <= 0 ? 0 : Math.min(100, (this.totalSpent() / total) * 100);
  });

  readonly perDaySpent = computed<number | null>(() => {
    const spent = this.totalSpent();
    const current = this.trip();
    if (spent <= 0) return null;
    const days =
      deriveTripSchedule(current).totalDays ||
      calculateTripDurationDays(current.startDate, current.endDate);
    return days && days > 0 ? spent / days : null;
  });

  readonly perPersonSpent = computed<number | null>(() => {
    const travelers = this.travelersCount();
    const spent = this.totalSpent();
    return travelers <= 1 || spent <= 0 ? null : spent / travelers;
  });

  readonly newExpenseConvertedPreview = computed<number | null>(() =>
    this.computeConvertedPreview(this.newExpenseAmount(), this.newExpenseRate()),
  );

  readonly editExpenseConvertedPreview = computed<number | null>(() =>
    this.computeConvertedPreview(this.editExpenseAmount(), this.editExpenseRate()),
  );

  readonly canAddExpense = computed(() =>
    this.isExpenseFormValid(
      this.newExpenseAmount(),
      this.newExpenseCurrency(),
      this.newExpenseRate(),
      this.newExpenseDesc(),
    ),
  );

  readonly canSaveExpenseEdit = computed(() =>
    this.isExpenseFormValid(
      this.editExpenseAmount(),
      this.editExpenseCurrency(),
      this.editExpenseRate(),
      this.editExpenseDesc(),
    ),
  );

  readonly expensesByCategory = computed<ExpenseDatum[]>(() => {
    const home = this.homeCurrency();
    const expenses = this.trip().budget?.expenses ?? [];
    const grouped = expenses.reduce<Record<string, number>>((acc, curr) => {
      acc[curr.category] =
        (acc[curr.category] ?? 0) + getExpenseHomeAmount(curr, home);
      return acc;
    }, {});

    const colors: Record<string, string> = {
      Transport: '#2563eb',
      Accommodation: '#7c3aed',
      Food: '#d95d39',
      Activities: '#0d9488',
      Other: '#64748b',
    };

    return Object.entries(grouped)
      .map(([category, amount]) => ({
        category: category as ExpenseCategory,
        amount,
        color: colors[category] ?? colors['Other'],
      }))
      .filter(item => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  });

  readonly pieChartData = computed(() => {
    const data = this.expensesByCategory();
    if (data.length === 0) return [];

    const pieGen = pie<ExpenseDatum>()
      .value(d => d.amount)
      .sort(null);
    const arcGen = arc<PieArcDatum<ExpenseDatum>>()
      .innerRadius(50)
      .outerRadius(76);

    return pieGen(data).map(d => ({
      path: arcGen(d) ?? '',
      color: d.data.color,
      category: d.data.category,
      amount: d.data.amount,
    }));
  });

  ngOnDestroy(): void {
    this.newRateSub?.unsubscribe();
    this.editRateSub?.unsubscribe();
  }

  protected getHomeAmount(expense: Expense): number {
    return getExpenseHomeAmount(expense, this.homeCurrency());
  }

  protected isForeignExpense(expense: Expense): boolean {
    return (
      Boolean(expense.currency) &&
      expense.currency!.toUpperCase() !== this.homeCurrency().toUpperCase()
    );
  }

  protected getRateSourceLabel(source: ExchangeRateResult['source']): string {
    switch (source) {
      case 'live':
        return this.i18n.t('budget.rateSourceLive');
      case 'cache':
        return this.i18n.t('budget.rateSourceCache');
      case 'fallback':
      default:
        return this.i18n.t('budget.rateSourceFallback');
    }
  }

  protected onTripCurrencyChange(currency: string): void {
    this.tripService.updateTripBudgetSettings(this.trip().id, {currency});
    if (this.showAddExpense()) {
      this.onNewExpenseCurrencyChange(this.newExpenseCurrency());
    }
  }

  protected stepTravelers(delta: number): void {
    this.tripService.updateTripBudgetSettings(this.trip().id, {
      travelers: this.travelersCount() + delta,
    });
  }

  protected openAddExpense(): void {
    this.editingExpenseId.set(null);
    this.newRateSub?.unsubscribe();
    this.newExpenseAmount.set(null);
    this.newExpenseDesc.set('');
    this.newExpenseCurrency.set(this.homeCurrency());
    this.newExpenseRate.set(null);
    this.newRateSource.set(null);
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(true);
  }

  protected closeAddExpense(): void {
    this.newRateSub?.unsubscribe();
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(false);
  }

  protected onNewExpenseCurrencyChange(currency: string): void {
    this.newRateSub?.unsubscribe();
    this.newExpenseCurrency.set(currency);
    const home = this.homeCurrency();
    if (currency === home) {
      this.newExpenseRate.set(null);
      this.newRateSource.set(null);
      this.isLoadingNewRate.set(false);
      return;
    }

    this.isLoadingNewRate.set(true);
    this.newRateSource.set(null);
    this.newRateSub = this.currencyService.getRate(currency, home).subscribe(res => {
      this.newExpenseRate.set(res.rate);
      this.newRateSource.set(res.source);
      this.isLoadingNewRate.set(false);
    });
  }

  protected onNewExpenseRateManualChange(value: string | number | null): void {
    const num = value === '' || value === null ? null : Number(value);
    this.newExpenseRate.set(num !== null && Number.isFinite(num) ? num : null);
    this.newRateSource.set(null);
  }

  protected onEditExpenseCurrencyChange(currency: string): void {
    this.editRateSub?.unsubscribe();
    this.editExpenseCurrency.set(currency);
    const home = this.homeCurrency();
    if (currency === home) {
      this.editExpenseRate.set(null);
      this.editRateSource.set(null);
      this.isLoadingEditRate.set(false);
      return;
    }

    this.isLoadingEditRate.set(true);
    this.editRateSource.set(null);
    this.editRateSub = this.currencyService.getRate(currency, home).subscribe(res => {
      this.editExpenseRate.set(res.rate);
      this.editRateSource.set(res.source);
      this.isLoadingEditRate.set(false);
    });
  }

  protected onEditExpenseRateManualChange(value: string | number | null): void {
    const num = value === '' || value === null ? null : Number(value);
    this.editExpenseRate.set(num !== null && Number.isFinite(num) ? num : null);
    this.editRateSource.set(null);
  }

  protected cancelEditExpense(): void {
    this.editRateSub?.unsubscribe();
    this.isLoadingEditRate.set(false);
    this.editingExpenseId.set(null);
  }

  protected saveBudgetTotal(): void {
    this.tripService.updateTripBudgetTotal(
      this.trip().id,
      Math.max(0, Number(this.newBudgetTotal()) || 0),
    );
    this.showEditBudget.set(false);
  }

  protected startEditBudget(): void {
    this.newBudgetTotal.set(this.trip().budget?.total ?? 0);
    this.showEditBudget.set(true);
  }

  protected addExpense(): void {
    if (!this.canAddExpense()) return;
    const currency = this.newExpenseCurrency();
    const isForeign = currency !== this.homeCurrency();

    this.tripService.addTripExpense(this.trip().id, {
      amount: this.newExpenseAmount()!,
      category: this.newExpenseCategory(),
      description: this.newExpenseDesc().trim(),
      date: new Date().toISOString(),
      currency: isForeign ? currency : undefined,
      exchangeRate: isForeign ? (this.newExpenseRate() ?? undefined) : undefined,
    });
    this.newRateSub?.unsubscribe();
    this.newExpenseAmount.set(null);
    this.newExpenseDesc.set('');
    this.newExpenseCurrency.set(this.homeCurrency());
    this.newExpenseRate.set(null);
    this.newRateSource.set(null);
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(false);
  }

  protected startEditExpense(expense: Expense): void {
    this.closeAddExpense();
    this.editRateSub?.unsubscribe();
    const home = this.homeCurrency();
    const expCurr = expense.currency?.trim().toUpperCase() || home;
    this.editExpenseAmount.set(expense.amount);
    this.editExpenseCategory.set(expense.category);
    this.editExpenseDesc.set(expense.description);
    this.editExpenseCurrency.set(expCurr);
    this.editExpenseRate.set(
      expCurr !== home ? (expense.exchangeRate ?? null) : null,
    );
    this.editRateSource.set(null);
    this.isLoadingEditRate.set(false);
    this.editingExpenseId.set(expense.id);
    if (expCurr !== home && !expense.exchangeRate) {
      this.onEditExpenseCurrencyChange(expCurr);
    }
  }

  protected saveExpenseEdit(expenseId: string): void {
    if (!this.canSaveExpenseEdit()) return;
    const currency = this.editExpenseCurrency();
    const isForeign = currency !== this.homeCurrency();
    this.tripService.updateTripExpense(this.trip().id, expenseId, {
      amount: this.editExpenseAmount()!,
      category: this.editExpenseCategory(),
      description: this.editExpenseDesc(),
      currency,
      exchangeRate: isForeign ? (this.editExpenseRate() ?? undefined) : undefined,
    });
    this.editRateSub?.unsubscribe();
    this.editingExpenseId.set(null);
  }

  protected removeExpense(expenseId: string): void {
    this.tripService.removeTripExpense(this.trip().id, expenseId);
  }

  private computeConvertedPreview(
    amount: number | null,
    rate: number | null,
  ): number | null {
    if (
      amount === null ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      rate === null ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      return null;
    }
    return amount * rate;
  }

  private isExpenseFormValid(
    amount: number | null,
    currency: string,
    rate: number | null,
    desc: string,
  ): boolean {
    const isForeign = currency !== this.homeCurrency();
    const rateOk =
      !isForeign || (rate !== null && Number.isFinite(rate) && rate > 0);
    return (
      amount !== null &&
      Number.isFinite(amount) &&
      amount > 0 &&
      rateOk &&
      desc.trim().length > 0
    );
  }
}
