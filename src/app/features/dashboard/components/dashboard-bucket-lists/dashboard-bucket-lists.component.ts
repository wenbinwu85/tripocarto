import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {MatIconModule} from '@angular/material/icon';
import {BucketList, BucketListItem, Trip} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';

@Component({
  selector: 'app-dashboard-bucket-lists',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DragDropModule],
  template: `
    <div class="flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <p class="font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
          {{ i18n.t('dashboard.savedPlaces') }}
        </p>
        <button
          type="button"
          (click)="createList.emit()"
          class="flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39] md:min-h-0 md:px-2.5 md:py-1"
          [title]="i18n.t('dashboard.createBucketListAria')"
          [attr.aria-label]="i18n.t('dashboard.createBucketListAria')"
        >
          <mat-icon class="h-[14px] w-[14px] text-[14px]">add</mat-icon>
          <span>{{ i18n.t('dashboard.newList') }}</span>
        </button>
      </div>

      @for (list of bucketLists(); track list.id) {
        <div class="rounded-2xl border border-slate-900/8 bg-white/85 p-4 shadow-sm">
          <div class="mb-2 flex items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <span
                class="h-2.5 w-2.5 shrink-0 rounded-full"
                [style.backgroundColor]="list.color"
              ></span>
              <h3 class="truncate font-serif text-[15px] font-semibold text-slate-900">
                {{ list.name }}
              </h3>
            </div>
            <div class="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                (click)="editList.emit(list)"
                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/5 hover:text-slate-900 md:h-7 md:w-7"
                [title]="i18n.t('dashboard.editBucketListTitle')"
                [attr.aria-label]="i18n.t('dashboard.editBucketListTitle')"
              >
                <mat-icon class="flex h-[15px] w-[15px] items-center justify-center text-[15px]">edit</mat-icon>
              </button>
              <button
                type="button"
                (click)="addItem.emit(list.id)"
                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/5 hover:text-[#d95d39] md:h-7 md:w-7"
                [title]="i18n.t('dashboard.addLocationTitle')"
                [attr.aria-label]="i18n.t('dashboard.addLocationToBucketAria')"
              >
                <mat-icon class="flex h-[15px] w-[15px] items-center justify-center text-[15px]">add</mat-icon>
              </button>
            </div>
          </div>

          <div class="mb-3 flex items-center gap-2">
            <div class="h-1 flex-1 overflow-hidden rounded-full bg-slate-900/8">
              <div
                class="h-full rounded-full transition-all duration-300"
                [style.width.%]="getVisitedPercent(list)"
                [style.backgroundColor]="list.color"
              ></div>
            </div>
            <span class="shrink-0 font-mono text-[9.5px] text-slate-500">
              {{
                i18n.t('dashboard.visitedRatio', {
                  visited: getVisitedCount(list),
                  total: list.items.length,
                })
              }}
            </span>
          </div>

          <div
            class="flex flex-col gap-1.5"
            cdkDropList
            (cdkDropListDropped)="onDrop($event, list.id)"
          >
            @for (item of list.items; track item.id) {
              <div
                cdkDrag
                [cdkDragStartDelay]="{touch: 80, mouse: 0}"
                class="group rounded-xl border border-transparent bg-[#f6f4ef]/60 p-1.5 transition-colors hover:border-slate-900/10 hover:bg-white md:p-2"
              >
                <div class="flex items-center justify-between gap-1">
                  <div class="flex min-w-0 flex-1 items-center gap-1 text-sm text-slate-700">
                    <span
                      cdkDragHandle
                      class="touch-drag-handle flex h-9 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-300 hover:text-slate-500 active:cursor-grabbing md:h-7 md:w-5"
                    >
                      <mat-icon class="h-[16px] w-[16px] text-[16px]">drag_indicator</mat-icon>
                    </span>
                    <button
                      type="button"
                      (click)="toggleVisited.emit({listId: list.id, item})"
                      class="-ml-1.5 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg md:ml-0 md:h-7 md:w-7"
                      [attr.aria-label]="
                        item.visited
                          ? i18n.t('dashboard.markNotVisitedAria', {name: item.name})
                          : i18n.t('dashboard.markVisitedAria', {name: item.name})
                      "
                    >
                      <span
                        class="flex h-5 w-5 items-center justify-center rounded border transition-colors md:h-4 md:w-4"
                        [class]="
                          item.visited
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-300 bg-white text-transparent hover:border-[#d95d39]'
                        "
                      >
                        <mat-icon class="h-[13px] w-[13px] text-[13px] md:h-[12px] md:w-[12px] md:text-[12px]">check</mat-icon>
                      </span>
                    </button>
                    <span
                      class="truncate text-xs font-medium"
                      [class]="item.visited ? 'line-through text-slate-400' : 'text-slate-800'"
                      [title]="item.name"
                    >
                      {{ item.name }}
                    </span>
                  </div>
                  <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                    <button
                      type="button"
                      (click)="togglePromotePanel(list.id, item.id)"
                      class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-[#d95d39] md:h-7 md:w-7"
                      [title]="i18n.t('dashboard.planTripTitle')"
                      [attr.aria-label]="i18n.t('dashboard.planTripAria', {name: item.name})"
                    >
                      <mat-icon class="block h-[15px] w-[15px] text-[15px] md:h-[14px] md:w-[14px] md:text-[14px]">flight_takeoff</mat-icon>
                    </button>
                    <button
                      type="button"
                      (click)="editItem.emit({listId: list.id, item})"
                      class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-900 md:h-7 md:w-7"
                      [title]="i18n.t('dashboard.editLocationTitle')"
                      [attr.aria-label]="i18n.t('common.edit') + ' ' + item.name"
                    >
                      <mat-icon class="block h-[15px] w-[15px] text-[15px] md:h-[14px] md:w-[14px] md:text-[14px]">edit</mat-icon>
                    </button>
                    <button
                      type="button"
                      (click)="removeItem.emit({listId: list.id, itemId: item.id})"
                      class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-red-500 md:h-7 md:w-7"
                      [title]="i18n.t('dashboard.removeLocationTitle')"
                      [attr.aria-label]="i18n.t('dashboard.removeAria', {name: item.name})"
                    >
                      <mat-icon class="block h-[15px] w-[15px] text-[15px] md:h-[14px] md:w-[14px] md:text-[14px]">delete</mat-icon>
                    </button>
                  </div>
                </div>

                @if (promotingItemKey() === list.id + ':' + item.id) {
                  <div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-900/8 pt-2">
                    <button
                      type="button"
                      (click)="onPromoteNew(list.id, item.id)"
                      class="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[10.5px] font-semibold text-white transition-colors hover:bg-[#d95d39] md:min-h-0 md:px-2.5 md:py-1"
                    >
                      <mat-icon class="h-[12px] w-[12px] text-[12px]">add</mat-icon>
                      {{ i18n.t('dashboard.newTrip') }}
                    </button>
                    @for (planned of plannedTrips(); track planned.id) {
                      <button
                        type="button"
                        (click)="onPromoteExisting(list.id, item.id, planned.id)"
                        class="min-h-9 cursor-pointer truncate rounded-full border border-slate-900/12 bg-white px-3 py-1.5 text-[10.5px] font-medium text-slate-700 transition-colors hover:border-[#d95d39] hover:text-[#d95d39] md:min-h-0 md:px-2.5 md:py-1"
                      >
                        + {{ planned.name }}
                      </button>
                    }
                  </div>
                }
              </div>
            } @empty {
              <p class="py-3 text-center text-xs italic text-slate-500">
                {{ i18n.t('dashboard.noLocationsYet') }}
              </p>
            }
          </div>
        </div>
      } @empty {
        <div class="rounded-2xl border border-dashed border-slate-900/15 bg-white/60 p-6 text-center">
          <p class="mb-3 text-xs italic text-slate-500">
            {{ i18n.t('dashboard.noBucketListsYet') }}
          </p>
          <button
            type="button"
            (click)="createList.emit()"
            class="cursor-pointer text-xs font-semibold text-[#d95d39] hover:underline"
          >
            {{ i18n.t('dashboard.createFirstList') }}
          </button>
        </div>
      }
    </div>
  `,
})
export class DashboardBucketListsComponent {
  readonly bucketLists = input.required<BucketList[]>();
  readonly plannedTrips = input.required<Trip[]>();

