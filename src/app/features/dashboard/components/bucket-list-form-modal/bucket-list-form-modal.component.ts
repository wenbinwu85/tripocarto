import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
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
import {TranslationKey} from '../../../../core/i18n/en';
import {
  ActivityCategory,
  BucketListItem,
  BucketPriority,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {
  nonEmptyTrimmedValidator,
  optionalHttpUrlValidator,
} from '../../../../core/utils/form-validators';
import {sanitizeHttpUrl} from '../../../../core/utils/sanitize.utils';
import {ModalShellComponent} from '../../../../shared/components/modal-shell/modal-shell.component';

interface CategoryOption {
  id: ActivityCategory;
  icon: string;
  labelKey: TranslationKey;
  activeClass: string;
}

interface PriorityOption {
  id: BucketPriority;
  labelKey: TranslationKey;
  activeClass: string;
}

const MAX_NAME_LENGTH = 100;

const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    id: 'sight',
    icon: 'photo_camera',
    labelKey: 'activityCat.sight',
    activeClass:
      'border-[#d95d39]/40 bg-[#d95d39]/12 text-[#b84323] dark:border-[#f28564]/50 dark:bg-[#e06a46]/20 dark:text-[#f28564]',
  },
  {
    id: 'food',
    icon: 'restaurant',
    labelKey: 'activityCat.food',
    activeClass:
      'border-amber-600/40 bg-amber-500/12 text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/18 dark:text-amber-300',
  },
  {
    id: 'lodging',
    icon: 'hotel',
    labelKey: 'activityCat.lodging',
    activeClass:
      'border-indigo-600/40 bg-indigo-500/12 text-indigo-800 dark:border-indigo-400/50 dark:bg-indigo-400/18 dark:text-indigo-300',
  },
  {
    id: 'transit',
    icon: 'directions_transit',
    labelKey: 'activityCat.transit',
    activeClass:
      'border-sky-600/40 bg-sky-500/12 text-sky-800 dark:border-sky-400/50 dark:bg-sky-400/18 dark:text-sky-300',
  },
  {
    id: 'activity',
    icon: 'local_activity',
    labelKey: 'activityCat.activity',
    activeClass:
      'border-teal-600/40 bg-teal-500/12 text-teal-800 dark:border-teal-400/50 dark:bg-teal-400/18 dark:text-teal-300',
  },
  {
    id: 'note',
    icon: 'sticky_note_2',
    labelKey: 'activityCat.note',
    activeClass:
      'border-slate-500/40 bg-slate-500/12 text-slate-800 dark:border-slate-400/45 dark:bg-slate-400/18 dark:text-slate-200',
  },
];

const PRIORITY_OPTIONS: readonly PriorityOption[] = [
  {
    id: 'high',
    labelKey: 'bucket.priorityHigh',
    activeClass: 'bg-[#d95d39] text-white shadow-sm',
  },
  {
    id: 'normal',
    labelKey: 'bucket.priorityNormal',
    activeClass: 'bg-white text-slate-900 shadow-sm dark:bg-slate-700',
  },
  {
    id: 'someday',
    labelKey: 'bucket.prioritySomeday',
    activeClass: 'bg-slate-700 text-white shadow-sm dark:bg-slate-600',
  },
];

const VALID_CATEGORY_IDS = new Set<ActivityCategory>(
  CATEGORY_OPTIONS.map(option => option.id),
);

function capPlaceName(result: GeocodingResult): string {
  const display = result.displayName.trim();
  if (display.length <= MAX_NAME_LENGTH) {
    return display;
  }
  const shortName = result.name.trim();
  const country = result.country?.trim();
  if (shortName) {
    if (country && !shortName.includes(country)) {
      const combined = `${shortName}, ${country}`;
      if (combined.length <= MAX_NAME_LENGTH) {
        return combined;
      }
    }
    if (shortName.length <= MAX_NAME_LENGTH) {
      return shortName;
    }
    return shortName.slice(0, MAX_NAME_LENGTH).trimEnd();
  }
  return display.slice(0, MAX_NAME_LENGTH).trimEnd();
}

