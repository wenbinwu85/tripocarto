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
import {TripService} from './core/services/trip.service';
import {I18nService} from './core/services/i18n.service';
import {HeaderActionsComponent} from './shared/components/header-actions/header-actions.component';
import {ToastBarComponent} from './shared/components/toast-bar/toast-bar.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-root',
  imports: [RouterOutlet, MatIconModule, HeaderActionsComponent, ToastBarComponent],
  host: {
    '(document:keydown)': 'onGlobalKeydown($event)',
  },
  templateUrl: './app.html',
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
