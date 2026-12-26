import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../services/i18n.service';
import {
  MediaStorageService,
  formatByteSize,
} from '../../services/media-storage.service';
import {PwaService} from '../../services/pwa.service';
import {ThemePreference, ThemeService} from '../../services/theme.service';
import {TripService} from '../../services/trip.service';
import {UnitsService} from '../../services/units.service';
import {getDaysUntil} from '../../utils/date.utils';

@Component({
  selector: 'app-header-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closePopovers()',
  },
  template: `
    <div class="relative flex items-center gap-1.5">
      @if (!pwa.isOnline()) {
        <span
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 font-mono text-[10px] font-semibold whitespace-nowrap text-amber-900"
        >
          <mat-icon class="h-[12px] w-[12px] text-[12px]">wifi_off</mat-icon>
          <span>{{ i18n.t('pwa.offlineBadge') }}</span>
        </span>
      }

      <!-- Language Switcher -->
      <button
        type="button"
        (click)="toggleLocale()"
        class="flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-900/10 bg-white/75 px-3 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition-colors hover:bg-white hover:text-[#d95d39] active:scale-95 md:h-8 md:min-w-8 md:px-2.5"
        [attr.aria-label]="i18n.t('nav.switchLanguageAria')"
        [title]="i18n.t('nav.switchLanguageAria')"
      >
        {{ i18n.isZh() ? 'EN' : '中文' }}
      </button>

      <!-- Theme Toggle -->
      <button
        type="button"
        (click)="theme.toggle()"
        class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-900/10 bg-white/75 text-slate-700 transition-colors hover:bg-white hover:text-[#d95d39] active:scale-95 md:h-8 md:w-8"
        [attr.aria-label]="
          theme.isDark()
            ? i18n.t('theme.switchToLightAria')
            : i18n.t('theme.switchToDarkAria')
        "
        [title]="
          theme.isDark()
            ? i18n.t('theme.switchToLightAria')
            : i18n.t('theme.switchToDarkAria')
        "
        [attr.aria-pressed]="theme.isDark()"
      >
        <mat-icon class="block h-[16px] w-[16px] text-[16px]">
          {{ theme.isDark() ? 'light_mode' : 'dark_mode' }}
        </mat-icon>
      </button>

      <!-- Upcoming Trips Bell -->
      <div class="relative">
        <button
          type="button"
          (click)="toggleNotifications()"
          class="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950 active:scale-95 md:h-8 md:w-8"
          [attr.aria-label]="i18n.t('header.upcomingTrips')"
          [attr.aria-expanded]="openMenu() === 'notifications'"
        >
          <mat-icon class="block h-[18px] w-[18px] text-[18px]">notifications_none</mat-icon>
          @if (upcomingTrips().length > 0) {
            <span
              class="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d95d39] px-1 font-mono text-[9.5px] font-semibold leading-none text-white shadow-sm md:top-0.5 md:right-0.5"
            >
              {{ upcomingTrips().length }}
            </span>
          }
        </button>

        @if (openMenu() === 'notifications') {
          <div
            role="menu"
            [attr.aria-label]="i18n.t('header.upcomingTrips')"
            class="hud-glass-elevated hud-enter absolute top-full right-0 z-[120] mt-2.5 w-76 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl"
          >
            <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/70 px-4 py-3">
              <span class="font-serif text-sm font-semibold text-slate-900">
                {{ i18n.t('header.plannedTrips') }}
              </span>
              <span class="rounded-full bg-slate-900/6 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                {{ i18n.t('header.totalCount', {count: upcomingTrips().length}) }}
              </span>
            </div>

            <div class="hud-scrollbar max-h-[min(70dvh,22rem)] overflow-y-auto p-2">
              @for (item of upcomingTrips(); track item.trip.id) {
                <button
                  type="button"
                  role="menuitem"
                  (click)="navigateToTrip(item.trip.id)"
                  class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-900/5"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white"
                      [style.backgroundColor]="item.trip.color"
                    ></span>
                    <div class="min-w-0">
                      <p class="truncate text-sm font-semibold text-slate-900">
                        {{ item.trip.name }}
                      </p>
                      <p class="font-mono text-[10.5px] text-slate-500">
                        @if (item.startDateLabel) {
                          {{ item.startDateLabel }}
                        } @else {
                          {{ i18n.t('header.datesNotSet') }}
                        }
                      </p>
                    </div>
                  </div>
                  @if (item.daysLabel) {
                    <span
                      class="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold"
                      [class]="
                        item.isPastDue
                          ? 'bg-amber-500/15 text-amber-800'
                          : 'bg-[#d95d39]/12 text-[#b84323]'
                      "
                    >
                      {{ item.daysLabel }}
                    </span>
                  }
                </button>
              } @empty {
                <p class="px-3 py-6 text-center text-xs italic text-slate-500">
                  {{ i18n.t('header.noPlannedTrips') }}
                </p>
              }
            </div>
          </div>
        }
      </div>

      <!-- Profile & Data Menu -->
      <div class="relative">
        <button
          type="button"
          (click)="toggleProfile()"
          class="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-slate-900/10 bg-slate-900 text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] active:scale-95 md:h-8 md:w-8"
          [title]="i18n.t('header.accountMenuAria')"
          [attr.aria-label]="i18n.t('header.accountMenuAria')"
          [attr.aria-expanded]="openMenu() === 'profile'"
        >
          <mat-icon class="block h-[17px] w-[17px] text-[17px]">settings</mat-icon>
          @if (tripService.storageStatus() === 'error') {
            <span
              class="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500"
              aria-hidden="true"
            ></span>
          }
        </button>

        @if (openMenu() === 'profile') {
          <div
            role="menu"
            [attr.aria-label]="i18n.t('header.accountMenuAria')"
            class="hud-glass-elevated hud-enter hud-scrollbar absolute top-full right-0 z-[120] mt-2.5 max-h-[min(78dvh,38rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl"
          >
            <div class="border-b border-slate-900/8 bg-[#f3f0ea]/70 px-4 py-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-serif text-sm font-semibold text-slate-900">
                    {{ i18n.t('data.title') }}
                  </p>
                  <p class="mt-0.5 text-[11px] text-slate-500">
                    {{ i18n.t('header.storageSubtitle') }}
                  </p>
                </div>
                <span
                  class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold"
                  [class]="
                    tripService.storageStatus() === 'error'
                      ? 'bg-red-500/12 text-red-700'
                      : tripService.storageStatus() === 'saving'
                        ? 'bg-amber-500/15 text-amber-800'
                        : 'bg-emerald-500/12 text-emerald-800'
                  "
                >
                  <span
                    class="h-1.5 w-1.5 rounded-full"
                    [class]="
                      tripService.storageStatus() === 'error'
                        ? 'bg-red-500'
                        : tripService.storageStatus() === 'saving'
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    "
                  ></span>
                  {{
                    tripService.storageStatus() === 'error'
                      ? i18n.t('header.statusError')
                      : tripService.storageStatus() === 'saving'
                        ? i18n.t('header.statusSaving')
                        : i18n.t('header.statusSaved')
                  }}
                </span>
              </div>

              <div class="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span>{{ i18n.t('header.storageUsed', {size: storageSizeLabel()}) }}</span>
                <span
                  class="inline-flex items-center gap-1 font-semibold"
                  [class]="pwa.isOnline() ? 'text-emerald-700' : 'text-amber-700'"
                >
                  <mat-icon class="h-[12px] w-[12px] text-[12px]">
                    {{ pwa.isOnline() ? 'wifi' : 'wifi_off' }}
                  </mat-icon>
                  <span>
                    {{
                      pwa.isOnline()
                        ? i18n.t('pwa.onlineMode')
                        : i18n.t('pwa.offlineMode')
                    }}
                  </span>
                </span>
              </div>
              @if (lastSavedLabel(); as savedLabel) {
                <p class="mt-0.5 text-right font-mono text-[9.5px] text-slate-400">
                  {{ savedLabel }}
                </p>
              }

              <!-- Offline Media Storage Readout -->
              <div class="mt-2 rounded-xl border border-slate-900/6 bg-white/70 px-2.5 py-2">
                <div class="flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span class="flex items-center gap-1 font-medium text-slate-600">
                    <mat-icon class="h-[13px] w-[13px] text-[13px] text-teal-700">perm_media</mat-icon>
                    <span>{{ i18n.t('header.offlineMedia') }}</span>
                  </span>
                  <span class="font-semibold text-slate-800">{{ offlineMediaLabel() }}</span>
                </div>
                @if (quotaPercent() !== null) {
                  <div class="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-900/10">
                    <div
                      class="h-full rounded-full bg-teal-600 transition-all duration-300"
                      [style.width.%]="quotaPercent()"
                    ></div>
                  </div>
                  <p class="mt-1 font-mono text-[9px] text-slate-400">
                    {{ quotaLabel() }}
                  </p>
                }
              </div>

              @if (tripService.storageError(); as storageErr) {
                <p class="mt-2 rounded-xl bg-red-500/12 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
                  {{ storageErr }}
                </p>
              }

              <div class="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-900/6 bg-white/80 p-2 text-center">
                <div>
                  <p class="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {{ tripService.pastTrips().length }}
                  </p>
                  <p class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    {{ i18n.t('header.statPast') }}
                  </p>
                </div>
                <div>
                  <p class="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {{ tripService.plannedTrips().length }}
                  </p>
                  <p class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    {{ i18n.t('header.statPlanned') }}
                  </p>
                </div>
                <div>
                  <p class="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {{ tripService.totalBucketListItems() }}
                  </p>
                  <p class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    {{ i18n.t('header.statBucket') }}
                  </p>
                </div>
              </div>
            </div>

            <div class="flex flex-col gap-1 p-2">
              @if (pwa.updateAvailable()) {
                <button
                  type="button"
                  role="menuitem"
                  (click)="pwa.activateUpdateAndReload()"
                  class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl bg-teal-600/12 px-3 py-2.5 text-left text-sm font-semibold text-teal-800 transition-colors hover:bg-teal-600/20"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">system_update</mat-icon>
                  <span>{{ i18n.t('pwa.updateAvailable') }}</span>
                </button>
              }

              @if (pwa.canInstall()) {
                <button
                  type="button"
                  role="menuitem"
                  (click)="pwa.promptInstall()"
                  class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl bg-slate-900 px-3 py-2.5 text-left text-sm font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">install_desktop</mat-icon>
                  <span>{{ i18n.t('pwa.installApp') }}</span>
                </button>
              }

              <div class="mb-1 flex items-center justify-between gap-2 px-3 py-1">
                <span class="font-mono text-[9.5px] font-medium uppercase tracking-wider text-slate-500">
                  {{ i18n.t('theme.label') }}
                </span>
                <div
                  class="flex rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5"
                  role="group"
                  [attr.aria-label]="i18n.t('theme.label')"
                >
                  @for (opt of themeOptions; track opt.value) {
                    <button
                      type="button"
                      (click)="theme.setPreference(opt.value)"
                      class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                      [class]="
                        theme.preference() === opt.value
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      "
                      [attr.aria-pressed]="theme.preference() === opt.value"
                    >
                      {{ i18n.t(opt.labelKey) }}
                    </button>
                  }
                </div>
              </div>

              <div class="mb-1 flex items-center justify-between gap-2 px-3 py-1">
                <span class="font-mono text-[9.5px] font-medium uppercase tracking-wider text-slate-500">
                  {{ i18n.t('units.temperatureLabel') }}
                </span>
                <div
                  class="flex rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5"
                  role="group"
                  [attr.aria-label]="i18n.t('units.temperatureLabel')"
                >
                  <button
                    type="button"
                    (click)="units.setTemperatureUnit('c')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors"
                    [class]="
                      units.temperatureUnit() === 'c'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                    [attr.aria-pressed]="units.temperatureUnit() === 'c'"
                  >
                    &deg;C
                  </button>
                  <button
                    type="button"
                    (click)="units.setTemperatureUnit('f')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors"
                    [class]="
                      units.temperatureUnit() === 'f'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                    [attr.aria-pressed]="units.temperatureUnit() === 'f'"
                  >
                    &deg;F
                  </button>
                </div>
              </div>

              <div class="mb-1 flex items-center justify-between gap-2 px-3 py-1">
                <span class="font-mono text-[9.5px] font-medium uppercase tracking-wider text-slate-500">
                  {{ i18n.t('units.distanceLabel') }}
                </span>
                <div
                  class="flex rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5"
                  role="group"
                  [attr.aria-label]="i18n.t('units.distanceLabel')"
                >
                  <button
                    type="button"
                    (click)="units.setDistanceUnit('km')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                    [class]="
                      units.distanceUnit() === 'km'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                    [attr.aria-pressed]="units.distanceUnit() === 'km'"
                  >
                    {{ i18n.t('units.km') }}
                  </button>
                  <button
                    type="button"
                    (click)="units.setDistanceUnit('mi')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                    [class]="
                      units.distanceUnit() === 'mi'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                    [attr.aria-pressed]="units.distanceUnit() === 'mi'"
                  >
                    {{ i18n.t('units.mi') }}
                  </button>
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                (click)="exportJson()"
                class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-slate-950"
              >
                <mat-icon class="h-[18px] w-[18px] text-[18px] text-slate-500">download</mat-icon>
                <span>{{ i18n.t('header.exportBackup') }}</span>
              </button>
              <p class="px-3 text-[10px] leading-snug text-slate-400">
                {{ i18n.t('header.exportLocalMediaNote') }}
              </p>

              <div class="mt-1 flex items-center justify-between px-3 pt-1">
                <span class="font-mono text-[9.5px] font-medium uppercase tracking-wider text-slate-500">
                  {{ i18n.t('header.importMode') }}
                </span>
                <div class="flex rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5">
                  <button
                    type="button"
                    (click)="importMode.set('merge')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                    [class]="
                      importMode() === 'merge'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                  >
                    {{ i18n.t('header.importMerge') }}
                  </button>
                  <button
                    type="button"
                    (click)="importMode.set('replace')"
                    class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                    [class]="
                      importMode() === 'replace'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    "
                  >
                    {{ i18n.t('header.importReplace') }}
                  </button>
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                (click)="triggerImport()"
                class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-slate-950"
              >
                <mat-icon class="h-[18px] w-[18px] text-[18px] text-slate-500">upload</mat-icon>
                <span>
                  {{
                    importMode() === 'merge'
                      ? i18n.t('header.importJsonMerge')
                      : i18n.t('header.importJsonReplace')
                  }}
                </span>
              </button>
              <input
                #importInput
                type="file"
                accept="application/json,.json"
                class="hidden"
                (change)="onFileSelected($event)"
              />

              <div class="my-1 border-t border-slate-900/8"></div>

              @if (!confirmReset()) {
                <button
                  type="button"
                  role="menuitem"
                  (click)="confirmReset.set(true)"
                  class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">restart_alt</mat-icon>
                  <span>{{ i18n.t('header.resetDemoData') }}</span>
                </button>
              } @else {
                <div class="flex items-center justify-between gap-2 rounded-xl bg-red-500/10 px-3 py-2">
                  <span class="text-xs font-medium text-red-700">
                    {{ i18n.t('header.replaceAllConfirm') }}
                  </span>
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      (click)="confirmReset.set(false)"
                      class="min-h-9 cursor-pointer rounded-lg px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white/90"
                    >
                      {{ i18n.t('common.cancel') }}
                    </button>
                    <button
                      type="button"
                      (click)="resetDemoData()"
                      class="min-h-9 cursor-pointer rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
                    >
                      {{ i18n.t('common.reset') }}
                    </button>
                  </div>
                </div>
              }

              @if (statusMessage()) {
                <p
                  class="mt-1 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                  [class]="
                    statusError()
                      ? 'bg-red-500/10 text-red-700'
                      : 'bg-emerald-500/10 text-emerald-800'
                  "
                >
                  {{ statusMessage() }}
                </p>
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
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

  readonly importInput =
    viewChild<ElementRef<HTMLInputElement>>('importInput');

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
    const blob = new Blob([json], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tripocarto-trips.json';
    link.click();
    URL.revokeObjectURL(url);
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
