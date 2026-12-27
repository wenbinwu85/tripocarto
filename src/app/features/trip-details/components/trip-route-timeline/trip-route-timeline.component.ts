import {DecimalPipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {MatIconModule} from '@angular/material/icon';
import type {Subscription} from 'rxjs';
import {Location, TransportMode, Trip} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {RoutingService} from '../../../../core/services/routing.service';
import {calculateNights} from '../../../../core/utils/date.utils';
import {
  calculateRouteDistanceKm,
  haversineDistanceKm,
} from '../../../../core/utils/geo.utils';

@Component({
  selector: 'app-trip-route-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatIconModule, DragDropModule],
  template: `
    <div class="border-b border-slate-900/8 px-5 py-4">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <h2 class="flex items-center gap-1.5 font-serif text-sm font-semibold text-slate-900">
            <mat-icon class="h-[16px] w-[16px] text-[16px] text-[#d95d39]">route</mat-icon>
            {{ i18n.t('details.routeTimeline') }}
          </h2>
          @if (routeDistanceLabel(); as dist) {
            <span class="rounded-full bg-[#f3f0ea] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600">
              {{ dist }}
            </span>
          }
        </div>
        <button
          type="button"
          (click)="addStop.emit()"
          class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
        >
          <mat-icon class="h-[13px] w-[13px] text-[13px]">add</mat-icon>
          <span>{{ i18n.t('details.addStop') }}</span>
        </button>
      </div>

      <div
        class="relative flex flex-col gap-2 pl-7"
        cdkDropList
        (cdkDropListDropped)="onDrop($event)"
      >
        @for (loc of sortedLocations(); track loc.id; let idx = $index; let last = $last) {
          <div
            cdkDrag
            [cdkDragStartDelay]="{touch: 80, mouse: 0}"
            class="group relative flex items-center justify-between gap-1.5 rounded-xl border border-transparent bg-white/75 p-2 transition-all hover:border-slate-900/12 hover:bg-white hover:shadow-sm lg:gap-2 lg:p-2.5"
          >
            @if (idx > 0) {
              <div
                class="pointer-events-none absolute -top-1 bottom-1/2 -left-[17px] w-px"
                [class]="
                  trip().status === 'planned'
                    ? 'border-l border-dashed border-slate-400'
                    : 'bg-slate-300'
                "
              ></div>
            }
            @if (!last) {
              <div
                class="pointer-events-none absolute top-1/2 -bottom-1 -left-[17px] w-px"
                [class]="
                  trip().status === 'planned'
                    ? 'border-l border-dashed border-slate-400'
                    : 'bg-slate-300'
                "
              ></div>
            }

            <div
              class="absolute top-1/2 -left-7 z-10 flex h-5.5 w-5.5 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#fcfbf8] font-mono text-[10px] font-semibold text-white shadow-sm"
              [style.backgroundColor]="trip().color"
            >
              {{ idx + 1 }}
            </div>

            @if (idx > 0 && loc.transportMode) {
              <span
                class="absolute -top-3.5 -left-[27px] z-10 flex h-5 w-5 items-center justify-center rounded-full border border-slate-900/12 bg-[#fcfbf8] text-[#d95d39] shadow-sm"
                [title]="i18n.getTransportModeLabel(loc.transportMode)"
              >
                <mat-icon class="h-3 w-3 text-[12px]">
                  {{ getTransportIcon(loc.transportMode) }}
                </mat-icon>
              </span>
            }

            <div class="flex min-w-0 flex-1 items-center gap-1">
              <span
                cdkDragHandle
                class="touch-drag-handle flex h-10 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-300 hover:text-slate-500 active:cursor-grabbing lg:h-8 lg:w-5"
              >
                <mat-icon class="h-[16px] w-[16px] text-[16px]">drag_indicator</mat-icon>
              </span>
              <button
                type="button"
                (click)="focusStop.emit(loc)"
                class="min-w-0 flex-1 cursor-pointer text-left"
                [title]="i18n.t('details.focusStopTitle', {name: loc.name})"
              >
                <p class="truncate text-sm font-semibold text-slate-900 transition-colors hover:text-[#d95d39]">
                  {{ loc.name }}
                </p>
                <p class="font-mono text-[10.5px] text-slate-500">
                  {{ loc.lat | number: '1.2-2' }},
                  {{ loc.lng | number: '1.2-2' }}
                </p>
                @if (getStopStayLabel(loc); as stayLabel) {
                  <p class="mt-0.5 inline-flex items-center gap-1 rounded-full bg-[#f3f0ea] px-2 py-0.5 font-mono text-[9.5px] font-medium text-slate-600">
                    <mat-icon class="h-[10px] w-[10px] text-[10px] text-[#d95d39]">bedtime</mat-icon>
                    <span>{{ stayLabel }}</span>
                  </p>
                }
                @if (idx > 0 && getLegMetricLabel(loc.id); as legLabel) {
                  <p class="mt-0.5 ml-1 inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2 py-0.5 font-mono text-[9.5px] font-medium text-slate-500">
                    <span>{{ legLabel }}</span>
                  </p>
                }
              </button>
            </div>

            <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
              <button
                type="button"
                (click)="editStop.emit(loc.id)"
                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                [attr.aria-label]="i18n.t('common.edit') + ' ' + loc.name"
              >
                <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
              </button>
              <button
                type="button"
                (click)="removeStop.emit(loc.id)"
                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                [attr.aria-label]="i18n.t('dashboard.removeAria', {name: loc.name})"
              >
                <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
              </button>
            </div>
          </div>
        } @empty {
          <p class="-ml-7 rounded-xl border border-dashed border-slate-900/12 bg-white/50 p-4 text-center text-xs italic text-slate-500">
            {{ i18n.t('details.emptyStops') }}
          </p>
        }
      </div>
    </div>
  `,
})
export class TripRouteTimelineComponent {
  readonly trip = input.required<Trip>();
  readonly sortedLocations = input.required<Location[]>();

  readonly focusStop = output<Location>();
  readonly addStop = output<void>();
  readonly editStop = output<string>();
  readonly removeStop = output<string>();
  readonly reorderStops = output<{previousIndex: number; currentIndex: number}>();

  private readonly routingService = inject(RoutingService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);

  readonly legMetrics = signal<
    Record<string, {distanceKm: number; durationMinutes?: number}>
  >({});

  readonly routeDistanceLabel = computed(() => {
    const locs = this.sortedLocations();
    if (locs.length < 2) return null;
    const km = calculateRouteDistanceKm(locs);
    return km > 0 ? this.i18n.formatDistance(km) : null;
  });

  constructor() {
    effect(onCleanup => {
      const locs = this.sortedLocations();
      if (locs.length < 2) {
        this.legMetrics.set({});
        return;
      }

      const initial: Record<
        string,
        {distanceKm: number; durationMinutes?: number}
      > = {};
      const subs: Subscription[] = [];

      for (let i = 1; i < locs.length; i++) {
        const from = locs[i - 1];
        const to = locs[i];
        const baseKm = haversineDistanceKm(from, to);
        const mode = to.transportMode;

        if (this.isBrowser && (mode === 'drive' || mode === 'walk')) {
          const cached = this.routingService.getCachedLegRoute(from, to, mode);
          if (cached) {
            initial[to.id] = {
              distanceKm: cached.distanceKm,
              durationMinutes: cached.durationMinutes,
            };
          } else {
            initial[to.id] = {distanceKm: baseKm};
            const sub = this.routingService
              .getLegRoute(from, to, mode)
              .subscribe(route => {
                if (route) {
                  this.legMetrics.update(prev => ({
                    ...prev,
                    [to.id]: {
                      distanceKm: route.distanceKm,
                      durationMinutes: route.durationMinutes,
                    },
                  }));
                }
              });
            subs.push(sub);
          }
        } else {
          initial[to.id] = {distanceKm: baseKm};
        }
      }

      this.legMetrics.set(initial);
      onCleanup(() => {
        for (const sub of subs) {
          sub.unsubscribe();
        }
      });
    });
  }

  protected getLegMetricLabel(locationId: string): string | null {
    const metric = this.legMetrics()[locationId];
    if (!metric || metric.distanceKm <= 0) return null;
    const dist = this.i18n.formatDistance(metric.distanceKm);
    if (metric.durationMinutes && metric.durationMinutes > 0) {
      return `${this.i18n.formatTravelDuration(metric.durationMinutes)} · ${dist}`;
    }
    return dist;
  }

  protected getTransportIcon(mode: TransportMode): string {
    switch (mode) {
      case 'flight':
        return 'flight';
      case 'train':
        return 'train';
      case 'drive':
        return 'directions_car';
      case 'ferry':
        return 'directions_boat';
      case 'walk':
        return 'directions_walk';
    }
  }

  protected getStopStayLabel(loc: Location): string {
    const range = this.i18n.formatTripDateRange(
      loc.arrivalDate,
      loc.departureDate,
    );
    const nights = calculateNights(loc.arrivalDate, loc.departureDate);
    if (range && nights !== null) {
      return `${range} · ${this.i18n.formatNightsCount(nights)}`;
    }
    return range;
  }

  protected onDrop(event: CdkDragDrop<unknown[]>): void {
    if (event.previousIndex !== event.currentIndex) {
      this.reorderStops.emit({
        previousIndex: event.previousIndex,
        currentIndex: event.currentIndex,
      });
    }
  }
}
