import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {TranslationKey} from '../../../../core/i18n/en';
import {
  ActivityCategory,
  BucketList,
  BucketPriority,
} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {sanitizeHexColor} from '../../../../core/utils/sanitize.utils';

export interface BucketDraftPinState {
  lat: number;
  lng: number;
  name: string;
  countryCode?: string;
  countryName?: string;
  suggestedCategory?: ActivityCategory;
  isResolving?: boolean;
}

export interface BucketDraftPinPayload {
  listId: string | null;
  name: string;
  lat: number;
  lng: number;
  countryCode?: string;
  countryName?: string;
  category?: ActivityCategory;
  priority: BucketPriority;
  notes?: string;
}

interface CategoryOption {
  readonly id: ActivityCategory;
  readonly icon: string;
  readonly labelKey: TranslationKey;
  readonly activeClass: string;
}

interface PriorityOption {
  readonly id: BucketPriority;
  readonly labelKey: TranslationKey;
  readonly activeClass: string;
}

const DEFAULT_LIST_COLOR = '#d97706';
const MAX_NAME_LENGTH = 100;
const MAX_NOTES_LENGTH = 500;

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

@Component({
  selector: 'app-dashboard-bucket-draft-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    class: 'block w-full',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <div
      class="hud-glass-elevated hud-sheet-enter md:hud-enter w-full rounded-2xl p-3.5 text-slate-900 sm:p-4"
    >
      <div
        aria-hidden="true"
        class="mx-auto mb-2.5 h-1 w-9 rounded-full bg-slate-900/15 md:hidden"
      ></div>

      <!-- Header: editable name, read-only coordinate pill, country badge, dismiss -->
      <div class="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          class="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300"
        >
          @if (draftPin().isResolving) {
            <mat-icon class="h-[15px] w-[15px] animate-spin text-[15px]">
              refresh
            </mat-icon>
          } @else {
            <mat-icon class="h-[15px] w-[15px] text-[15px]">star</mat-icon>
          }
        </span>

        <div class="min-w-0 flex-1">
          <input
            type="text"
            autocomplete="off"
            [attr.maxlength]="maxNameLength"
            [attr.aria-label]="i18n.t('draftPin.nameAria')"
            [placeholder]="
              draftPin().isResolving
                ? i18n.t('draftPin.resolvingPlace')
                : i18n.t('draftPin.pinnedSpot')
            "
            [value]="editableName()"
            (input)="onNameInput($event)"
            class="min-h-10 w-full rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-3 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          />
          <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span
              class="inline-flex items-center gap-1 rounded-full border border-slate-900/10 bg-[#f3f0ea]/70 px-2 py-0.5 font-mono tabular-nums text-slate-600"
            >
              {{ formatCoords(draftPin().lat, draftPin().lng) }}
            </span>
            @if (draftPin().countryName; as country) {
              <span
                class="inline-flex max-w-full items-center truncate rounded-full border border-slate-900/10 bg-white/80 px-2 py-0.5 font-medium text-slate-600"
              >
                {{ country }}
              </span>
            }
            @if (draftPin().isResolving) {
              <span class="font-medium text-[#b84323]">
                {{ i18n.t('draftPin.resolvingPlace') }}
              </span>
            }
          </div>
        </div>

        <button
          type="button"
          (click)="dismiss.emit()"
          [attr.aria-label]="i18n.t('draftPin.dismissAria')"
          [attr.title]="i18n.t('draftPin.dismissAria')"
          class="flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/8 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/35"
        >
          <mat-icon aria-hidden="true" class="h-[18px] w-[18px] text-[18px]">
            close
          </mat-icon>
        </button>
      </div>

      <!-- Compact 6-category pill strip -->
      <div
        role="group"
        [attr.aria-label]="i18n.t('draftPin.categoryAria')"
        class="mt-3 flex flex-wrap gap-1.5"
      >
        @for (cat of categories; track cat.id) {
          <button
            type="button"
            (click)="selectCategory(cat.id)"
            [attr.aria-pressed]="selectedCategory() === cat.id"
            [class]="
              selectedCategory() === cat.id
                ? 'inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30 ' +
                  cat.activeClass
                : 'inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-slate-900/10 bg-white/70 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-[#f3f0ea]/70 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30'
            "
          >
            <mat-icon aria-hidden="true" class="h-[15px] w-[15px] text-[15px]">
              {{ cat.icon }}
            </mat-icon>
            <span>{{ i18n.t(cat.labelKey) }}</span>
          </button>
        }
      </div>

      <!-- Priority selector + optional 1-line notes -->
      <div class="mt-2.5 flex flex-wrap items-center gap-2">
        <div
          role="group"
          [attr.aria-label]="i18n.t('bucketItemModal.priorityLabel')"
          class="grid shrink-0 grid-cols-3 gap-0.5 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/80 p-0.5"
        >
          @for (opt of priorities; track opt.id) {
            <button
              type="button"
              (click)="selectPriority(opt.id)"
              [attr.aria-pressed]="selectedPriority() === opt.id"
              [class]="
                selectedPriority() === opt.id
                  ? 'min-h-10 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30 ' +
                    opt.activeClass
                  : 'min-h-10 cursor-pointer rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-all hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/30'
              "
            >
              {{ i18n.t(opt.labelKey) }}
            </button>
          }
        </div>

        <div class="relative min-w-[10rem] flex-1">
          <mat-icon
            aria-hidden="true"
            class="pointer-events-none absolute top-1/2 left-2.5 h-[15px] w-[15px] -translate-y-1/2 text-[15px] text-slate-400"
          >
            sticky_note_2
          </mat-icon>
          <input
            type="text"
            autocomplete="off"
            [attr.maxlength]="maxNotesLength"
            [attr.aria-label]="i18n.t('bucketItemModal.notesLabel')"
            [placeholder]="i18n.t('bucketItemModal.notesPlaceholder')"
            [value]="notes()"
            (input)="onNotesInput($event)"
            class="min-h-10 w-full rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          />
        </div>
      </div>

      <!-- Target list selector + actions -->
      <div class="mt-3 flex flex-col gap-2 border-t border-slate-900/8 pt-3">
        <div class="flex items-center gap-2">
          <span
            aria-hidden="true"
            class="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white"
            [style.background-color]="effectiveListColor()"
          ></span>
          <select
            [attr.aria-label]="i18n.t('bucketItemModal.addTitle')"
            [value]="effectiveListId() ?? ''"
            (change)="onListSelectChange($event)"
            class="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-900/10 bg-[#f3f0ea]/50 px-2.5 text-xs font-medium text-slate-800 focus:border-[#d95d39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          >
            @if (bucketLists().length === 0) {
              <option value="" [selected]="true">
                {{ i18n.t('bucket.defaultListName') }}
              </option>
            } @else {
              @for (list of bucketLists(); track list.id) {
                <option
                  [value]="list.id"
                  [selected]="effectiveListId() === list.id"
                >
                  {{ list.name }}
                </option>
              }
            }
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="onSaveToList()"
            class="inline-flex min-h-10 min-w-[9rem] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#d95d39] px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#c24c2a] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/45"
          >
            <mat-icon aria-hidden="true" class="h-[16px] w-[16px] shrink-0 text-[16px]">
              bookmark_add
            </mat-icon>
            <span class="truncate">{{ i18n.t('bucketItemModal.addTitle') }}</span>
          </button>

          <button
            type="button"
            (click)="onCreateTrip()"
            class="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/35"
          >
            <mat-icon aria-hidden="true" class="h-[16px] w-[16px] shrink-0 text-[16px]">
              flight_takeoff
            </mat-icon>
            <span>+ {{ i18n.t('dashboard.newTrip') }}</span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class DashboardBucketDraftCardComponent {
  readonly draftPin = input.required<BucketDraftPinState>();
  readonly bucketLists = input.required<BucketList[]>();
  readonly defaultListId = input<string | null>(null);
  readonly escapeDisabled = input<boolean>(false);

  readonly saveToList = output<BucketDraftPinPayload>();
  readonly createTrip = output<BucketDraftPinPayload>();
  readonly dismiss = output<void>();

  readonly i18n = inject(I18nService);

  protected readonly categories = CATEGORY_OPTIONS;
  protected readonly priorities = PRIORITY_OPTIONS;
  protected readonly maxNameLength = MAX_NAME_LENGTH;
  protected readonly maxNotesLength = MAX_NOTES_LENGTH;

  protected readonly editableName = signal('');
  protected readonly selectedCategory = signal<ActivityCategory>('sight');
  protected readonly selectedPriority = signal<BucketPriority>('normal');
  protected readonly notes = signal('');
  private readonly selectedListId = signal<string | null>(null);

  private lastCoordsKey: string | null = null;
  private userEditedName = false;
  private userSelectedCategory = false;

  protected readonly effectiveList = computed<BucketList | null>(() => {
    const lists = this.bucketLists();
    if (lists.length === 0) return null;

    const chosenId = this.selectedListId();
    if (chosenId) {
      const match = lists.find(list => list.id === chosenId);
      if (match) return match;
    }

    const defaultId = this.defaultListId();
    if (defaultId) {
      const match = lists.find(list => list.id === defaultId);
      if (match) return match;
    }

    return lists[0];
  });

  protected readonly effectiveListId = computed<string | null>(
    () => this.effectiveList()?.id ?? null,
  );

  protected readonly effectiveListColor = computed<string>(() =>
    sanitizeHexColor(this.effectiveList()?.color, DEFAULT_LIST_COLOR),
  );

  protected readonly effectiveName = computed<string>(() => {
    const trimmed = this.editableName().trim();
    return trimmed || this.i18n.t('draftPin.pinnedSpot');
  });

  constructor() {
    effect(() => {
      const pin = this.draftPin();
      // Track locale so untouched fallback text updates when switching EN <-> zh-CN.
      this.i18n.locale();

      const coordsKey = `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
      const isNewPin = coordsKey !== this.lastCoordsKey;
      const trimmedPinName = pin.name.trim();

      untracked(() => {
        if (isNewPin) {
          this.lastCoordsKey = coordsKey;
          this.userEditedName = false;
          this.userSelectedCategory = false;
          this.selectedListId.set(null);
          this.selectedCategory.set(pin.suggestedCategory ?? 'sight');
          this.selectedPriority.set('normal');
          this.notes.set('');
        } else if (!this.userSelectedCategory && pin.suggestedCategory) {
          this.selectedCategory.set(pin.suggestedCategory);
        }

        if (!this.userEditedName) {
          if (trimmedPinName) {
            this.editableName.set(
              trimmedPinName.slice(0, MAX_NAME_LENGTH).trimEnd(),
            );
          } else if (pin.isResolving) {
            this.editableName.set('');
          } else {
            this.editableName.set(this.i18n.t('draftPin.pinnedSpot'));
          }
        }
      });
    });
  }

  protected onNameInput(event: Event): void {
    this.userEditedName = true;
    this.editableName.set((event.target as HTMLInputElement).value);
  }

  protected selectCategory(category: ActivityCategory): void {
    this.userSelectedCategory = true;
    this.selectedCategory.set(category);
  }

  protected selectPriority(priority: BucketPriority): void {
    this.selectedPriority.set(priority);
  }

  protected onNotesInput(event: Event): void {
    this.notes.set((event.target as HTMLInputElement).value);
  }

  protected onListSelectChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedListId.set(value || null);
  }

  protected onSaveToList(): void {
    this.saveToList.emit(this.buildPayload());
  }

  protected onCreateTrip(): void {
    this.createTrip.emit(this.buildPayload());
  }

  protected onEscape(event: Event): void {
    if (
      this.escapeDisabled() ||
      event.defaultPrevented ||
      (event instanceof KeyboardEvent && event.isComposing)
    ) {
      return;
    }
    event.preventDefault();
    this.dismiss.emit();
  }

  protected formatCoords(lat: number, lng: number): string {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lngDir = lng >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
  }

  private buildPayload(): BucketDraftPinPayload {
    const pin = this.draftPin();
    const trimmedNotes = this.notes().trim();
    return {
      listId: this.effectiveListId(),
      name: this.effectiveName(),
      lat: pin.lat,
      lng: pin.lng,
      ...(pin.countryCode ? {countryCode: pin.countryCode} : {}),
      ...(pin.countryName ? {countryName: pin.countryName} : {}),
      category: this.selectedCategory(),
      priority: this.selectedPriority(),
      ...(trimmedNotes ? {notes: trimmedNotes} : {}),
    };
  }
}
