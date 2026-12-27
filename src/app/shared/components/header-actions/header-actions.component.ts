import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../../core/services/i18n.service';
import {
  MediaStorageService,
  formatByteSize,
} from '../../../core/services/media-storage.service';
import {PwaService} from '../../../core/services/pwa.service';
import {ThemePreference, ThemeService} from '../../../core/services/theme.service';
import {TripService} from '../../../core/services/trip.service';
import {UnitsService} from '../../../core/services/units.service';
import {getDaysUntil} from '../../../core/utils/date.utils';
import {downloadTextFile} from '../../../core/utils/download.utils';

@Component({
  selector: 'app-header-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  templateUrl: './header-actions.component.html',
})
export class HeaderActionsComponent {
  readonly tripService = inject(TripService);
  readonly mediaStorage = inject(MediaStorageService);
  readonly pwa = inject(PwaService);
  readonly theme = inject(ThemeService);
  readonly units = inject(UnitsService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  protected readonly themeOptions: {
    value: ThemePreference;
    labelKey: 'theme.light' | 'theme.dark' | 'theme.system';
  }[] = [
    {value: 'light', labelKey: 'theme.light'},
    {value: 'dark', labelKey: 'theme.dark'},
    {value: 'system', labelKey: 'theme.system'},
  ];

  readonly menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end');

  readonly importInput =
    viewChild<ElementRef<HTMLInputElement>>('importInput');

  protected readonly popoverPositionClass = computed(() =>
    this.menuPlacement() === 'top-start'
      ? 'bottom-full left-0 mb-2.5'
      : 'top-full right-0 mt-2.5',
  );

  protected readonly openMenu = signal<'notifications' | 'profile' | null>(
    null,
  );
  protected readonly confirmReset = signal(false);
  protected readonly importMode = signal<'merge' | 'replace'>('merge');
  protected readonly statusMessage = signal('');
  protected readonly statusError = signal(false);

  protected readonly storageSizeLabel = computed(() =>
    formatByteSize(this.tripService.storageBytesUsed()),
  );

  protected readonly offlineMediaLabel = computed(() => {
    const count = this.mediaStorage.mediaCount();
    const size = formatByteSize(this.mediaStorage.mediaBytes());
    if (count === 0) return this.i18n.t('header.mediaNone');
    if (count === 1) return this.i18n.t('header.mediaOne', {size});
    return this.i18n.t('header.mediaSummary', {count, size});
  });

  protected readonly quotaPercent = computed<number | null>(() => {
    const quota = this.mediaStorage.quotaBytes();
    const usage = this.mediaStorage.usageBytes();
    if (!quota || quota <= 0 || usage === null) return null;
    return Math.min(100, Math.max(0.5, (usage / quota) * 100));
  });

  protected readonly quotaLabel = computed(() => {
    const quota = this.mediaStorage.quotaBytes();
    const usage = this.mediaStorage.usageBytes();
    if (!quota || usage === null) return '';
    return this.i18n.t('header.quotaUsage', {
      used: formatByteSize(usage),
      quota: formatByteSize(quota),
    });
  });

  protected readonly lastSavedLabel = computed(() => {
    const savedAt = this.tripService.lastSavedAt();
    return savedAt ? this.i18n.formatShortTime(savedAt) : '';
  });

  protected readonly upcomingTrips = computed(() => {
    // Track locale reactively so date labels and countdowns refresh immediately
    this.i18n.locale();
    return this.tripService
      .plannedTrips()
      .map(trip => {
        const startDateLabel = trip.startDate
          ? this.i18n.formatShortDate(trip.startDate)
          : '';
        const days = getDaysUntil(trip.startDate);
        let daysLabel = '';
        let isPastDue = false;
        if (days !== null) {
          if (days > 1) {
            daysLabel = this.i18n.t('common.inDays', {count: days});
          } else if (days === 1) {
            daysLabel = this.i18n.t('common.tomorrow');
          } else if (days === 0) {
            daysLabel = this.i18n.t('common.today');
          } else {
            daysLabel = this.i18n.t('common.daysAgo', {count: Math.abs(days)});
            isPastDue = true;
          }
        }
        return {trip, startDateLabel, days, daysLabel, isPastDue};
      })
      .sort((a, b) => {
        if (a.days === null && b.days === null) return 0;
        if (a.days === null) return 1;
        if (b.days === null) return -1;
        return a.days - b.days;
      });
  });

  protected toggleLocale(): void {
    this.statusMessage.set('');
    void this.i18n.toggleLocale();
  }

  protected toggleNotifications(): void {
    this.confirmReset.set(false);
    this.statusMessage.set('');
    this.openMenu.update(current =>
      current === 'notifications' ? null : 'notifications',
    );
  }

  protected toggleProfile(): void {
    this.confirmReset.set(false);
    this.statusMessage.set('');
    const willOpen = this.openMenu() !== 'profile';
    this.openMenu.set(willOpen ? 'profile' : null);
    if (willOpen) {
      void this.mediaStorage.refreshStorageStats();
    }
  }

  dismissOverlay(): boolean {
    if (this.openMenu() === null && !this.confirmReset()) {
      return false;
    }
    this.closePopovers();
    return true;
  }

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (this.dismissOverlay()) {
      event.preventDefault();
    }
  }

  protected closePopovers(): void {
    this.openMenu.set(null);
    this.confirmReset.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (
      this.openMenu() !== null &&
      target instanceof Node &&
      !this.elementRef.nativeElement.contains(target)
    ) {
      this.closePopovers();
    }
  }

  protected navigateToTrip(tripId: string): void {
    this.closePopovers();
    void this.router.navigate(['/trip', tripId]);
  }

  protected exportJson(): void {
    const json = this.tripService.exportData();
    downloadTextFile(json, 'application/json', 'tripocarto-trips.json');
    this.statusError.set(false);
    this.statusMessage.set(this.i18n.t('header.backupExported'));
  }

  protected triggerImport(): void {
    this.importInput()?.nativeElement.click();
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const mode = this.importMode();
    file
      .text()
      .then(text => {
        const result = this.tripService.importData(text, mode);
        if (result.ok) {
          this.statusError.set(false);
          const tripLabel =
            result.tripsCount === 1
              ? this.i18n.t('header.tripOne')
              : this.i18n.t('header.tripMany', {
                  count: result.tripsCount ?? 0,
                });
          this.statusMessage.set(
            mode === 'merge'
              ? this.i18n.t('header.mergedTrips', {count: tripLabel})
              : this.i18n.t('header.importedTrips', {count: tripLabel}),
          );
          void this.mediaStorage.refreshStorageStats();
        } else {
          this.statusError.set(true);
          this.statusMessage.set(
            result.error ?? this.i18n.t('header.importFailed'),
          );
        }
      })
      .catch(() => {
        this.statusError.set(true);
        this.statusMessage.set(this.i18n.t('header.couldNotReadFile'));
      });
  }

  protected resetDemoData(): void {
    this.tripService.resetDemoData();
    void this.mediaStorage.refreshStorageStats();
    this.confirmReset.set(false);
    this.statusError.set(false);
    this.statusMessage.set(this.i18n.t('header.demoDataRestored'));
    void this.router.navigate(['/']);
  }
}