  readonly createList = output<void>();
  readonly editList = output<BucketList>();
  readonly addItem = output<string>();
  readonly editItem = output<{listId: string; item: BucketListItem}>();
  readonly removeItem = output<{listId: string; itemId: string}>();
  readonly toggleVisited = output<{listId: string; item: BucketListItem}>();
  readonly reorderList = output<{
    listId: string;
    previousIndex: number;
    currentIndex: number;
  }>();
  readonly promoteToNewTrip = output<{listId: string; itemId: string}>();
  readonly promoteToExistingTrip = output<{
    listId: string;
    itemId: string;
    tripId: string;
  }>();

  readonly i18n = inject(I18nService);
  protected readonly promotingItemKey = signal<string | null>(null);

  protected getVisitedCount(list: BucketList): number {
    return list.items.filter(item => item.visited).length;
  }

  protected getVisitedPercent(list: BucketList): number {
    if (list.items.length === 0) return 0;
    return Math.round((this.getVisitedCount(list) / list.items.length) * 100);
  }

  protected togglePromotePanel(listId: string, itemId: string): void {
    const key = `${listId}:${itemId}`;
    this.promotingItemKey.update(current => (current === key ? null : key));
  }

  protected onPromoteNew(listId: string, itemId: string): void {
    this.promotingItemKey.set(null);
    this.promoteToNewTrip.emit({listId, itemId});
  }

  protected onPromoteExisting(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.promotingItemKey.set(null);
    this.promoteToExistingTrip.emit({listId, itemId, tripId});
  }

  protected onDrop(event: CdkDragDrop<unknown[]>, listId: string): void {
    if (event.previousIndex !== event.currentIndex) {
      this.reorderList.emit({
        listId,
        previousIndex: event.previousIndex,
        currentIndex: event.currentIndex,
      });
    }
  }
}
