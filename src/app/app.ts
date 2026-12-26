import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {NavigationEnd, Router, RouterOutlet} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {filter} from 'rxjs/operators';
import {TripService} from './services/trip.service';
import {I18nService} from './services/i18n.service';
import {HeaderActionsComponent} from './components/header-actions/header-actions.component';
import {ToastBarComponent} from './components/toast-bar/toast-bar.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-root',
  imports: [RouterOutlet, MatIconModule, HeaderActionsComponent, ToastBarComponent],
  host: {
    '(document:keydown)': 'onGlobalKeydown($event)',
  },
  template: `
    <div class="relative flex min-h-dvh flex-col">
      <!-- Floating Command Island (Dashboard only) -->
      @if (isDashboard()) {
        <div
          class="fixed top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-50 flex flex-col items-end gap-2 md:top-4 md:right-4"
          [class]="isNavExpanded() ? 'left-3 md:left-auto' : ''"
        >
          @if (isNavExpanded()) {
            <nav
              [attr.aria-label]="i18n.t('nav.mapFiltersLabel')"
              class="hud-glass hud-enter flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 md:w-auto md:flex-nowrap md:justify-end md:gap-3 md:rounded-full md:px-3.5"
            >
              <!-- Search with / shortcut -->
              <div class="relative w-full transition-all md:w-52 md:focus-within:w-64">
                <mat-icon
                  class="pointer-events-none absolute top-1/2 left-3 h-[16px] w-[16px] -translate-y-1/2 text-[16px] text-slate-400 md:left-2.5"
                >
                  search
                </mat-icon>
                <input
                  #searchInput
                  type="text"
                  [attr.aria-label]="i18n.t('nav.searchAria')"
                  [placeholder]="i18n.t('nav.searchPlaceholder')"
                  [value]="tripService.searchQuery()"
                  (input)="onSearchInput($event)"
                  class="min-h-10 w-full rounded-full border border-slate-900/10 bg-white/75 py-2 pr-10 pl-9 text-xs font-medium text-slate-800 placeholder:text-slate-400 transition-all focus:border-slate-900/30 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/25 md:min-h-0 md:py-1.5 md:pr-8 md:pl-8"
                />
                @if (tripService.searchQuery()) {
                  <button
                    type="button"
                    (click)="tripService.searchQuery.set('')"
                    class="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/80 md:right-1.5 md:h-5 md:w-5"
                    [attr.aria-label]="i18n.t('nav.clearSearch')"
                  >
                    <span class="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200/80 md:h-4 md:w-4">
                      <mat-icon class="h-[12px] w-[12px] text-[12px]">close</mat-icon>
                    </span>
                  </button>
                } @else {
                  <kbd
                    class="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-slate-900/12 bg-[#f3f0ea] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-slate-500 sm:inline-block"
                  >
                    /
                  </kbd>
                }
              </div>

              <!-- Segmented Filter Bar -->
              <div
                class="flex items-center gap-0.5 rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5"
                role="group"
                [attr.aria-label]="i18n.t('nav.filterTripsAria')"
              >
                <button
                  type="button"
                  (click)="tripService.filterStatus.set('all')"
                  class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:min-h-0 md:px-2.5 md:py-1"
                  [class]="
                    tripService.filterStatus() === 'all'
                      ? 'bg-slate-900 text-[#fcfbf8] shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  "
                >
                  {{ i18n.t('common.all') }}
                </button>
                <button
                  type="button"
                  (click)="tripService.filterStatus.set('planned')"
                  class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:min-h-0 md:px-2.5 md:py-1"
                  [class]="
                    tripService.filterStatus() === 'planned'
                      ? 'bg-[#d95d39] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  "
                >
                  {{ i18n.t('common.planned') }}
                </button>
                <button
                  type="button"
                  (click)="tripService.filterStatus.set('past')"
                  class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:min-h-0 md:px-2.5 md:py-1"
                  [class]="
                    tripService.filterStatus() === 'past'
                      ? 'bg-slate-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  "
                >
                  {{ i18n.t('common.past') }}
                </button>
              </div>

              <!-- Bucket List Map Toggle -->
              <button
                type="button"
                (click)="
                  tripService.showBucketListOnMap.set(
                    !tripService.showBucketListOnMap()
                  )
                "
                class="flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors md:min-h-0 md:px-2.5 md:py-1"
                [class]="
                  tripService.showBucketListOnMap()
                    ? 'border-[#d95d39]/25 bg-[#d95d39]/12 text-[#b84323]'
                    : 'border-slate-900/10 bg-white/50 text-slate-500 hover:text-slate-800'
                "
                [title]="i18n.t('nav.toggleBucketPinsTitle')"
                [attr.aria-pressed]="tripService.showBucketListOnMap()"
              >
                <mat-icon class="h-[14px] w-[14px] text-[14px]">
                  {{
                    tripService.showBucketListOnMap()
                      ? 'visibility'
                      : 'visibility_off'
                  }}
                </mat-icon>
                <span class="hidden lg:inline">{{ i18n.t('nav.pins') }}</span>
              </button>

              <!-- Visited Countries Overlay Toggle -->
              <button
                type="button"
                (click)="
                  tripService.showCountriesOnMap.set(
                    !tripService.showCountriesOnMap()
                  )
                "
                class="flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors md:min-h-0 md:px-2.5 md:py-1"
                [class]="
                  tripService.showCountriesOnMap()
                    ? 'border-teal-600/30 bg-teal-600/12 text-teal-800'
                    : 'border-slate-900/10 bg-white/50 text-slate-500 hover:text-slate-800'
                "
                [title]="i18n.t('nav.toggleCountriesTitle')"
                [attr.aria-label]="i18n.t('nav.countries')"
                [attr.aria-pressed]="tripService.showCountriesOnMap()"
              >
                <mat-icon class="h-[14px] w-[14px] text-[14px]">public</mat-icon>
                <span class="hidden lg:inline">{{ i18n.t('nav.countries') }}</span>
              </button>

              <div class="hidden h-5 w-px bg-slate-900/10 md:block"></div>

              <!-- Right Actions -->
              <div class="flex shrink-0 items-center gap-1">
                <app-header-actions />
                <button
                  type="button"
                  (click)="isNavExpanded.set(false)"
                  class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-800 md:h-8 md:w-8"
                  [title]="i18n.t('nav.collapseBarTitle')"
                  [attr.aria-label]="i18n.t('nav.collapseBarAria')"
                >
                  <mat-icon class="block h-[18px] w-[18px] text-[18px]">close</mat-icon>
                </button>
              </div>
            </nav>
          } @else {
            <div class="hud-glass flex items-center gap-1 rounded-full p-1 md:gap-0 md:p-0">
              <div class="flex items-center md:hidden">
                <app-header-actions />
              </div>
              <div class="mx-0.5 h-5 w-px bg-slate-900/10 md:hidden"></div>
              <button
                type="button"
                (click)="isNavExpanded.set(true)"
                class="group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-700 transition-all hover:bg-white hover:text-slate-950 active:scale-95 md:h-11 md:w-11"
                [title]="i18n.t('nav.expandBarTitle')"
                [attr.aria-label]="i18n.t('nav.expandBarAria')"
              >
                <mat-icon class="h-[20px] w-[20px] text-[20px] transition-transform group-hover:scale-110">
                  tune
                </mat-icon>
                @if (hasActiveFilters()) {
                  <span
                    class="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#d95d39] ring-2 ring-white"
                    aria-hidden="true"
                  ></span>
                }
              </button>
            </div>
          }
        </div>
      }

      <!-- Main Content -->
      <main class="flex flex-1 flex-col">
        <router-outlet></router-outlet>
      </main>

      <app-toast-bar />
    </div>
  `,
})
export class App {
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly searchInput =
    viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly isNavExpanded = signal(
    this.isBrowser ? window.innerWidth >= 768 : true,
  );
  readonly isDashboard = signal(this.isRootPath(this.router.url));
  readonly hasActiveFilters = computed(
    () =>
      Boolean(this.tripService.searchQuery().trim()) ||
      this.tripService.filterStatus() !== 'all' ||
      !this.tripService.showBucketListOnMap() ||
      this.tripService.showCountriesOnMap(),
  );

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(event => {
        this.isDashboard.set(this.isRootPath(event.urlAfterRedirects));
      });
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.tripService.searchQuery.set(value);
  }

  protected onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || !this.isDashboard()) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (['input', 'textarea', 'select'].includes(target.tagName.toLowerCase()) ||
        target.isContentEditable)
    ) {
      return;
    }

    event.preventDefault();
    this.isNavExpanded.set(true);
    setTimeout(() => {
      const input = this.searchInput()?.nativeElement;
      if (input) {
        input.focus();
      }
    }, 0);
  }

  private isRootPath(url: string): boolean {
    const path = url.split('?')[0].split('#')[0];
    return path === '/' || path === '';
  }
}