let nextDropdownId = 0;

@Component({
  selector: 'app-bucket-list-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, ModalShellComponent],
  host: {
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <app-modal-shell
      [title]="item() ? i18n.t('bucketItemModal.editTitle') : i18n.t('bucketItemModal.addTitle')"
      titleId="bucket-item-modal-title"
      maxWidthClass="sm:max-w-lg"
      (closeModal)="closeModal.emit()"
    >
      <form
        id="bucket-item-form"
        [formGroup]="locationForm"
        (ngSubmit)="onSubmit()"
        class="flex flex-col gap-4"
      >
        <div
          #searchContainer
          class="relative flex flex-col gap-1.5"
          (focusout)="onSearchFocusOut($event)"
        >
          <label for="bucketPlaceSearch" class="text-sm font-medium text-slate-700">
            {{ i18n.t('locationModal.searchLabel') }}
          </label>
          <div class="relative">
            <mat-icon
              aria-hidden="true"
              class="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-[18px] text-slate-400"
            >
              search
            </mat-icon>
            <input
              id="bucketPlaceSearch"
              type="text"
              inputmode="search"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              role="combobox"
              aria-autocomplete="list"
              [attr.aria-expanded]="showDropdown()"
              [attr.aria-controls]="dropdownId"
              [value]="searchQuery()"
              (input)="onSearchInput($event)"
              (focus)="onSearchFocus()"
              (keydown.escape)="onSearchEscape($event)"
              [placeholder]="i18n.t('bucketItemModal.searchPlaceholder')"
              class="min-h-10 w-full rounded-xl border border-slate-900/15 bg-white py-2 pr-11 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            />
            @if (isSearching()) {
              <mat-icon
                aria-hidden="true"
                class="absolute top-1/2 right-3 h-[16px] w-[16px] -translate-y-1/2 animate-spin text-[16px] text-[#d95d39]"
              >
                refresh
              </mat-icon>
            } @else if (searchQuery().length > 0) {
              <button
                type="button"
                (click)="clearSearch()"
                (keydown.escape)="onSearchEscape($event)"
                [attr.aria-label]="i18n.t('mapSearch.clearAria')"
                class="absolute top-1/2 right-0 flex min-h-10 min-w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-800"
              >
                <mat-icon aria-hidden="true" class="h-[16px] w-[16px] text-[16px]">
                  close
                </mat-icon>
              </button>
            }
          </div>

          @if (showDropdown()) {
            <div
              [id]="dropdownId"
              role="listbox"
              class="hud-glass-elevated hud-scrollbar absolute top-full right-0 left-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-900/12 bg-white p-1 shadow-lg"
            >
              @if (searchResults().length > 0) {
                @for (result of searchResults(); track result.displayName + ':' + result.lat + ':' + result.lng) {
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    (mousedown)="$event.preventDefault()"
                    (click)="selectPlace(result)"
                    (keydown.escape)="onSearchEscape($event)"
                    class="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[#f3f0ea]"
                  >
                    <span
                      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900/6 text-slate-600"
                    >
                      <mat-icon aria-hidden="true" class="h-[16px] w-[16px] text-[16px]">
                        {{ result.kind === 'city' ? 'location_city' : 'place' }}
                      </mat-icon>
                    </span>
                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="truncate text-sm font-medium text-slate-900">
                        {{ result.name }}
                      </span>
                      @if (formatSubtitle(result); as subtitle) {
                        <span class="truncate text-xs text-slate-500">
                          {{ subtitle }}
                        </span>
                      }
                    </span>
                    <span class="shrink-0 font-mono text-[10.5px] text-slate-400">
                      {{ result.lat.toFixed(2) }}, {{ result.lng.toFixed(2) }}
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

        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <label for="bucketLocName" class="text-sm font-medium text-slate-700">
              {{ i18n.t('locationModal.nameLabel') }}
            </label>
            <span
              id="bucketLocName-count"
              class="inline-flex items-center gap-1 font-mono text-[10px]"
              [class]="showNameMaxLengthError() ? 'font-semibold text-red-600' : 'text-slate-400'"
            >
              @if (showNameMaxLengthError()) {
                <mat-icon aria-hidden="true" class="h-[12px] w-[12px] text-[12px]">
                  error_outline
                </mat-icon>
              }
              {{ nameLength() }}/{{ maxNameLength }}
            </span>
          </div>
          <input
            id="bucketLocName"
            type="text"
            maxlength="100"
            required
            formControlName="name"
            [placeholder]="i18n.t('bucketItemModal.namePlaceholder')"
            [attr.aria-invalid]="showNameMaxLengthError() ? 'true' : 'false'"
            aria-describedby="bucketLocName-count"
            class="min-h-10 w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:outline-none focus:ring-2"
            [class]="
              showNameMaxLengthError()
                ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                : 'border-slate-900/15 focus:border-[#d95d39] focus:ring-[#d95d39]/20'
            "
          />
        </div>

        <fieldset class="flex flex-col gap-1.5">
          <legend class="text-sm font-medium text-slate-700">
            {{ i18n.t('bucketItemModal.categoryLabel') }}
          </legend>
          <div class="flex flex-wrap gap-1.5 pt-0.5">
            @for (cat of categoryOptions; track cat.id) {
              <button
                type="button"
                (click)="toggleCategory(cat.id)"
                [attr.aria-pressed]="categoryValue() === cat.id"
                class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30"
                [class]="
                  categoryValue() === cat.id
                    ? cat.activeClass
                    : 'border-slate-900/12 bg-white text-slate-600 hover:border-slate-900/25 hover:text-slate-900'
                "
              >
                <mat-icon aria-hidden="true" class="h-[14px] w-[14px] text-[14px]">
                  {{ cat.icon }}
                </mat-icon>
                <span>{{ i18n.t(cat.labelKey) }}</span>
              </button>
            }
          </div>
        </fieldset>

        <fieldset class="flex flex-col gap-1.5">
          <legend class="text-sm font-medium text-slate-700">
            {{ i18n.t('bucketItemModal.priorityLabel') }}
          </legend>
          <div class="grid grid-cols-3 gap-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/80 p-1">
            @for (opt of priorityOptions; track opt.id) {
              <button
                type="button"
                (click)="setPriority(opt.id)"
                [attr.aria-pressed]="priorityValue() === opt.id"
                class="min-h-10 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30"
                [class]="
                  priorityValue() === opt.id
                    ? opt.activeClass
                    : 'text-slate-600 hover:text-slate-900'
                "
              >
                {{ i18n.t(opt.labelKey) }}
              </button>
            }
          </div>
        </fieldset>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <label for="bucketBestSeason" class="text-sm font-medium text-slate-700">
              {{ i18n.t('bucketItemModal.bestSeasonLabel') }}
            </label>
            <input
              id="bucketBestSeason"
              type="text"
              maxlength="60"
              formControlName="bestSeason"
              [placeholder]="i18n.t('bucketItemModal.bestSeasonPlaceholder')"
              class="min-h-10 w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="bucketUrl" class="text-sm font-medium text-slate-700">
              {{ i18n.t('bucketItemModal.urlLabel') }}
            </label>
            <input
              id="bucketUrl"
              type="url"
              inputmode="url"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              formControlName="url"
              [placeholder]="i18n.t('bucketItemModal.urlPlaceholder')"
              [attr.aria-invalid]="showUrlError() ? 'true' : 'false'"
              [attr.aria-describedby]="showUrlError() ? 'bucketUrl-error' : null"
              class="min-h-10 w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:outline-none focus:ring-2"
              [class]="
                showUrlError()
                  ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-900/15 focus:border-[#d95d39] focus:ring-[#d95d39]/20'
              "
            />
            @if (showUrlError()) {
              <p
                id="bucketUrl-error"
                class="flex items-center gap-1 text-xs text-red-600"
              >
                <mat-icon aria-hidden="true" class="h-[14px] w-[14px] shrink-0 text-[14px]">
                  error_outline
                </mat-icon>
                <span>{{ i18n.t('bucketItemModal.urlInvalid') }}</span>
              </p>
            }
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <label for="bucketNotes" class="text-sm font-medium text-slate-700">
              {{ i18n.t('bucketItemModal.notesLabel') }}
            </label>
            <span class="font-mono text-[10px] text-slate-400">
              {{ notesLength() }}/500
            </span>
          </div>
          <textarea
            id="bucketNotes"
            rows="2"
            maxlength="500"
            formControlName="notes"
            [placeholder]="i18n.t('bucketItemModal.notesPlaceholder')"
            class="min-h-10 w-full resize-y rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          ></textarea>
        </div>

        <!-- Read-only coordinate pill + collapsed advanced coordinates -->
        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <div
              data-coords-pill
              class="inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-900/10 bg-[#f3f0ea]/70 px-2.5 py-1 font-mono text-[11px] text-slate-600"
            >
              <mat-icon aria-hidden="true" class="h-[14px] w-[14px] text-[14px] text-slate-400">
                pin_drop
              </mat-icon>
              <span>{{ coordsSummary() || i18n.t('locationModal.coordsEmpty') }}</span>
            </div>
            @if (selectedCountryName(); as country) {
              <span class="inline-flex items-center rounded-full border border-slate-900/10 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
                {{ country }}
              </span>
            }
          </div>

          <details class="rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-3.5 py-2.5">
            <summary class="flex min-h-10 cursor-pointer select-none items-center text-xs font-semibold text-slate-700 hover:text-slate-950">
              {{ i18n.t('locationModal.coordsAdvanced') }}
            </summary>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <div class="flex flex-col gap-1.5">
                <label for="bucketLat" class="text-xs font-medium text-slate-700">
                  {{ i18n.t('locationModal.latLabel') }}
                </label>
                <input
                  id="bucketLat"
                  type="number"
                  step="any"
                  formControlName="lat"
                  placeholder="-13.1631"
                  class="min-h-10 w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="bucketLng" class="text-xs font-medium text-slate-700">
                  {{ i18n.t('locationModal.lngLabel') }}
                </label>
                <input
                  id="bucketLng"
                  type="number"
                  step="any"
                  formControlName="lng"
                  placeholder="-72.5450"
                  class="min-h-10 w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                />
              </div>
            </div>
          </details>
        </div>

        <p class="flex items-center gap-1.5 text-xs italic text-slate-500">
          <mat-icon aria-hidden="true" class="h-[14px] w-[14px] shrink-0 text-[14px]">
            info
          </mat-icon>
          <span>{{ i18n.t('bucketItemModal.tip') }}</span>
        </p>
      </form>

      <ng-container modalFooter>
        <button
          type="button"
          (click)="closeModal.emit()"
          class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
        >
          {{ i18n.t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="bucket-item-form"
          [disabled]="locationForm.invalid"
          class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
        >
          {{ item() ? i18n.t('common.saveChanges') : i18n.t('locationModal.addButton') }}
        </button>
      </ng-container>
    </app-modal-shell>
  `,
})
export class BucketListFormModalComponent implements OnInit {
  readonly listId = input.required<string>();
  readonly item = input<BucketListItem | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);

  private readonly searchContainer =
    viewChild<ElementRef<HTMLElement>>('searchContainer');

  private readonly search$ = new Subject<string>();
  private readonly cancelSearch$ = new Subject<void>();
  private hasPendingDebounce = false;
  private lastPickedName = '';

  protected readonly maxNameLength = MAX_NAME_LENGTH;
  protected readonly dropdownId = `bucket-item-search-listbox-${nextDropdownId++}`;
  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly priorityOptions = PRIORITY_OPTIONS;

  protected readonly searchQuery = signal('');
  protected readonly searchResults = signal<GeocodingResult[]>([]);
  protected readonly isSearching = signal(false);
  protected readonly hasSearched = signal(false);
  protected readonly isDropdownOpen = signal(false);

  protected readonly selectedCountryCode = signal<string | undefined>(undefined);
  protected readonly selectedCountryName = signal<string | undefined>(undefined);
  private readonly latValue = signal<number | null>(null);
  private readonly lngValue = signal<number | null>(null);
  protected readonly categoryValue = signal<ActivityCategory | null>(null);
  protected readonly priorityValue = signal<BucketPriority>('normal');
  protected readonly nameLength = signal(0);
  protected readonly notesLength = signal(0);

  protected readonly showDropdown = computed(
    () =>
      this.isDropdownOpen() &&
      (this.searchResults().length > 0 ||
        (this.hasSearched() &&
          !this.isSearching() &&
          this.searchQuery().trim().length >= 2)),
  );

  protected readonly coordsSummary = computed<string | null>(() => {
    const lat = this.latValue();
    const lng = this.lngValue();
    if (
      lat === null ||
      lng === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      return null;
    }
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  });

  readonly locationForm = this.fb.group({
    name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(MAX_NAME_LENGTH)]],
    lat: [
      null as number | null,
      [Validators.required, Validators.min(-90), Validators.max(90)],
    ],
    lng: [
      null as number | null,
      [Validators.required, Validators.min(-180), Validators.max(180)],
    ],
    category: [null as ActivityCategory | null],
    priority: ['normal' as BucketPriority],
    bestSeason: ['', [Validators.maxLength(60)]],
    url: ['', [optionalHttpUrlValidator]],
    notes: ['', [Validators.maxLength(500)]],
  });

  constructor() {
    this.locationForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(val => {
      const nextLat =
        val.lat === null || val.lat === undefined || (val.lat as unknown) === ''
          ? null
          : Number(val.lat);
      const nextLng =
        val.lng === null || val.lng === undefined || (val.lng as unknown) === ''
          ? null
          : Number(val.lng);
      this.latValue.set(
        nextLat !== null && Number.isFinite(nextLat) ? nextLat : null,
      );
      this.lngValue.set(
        nextLng !== null && Number.isFinite(nextLng) ? nextLng : null,
      );
      this.categoryValue.set(val.category ?? null);
      this.priorityValue.set(val.priority ?? 'normal');
      this.nameLength.set((val.name ?? '').length);
      this.notesLength.set((val.notes ?? '').length);

      const currentName = (val.name ?? '').trim();
      if (this.lastPickedName && currentName !== this.lastPickedName) {
        this.selectedCountryCode.set(undefined);
        this.selectedCountryName.set(undefined);
        this.lastPickedName = '';
      }
    });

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
                .searchAll(q)
                .pipe(catchError(() => of([])))
            : NEVER,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        const valid = this.searchQuery().trim().length >= 2;
        this.searchResults.set(valid ? results : []);
        this.isSearching.set(false);
        this.hasSearched.set(valid);
        this.isDropdownOpen.set(valid);
      });
  }

  ngOnInit(): void {
    const existing = this.item();
    if (existing) {
      this.selectedCountryCode.set(existing.countryCode);
      this.selectedCountryName.set(existing.countryName);
      this.lastPickedName = existing.name.trim();
      this.locationForm.patchValue({
        name: existing.name,
        lat: existing.lat,
        lng: existing.lng,
        category: existing.category ?? null,
        priority: existing.priority ?? 'normal',
        bestSeason: existing.bestSeason ?? '',
        url: existing.url ?? '',
        notes: existing.notes ?? '',
      });
    }
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
    if (value.trim().length < 2) {
      this.searchResults.set([]);
      this.hasSearched.set(false);
      this.cancelPendingSearch();
      return;
    }
    this.hasPendingDebounce = true;
    this.search$.next(value);
  }

  protected onSearchFocus(): void {
    if (
      this.searchQuery().trim().length >= 2 &&
      (this.searchResults().length > 0 || this.hasSearched())
    ) {
      this.isDropdownOpen.set(true);
    }
  }

  protected onSearchEscape(event: Event): void {
    if (this.showDropdown() || this.isSearching() || this.hasPendingDebounce) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelPendingSearch();
    }
  }

  protected onSearchFocusOut(event: FocusEvent): void {
    const container = this.searchContainer()?.nativeElement;
    const related = event.relatedTarget;
    if (
      container &&
      related instanceof Node &&
      !container.contains(related)
    ) {
      this.cancelPendingSearch();
    }
  }

  protected onDocumentClick(event: Event): void {
    if (!this.showDropdown() && !this.isSearching() && !this.hasPendingDebounce) {
      return;
    }
    const container = this.searchContainer()?.nativeElement;
    const target = event.target;
    if (container && target instanceof Node && !container.contains(target)) {
      this.cancelPendingSearch();
    }
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
    this.searchResults.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
  }

  protected selectPlace(result: GeocodingResult): void {
    const safeName = capPlaceName(result);
    this.lastPickedName = safeName;
    this.selectedCountryCode.set(result.countryCode);
    this.selectedCountryName.set(result.country);

    const nextCategory =
      result.suggestedCategory &&
      VALID_CATEGORY_IDS.has(result.suggestedCategory)
        ? result.suggestedCategory
        : this.locationForm.controls.category.value;

    this.locationForm.patchValue({
      name: safeName,
      lat: result.lat,
      lng: result.lng,
      category: nextCategory,
    });
    this.searchQuery.set(safeName);
    this.searchResults.set([]);
    this.hasSearched.set(false);
    this.cancelPendingSearch();
  }

  protected toggleCategory(category: ActivityCategory): void {
    const current = this.locationForm.controls.category.value;
    this.locationForm.controls.category.setValue(
      current === category ? null : category,
    );
  }

  protected setPriority(priority: BucketPriority): void {
    this.locationForm.controls.priority.setValue(priority);
  }

  protected showNameMaxLengthError(): boolean {
    return this.locationForm.controls.name.hasError('maxlength');
  }

  protected showUrlError(): boolean {
    const control = this.locationForm.controls.url;
    return control.hasError('invalidUrl') && (control.touched || control.dirty);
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

  onSubmit(): void {
    if (this.locationForm.invalid) return;

    const formValue = this.locationForm.value;
    const name = (formValue.name ?? '').trim();
    const lat = Number(formValue.lat);
    const lng = Number(formValue.lng);
    const category = formValue.category ?? undefined;
    const priority = formValue.priority ?? 'normal';
    const bestSeason = (formValue.bestSeason ?? '').trim() || undefined;
    const url = sanitizeHttpUrl(formValue.url ?? undefined);
    const notes = (formValue.notes ?? '').trim() || undefined;
    const countryCode = this.selectedCountryCode();
    const countryName = this.selectedCountryName();
    const existing = this.item();

    if (existing) {
      this.tripService.updateBucketListItem(this.listId(), {
        ...existing,
        name,
        lat,
        lng,
        category,
        priority,
        bestSeason,
        url,
        notes,
        countryCode,
        countryName,
      });
    } else {
      this.tripService.addBucketListItem(this.listId(), {
        name,
        lat,
        lng,
        category,
        priority,
        bestSeason,
        url,
        notes,
        countryCode,
        countryName,
      });
    }
    this.closeModal.emit();
  }

  private cancelPendingSearch(): void {
    this.hasPendingDebounce = false;
    this.isSearching.set(false);
    this.isDropdownOpen.set(false);
    this.cancelSearch$.next();
  }
}
