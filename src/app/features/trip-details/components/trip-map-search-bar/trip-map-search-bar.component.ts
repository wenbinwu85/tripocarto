import {isPlatformBrowser} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {MatIconModule} from '@angular/material/icon';
import {
  NEVER,
  Subject,
  catchError,
  distinctUntilChanged,
  map,
  merge,
  of,
  switchMap,
  tap,
  timer,
} from 'rxjs';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';

let nextDropdownId = 0;

@Component({
  selector: 'app-trip-map-search-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    class: 'block',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <div
      [class]="
        compact()
          ? 'relative flex flex-col items-end gap-2'
          : 'relative flex flex-col items-center gap-2'
      "
    >
      @if (compact()) {
        <button
          type="button"
          (click)="isExpanded() ? collapseSearch() : expandSearch()"
          [attr.aria-label]="i18n.t('mapSearch.openSearchAria')"
          [attr.aria-expanded]="isExpanded()"
          [attr.title]="i18n.t('mapSearch.openSearchAria')"
          [class]="
            isExpanded()
              ? 'hud-glass flex h-11 min-h-11 w-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-[#d95d39] transition-colors focus:outline-none focus:ring-2 focus:ring-[#d95d39]/40'
              : 'hud-glass flex h-11 min-h-11 w-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-slate-700 transition-colors hover:text-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/40'
          "
        >
          <mat-icon class="h-[20px] w-[20px] text-[20px]">search</mat-icon>
        </button>
      }

      @if (!compact() || isExpanded()) {
        <div
          role="search"
          [class]="
            compact()
              ? 'hud-enter relative z-40 w-[min(22rem,calc(100vw-2rem))]'
              : 'relative w-full'
          "
        >
            <div
              class="hud-glass flex min-h-11 items-center gap-2 rounded-full px-3.5 transition-shadow focus-within:border-[#d95d39] focus-within:ring-2 focus-within:ring-[#d95d39]/25"
            >
              <mat-icon
                class="pointer-events-none h-[18px] w-[18px] shrink-0 text-[18px] text-slate-500"
              >
                search
              </mat-icon>
              <input
                #searchInput
                type="text"
                inputmode="search"
                autocomplete="off"
                role="combobox"
                aria-autocomplete="list"
                [attr.aria-label]="i18n.t('mapSearch.placeholder')"
                [attr.aria-expanded]="showDropdown()"
                [attr.aria-controls]="dropdownId"
                [placeholder]="i18n.t('mapSearch.placeholder')"
                [value]="query()"
                (input)="onQueryInput($event)"
                (focus)="onInputFocus()"
                class="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              @if (isSearching()) {
                <mat-icon
                  class="h-[16px] w-[16px] shrink-0 animate-spin text-[16px] text-[#d95d39]"
                >
                  refresh
                </mat-icon>
              } @else if (query().length > 0) {
                <button
                  type="button"
                  (click)="clearSearch()"
                  [attr.aria-label]="i18n.t('mapSearch.clearAria')"
                  class="-mr-1.5 flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/8 hover:text-slate-900"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
                </button>
              }
            </div>

            @if (showDropdown()) {
              <div
                [id]="dropdownId"
                role="listbox"
                class="hud-glass-elevated hud-scrollbar hud-enter absolute top-full right-0 left-0 z-50 mt-2 max-h-72 overflow-y-auto rounded-2xl p-1.5"
              >
                @if (results().length > 0) {
                  @for (
                    result of results();
                    track result.displayName + ':' + result.lat + ':' + result.lng
                  ) {
                    <button
                      type="button"
                      role="option"
                      aria-selected="false"
                      (click)="selectResult(result)"
                      class="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#f3f0ea]/70 focus:bg-[#f3f0ea]/70 focus:outline-none dark:focus:bg-slate-700/85"
                    >
                      <span
                        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900/6 text-slate-600"
                      >
                        <mat-icon class="h-[18px] w-[18px] text-[18px]">
                          {{ result.kind === 'city' ? 'location_city' : 'place' }}
                        </mat-icon>
                      </span>
                      <span class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-sm font-semibold text-slate-900">
                          {{ result.name }}
                        </span>
                        @if (formatSubtitle(result); as subtitle) {
                          <span class="truncate text-xs text-slate-500">
                            {{ subtitle }}
                          </span>
                        }
                      </span>
                    </button>
                  }
                } @else {
                  <p class="px-3 py-3 text-center text-xs text-slate-500">
                    {{ i18n.t('mapSearch.noResults') }}
                  </p>
                }
              </div>
            }
          </div>
        }

      @if (pinTargetingLabel(); as label) {
        <div
          role="status"
          [class]="
            compact()
              ? 'hud-enter flex w-[min(22rem,calc(100vw-2rem))] items-center justify-between gap-2 rounded-2xl bg-[#d95d39] px-3.5 py-1.5 text-white shadow-lg'
              : 'hud-enter flex w-full max-w-md items-center justify-between gap-2 rounded-2xl bg-[#d95d39] px-3.5 py-1.5 text-white shadow-lg'
          "
        >
          <span class="flex min-w-0 items-center gap-2 text-xs font-medium">
            <mat-icon class="h-[16px] w-[16px] shrink-0 text-[16px]">
              my_location
            </mat-icon>
            <span class="truncate">{{ label }}</span>
          </span>
          <button
            type="button"
            (click)="cancelTargeting.emit()"
            class="min-h-10 shrink-0 cursor-pointer rounded-full bg-white/18 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/28 focus:outline-none focus:ring-2 focus:ring-white/70"
          >
            {{ i18n.t('common.cancel') }}
          </button>
        </div>
      }
    </div>
  `,
})
export class TripMapSearchBarComponent {
  readonly biasCoord = input<{lat: number; lng: number} | null>(null);
  readonly compact = input<boolean>(false);
  readonly pinTargetingLabel = input<string | null>(null);

  readonly placeSelected = output<GeocodingResult>();
  readonly cancelTargeting = output<void>();

  readonly i18n = inject(I18nService);
  private readonly geocodingService = inject(GeocodingService);
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly searchInput =
    viewChild<ElementRef<HTMLInputElement>>('searchInput');

  protected readonly dropdownId = `trip-map-search-listbox-${nextDropdownId++}`;
  protected readonly query = signal('');
  protected readonly results = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);
  protected readonly hasSearched = signal(false);
  protected readonly isDropdownOpen = signal(false);
  protected readonly isExpanded = signal(false);

  protected readonly showDropdown = computed(
    () =>
      this.isDropdownOpen() &&
      (this.results().length > 0 ||
        (this.hasSearched() &&
          !this.isSearching() &&
          this.query().trim().length >= 2)),
  );

  private readonly search$ = new Subject<string>();
  private readonly cancelSearch$ = new Subject<void>();
  private hasPendingDebounce = false;

  constructor() {
    merge(
      this.search$.pipe(map(raw => raw.trim())),
      this.cancelSearch$.pipe(map(() => null)),
    )
      .pipe(
        switchMap(q =>
          q === null ? of(null) : timer(300).pipe(map(() => q)),
        ),
        tap(() => {
          this.hasPendingDebounce = false;
        }),
        distinctUntilChanged(),
        tap(q => {
          const valid = q !== null && q.length >= 2;
          this.isSearching.set(valid);
          if (q !== null && !valid) {
            this.hasSearched.set(false);
            this.isDropdownOpen.set(false);
          }
        }),
        switchMap(q =>
          q !== null && q.length >= 2
            ? this.geocodingService
                .searchAll(q, this.biasCoord() ?? undefined)
                .pipe(catchError(() => of([])))
            : NEVER,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        const valid = this.query().trim().length >= 2;
        this.results.set(valid ? results : []);
        this.isSearching.set(false);
        this.hasSearched.set(valid);
        this.isDropdownOpen.set(valid);
      });
  }

  protected expandSearch(): void {
    this.isExpanded.set(true);
    if (this.isBrowser) {
      afterNextRender(
        () => {
          this.searchInput()?.nativeElement.focus();
        },
        {injector: this.injector},
      );
    }
  }

  protected collapseSearch(): void {
    this.isExpanded.set(false);
    this.cancelPendingSearch();
  }

  protected onQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    if (value.trim().length < 2) {
      this.results.set([]);
      this.hasSearched.set(false);
      this.cancelPendingSearch();
      return;
    }
    this.hasPendingDebounce = true;
    this.search$.next(value);
  }

  protected onInputFocus(): void {
    if (
      this.query().trim().length >= 2 &&
      (this.results().length > 0 || this.hasSearched())
    ) {
      this.isDropdownOpen.set(true);
    }
  }

  protected clearSearch(): void {
    this.query.set('');
    this.results.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
    if (this.isBrowser) {
      this.searchInput()?.nativeElement.focus();
    }
  }

  protected selectResult(result: GeocodingResult): void {
    this.placeSelected.emit(result);
    this.query.set('');
    this.results.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
    if (this.compact()) {
      this.isExpanded.set(false);
    }
  }

  protected formatSubtitle(result: GeocodingResult): string {
    const parts = [result.admin1, result.country].filter(
      (part): part is string => Boolean(part && part.trim()),
    );
    if (parts.length > 0) {
      return parts.join(', ');
    }
    const prefix = `${result.name}, `;
    if (result.displayName.startsWith(prefix)) {
      return result.displayName.slice(prefix.length);
    }
    return result.displayName !== result.name ? result.displayName : '';
  }

  dismissOverlay(): boolean {
    if (this.compact() && this.isExpanded()) {
      this.collapseSearch();
      return true;
    }
    if (this.showDropdown() || this.isSearching() || this.hasPendingDebounce) {
      this.cancelPendingSearch();
      return true;
    }
    return false;
  }

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (this.dismissOverlay()) {
      event.preventDefault();
      return;
    }
    this.cancelPendingSearch();
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (
      target instanceof Node &&
      !this.elementRef.nativeElement.contains(target)
    ) {
      this.cancelPendingSearch();
      if (this.compact() && this.isExpanded()) {
        this.isExpanded.set(false);
      }
    }
  }

  private cancelPendingSearch(): void {
    this.hasPendingDebounce = false;
    this.isSearching.set(false);
    this.isDropdownOpen.set(false);
    this.cancelSearch$.next();
  }
}
