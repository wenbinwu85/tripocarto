import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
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
    <div class="relative flex min-h-screen flex-col">
      <!-- Floating Command Island (Dashboard only) -->
      @if (isDashboard()) {
        <div
          class="fixed top-4 right-4 z-50 flex flex-col items-end gap-2"
          [class]="isNavExpanded() ? 'left-4 md:left-auto' : ''"
        >
          @if (isNavExpanded()) {
            <nav
              [attr.aria-label]="i18n.t('nav.mapFiltersLabel')"
              class="hud-glass hud-enter flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 md:w-auto md:flex-nowrap md:justify-end md:gap-3 md:rounded-full md:px-3.5"
            >
              <!-- Search with / shortcut -->
              <div class="relative w-full transition-all md:w-52 md:focus-within:w-64">
                <mat-icon
                  class="pointer-events-none absolute top-1/2 left-2.5 h-[16px] w-[16px] -translate-y-1/2 text-[16px] text-slate-400"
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
                  class="w-full rounded-full border border-slate-900/10 bg-white/75 py-1.5 pr-8 pl-8 text-xs font-medium text-slate-800 placeholder:text-slate-400 transition-all focus:border-slate-900/30 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/25"
                />
                @if (tripService.searchQuery()) {
                  <button
                    type="button"
                    (click)="tripService.searchQuery.set('')"
                    class="absolute top-1/2 right-2 flex h-4 w-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-slate-200/80 text-slate-600 transition-colors hover:bg-slate-300"
                    [attr.aria-label]="i18n.t('nav.clearSearch')"
                  >
                    <mat-icon class="h-[12px] w-[12px] text-[12px]">close</mat-icon>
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
                  class="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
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
                  class="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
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
                  class="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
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
                class="flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors"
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
                class="flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors"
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
                  class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-800"
                  [title]="i18n.t('nav.collapseBarTitle')"
                  [attr.aria-label]="i18n.t('nav.collapseBarAria')"
                >
                  <mat-icon class="block h-[18px] w-[18px] text-[18px]">close</mat-icon>
                </button>
              </div>
            </nav>
          } @else {
            <button
              type="button"
              (click)="isNavExpanded.set(true)"
              class="hud-glass group flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-700 transition-all hover:bg-white hover:text-slate-950"
              [title]="i18n.t('nav.expandBarTitle')"
              [attr.aria-label]="i18n.t('nav.expandBarAria')"
            >
              <mat-icon class="h-[20px] w-[20px] text-[20px] transition-transform group-hover:scale-110">
                tune
              </mat-icon>
            </button>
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

  readonly searchInput =
    viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly isNavExpanded = signal(true);
  readonly isDashboard = signal(this.isRootPath(this.router.url));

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
