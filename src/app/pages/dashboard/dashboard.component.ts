import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router, RouterLink} from '@angular/router';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';
import {
  MapComponent,
  type MapFitPadding,
} from '../../components/map/map.component';
import {TripFormModalComponent} from '../../components/trip-form-modal/trip-form-modal.component';
import {BucketListFormModalComponent} from '../../components/bucket-list-form-modal/bucket-list-form-modal.component';
import {BucketListModalComponent} from '../../components/bucket-list-modal/bucket-list-modal.component';
import {
  BucketList,
  BucketListItem,
  Trip,
  TripSortOption,
} from '../../models/trip.model';
import {
  calculateTripDurationDays,
  isDateInTripRange,
} from '../../utils/date.utils';
import {calculateRouteDistanceKm} from '../../utils/geo.utils';

type AtlasSection = 'journeys' | 'bucket' | 'calendar';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FormsModule,
    MatIconModule,
    DragDropModule,
    MapComponent,
    TripFormModalComponent,
    BucketListFormModalComponent,
    BucketListModalComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
  },
  template: `
    <div class="relative h-screen w-full overflow-hidden">
      <!-- Full-Bleed Vector Map -->
      <div class="absolute inset-0 z-0">
        <app-map
          [trips]="filteredTrips()"
          [bucketLists]="
            tripService.showBucketListOnMap() ? tripService.bucketLists() : []
          "
          [focusedTripId]="hoveredTripId()"
          [fitPadding]="mapFitPadding()"
          [showCountryOverlay]="tripService.showCountriesOnMap()"
          [visitedCountryCodes]="tripService.visitedCountryCodes()"
          [plannedCountryCodes]="tripService.plannedCountryCodes()"
        ></app-map>
      </div>

      <!-- Collapsed Atlas Pill -->
      @if (isSidebarCollapsed()) {
        <button
          type="button"
          (click)="isSidebarCollapsed.set(false)"
          class="hud-glass hud-enter fixed top-[158px] left-4 z-20 flex cursor-pointer items-center gap-2.5 rounded-full py-2 pr-3 pl-3.5 text-slate-900 transition-all hover:bg-white md:top-4"
          [attr.aria-label]="i18n.t('dashboard.showSidebar')"
        >
          <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">explore</mat-icon>
          <span class="font-serif text-base font-semibold tracking-tight">{{ i18n.t('brand.name') }}</span>
          <span class="rounded-full bg-slate-900/8 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
            {{ filteredTrips().length }}
          </span>
          <mat-icon class="h-[18px] w-[18px] text-[18px] text-slate-500">chevron_right</mat-icon>
        </button>
      }

      <!-- Unified Floating Atlas Rail -->
      @if (!isSidebarCollapsed()) {
        <aside
          [attr.aria-label]="i18n.t('dashboard.railAria')"
          class="hud-glass hud-enter fixed top-[158px] right-4 bottom-4 left-4 z-20 flex flex-col overflow-hidden rounded-[24px] sm:right-auto sm:w-[376px] md:top-4"
        >
          <!-- Rail Header -->
          <div class="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-3.5">
            <div class="flex items-center gap-2.5">
              <div class="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-[#fcfbf8] shadow-sm">
                <mat-icon class="h-[18px] w-[18px] text-[18px]">explore</mat-icon>
              </div>
              <div class="leading-tight">
                <h1 class="font-serif text-lg font-semibold tracking-tight text-slate-900">
                  {{ i18n.t('brand.name') }}
                </h1>
                <p class="font-mono text-[9.5px] uppercase tracking-widest text-slate-500">
                  {{ i18n.t('brand.subtitle') }}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                (click)="showAddModal.set(true)"
                class="flex cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39]"
                [attr.aria-label]="i18n.t('dashboard.newTripAria')"
              >
                <mat-icon class="h-[15px] w-[15px] text-[15px]">add</mat-icon>
                <span>{{ i18n.t('dashboard.newTrip') }}</span>
              </button>
              <button
                type="button"
                (click)="isSidebarCollapsed.set(true)"
                class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-900"
                [title]="i18n.t('dashboard.hideSidebarTitle')"
                [attr.aria-label]="i18n.t('dashboard.hideSidebar')"
              >
                <mat-icon class="h-[18px] w-[18px] text-[18px]">chevron_left</mat-icon>
              </button>
            </div>
          </div>

          <!-- Compact 4-Metric Telemetry Bar -->
          <div class="grid shrink-0 grid-cols-4 border-y border-slate-900/8 bg-[#f3f0ea]/55 px-3 py-2.5 text-center">
            <div class="flex flex-col border-r border-slate-900/8">
              <span class="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {{ tripService.pastTrips().length }}
              </span>
              <span class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                {{ i18n.t('dashboard.metricPast') }}
              </span>
            </div>
            <div class="flex flex-col border-r border-slate-900/8">
              <span class="font-mono text-sm font-semibold tabular-nums text-[#d95d39]">
                {{ tripService.plannedTrips().length }}
              </span>
              <span class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                {{ i18n.t('dashboard.metricPlanned') }}
              </span>
            </div>
            <div class="flex flex-col border-r border-slate-900/8">
              <span class="font-mono text-sm font-semibold tabular-nums text-slate-900">
                {{ tripService.totalBucketListItems() }}
              </span>
              <span class="font-mono text-[9px] uppercase tracking-wider text-slate-500">
                {{ i18n.t('dashboard.metricBucket') }}
              </span>
            </div>
            <button
              type="button"
              (click)="
                tripService.showCountriesOnMap.set(
                  !tripService.showCountriesOnMap()
                )
              "
              class="flex cursor-pointer flex-col rounded-lg transition-colors hover:bg-teal-500/8"
              [class]="
                tripService.showCountriesOnMap()
                  ? 'bg-teal-500/10 text-teal-800'
                  : ''
              "
              [title]="i18n.t('nav.toggleCountriesTitle')"
              [attr.aria-pressed]="tripService.showCountriesOnMap()"
            >
              <span
                class="font-mono text-sm font-semibold tabular-nums"
                [class]="
                  tripService.showCountriesOnMap()
                    ? 'text-teal-700'
                    : 'text-slate-900'
                "
              >
                {{ tripService.totalCountriesVisited() }}
              </span>
              <span
                class="font-mono text-[9px] uppercase tracking-wider"
                [class]="
                  tripService.showCountriesOnMap()
                    ? 'text-teal-700/90'
                    : 'text-slate-500'
                "
              >
                {{ i18n.t('dashboard.metricCountries') }}
              </span>
            </button>
          </div>

          <!-- Segmented Workspace Switcher -->
          <div class="shrink-0 px-4 pt-3 pb-2">
            <div
              class="grid grid-cols-3 gap-1 rounded-2xl border border-slate-900/6 bg-[#f3f0ea]/80 p-1"
              role="tablist"
              [attr.aria-label]="i18n.t('dashboard.sectionsAria')"
            >
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="activeSection() === 'journeys'"
                (click)="activeSection.set('journeys')"
                class="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold transition-all"
                [class]="
                  activeSection() === 'journeys'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                "
              >
                <span>{{ i18n.t('dashboard.tabJourneys') }}</span>
                <span
                  class="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] leading-none"
                  [class]="
                    activeSection() === 'journeys'
                      ? 'bg-slate-900/8 text-slate-700'
                      : 'bg-slate-900/5 text-slate-500'
                  "
                >
                  {{ filteredTrips().length }}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="activeSection() === 'bucket'"
                (click)="activeSection.set('bucket')"
                class="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold transition-all"
                [class]="
                  activeSection() === 'bucket'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                "
              >
                <span>{{ i18n.t('dashboard.tabBucket') }}</span>
                <span
                  class="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] leading-none"
                  [class]="
                    activeSection() === 'bucket'
                      ? 'bg-slate-900/8 text-slate-700'
                      : 'bg-slate-900/5 text-slate-500'
                  "
                >
                  {{ tripService.totalBucketListItems() }}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="activeSection() === 'calendar'"
                (click)="activeSection.set('calendar')"
                class="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold transition-all"
                [class]="
                  activeSection() === 'calendar'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                "
              >
                <span>{{ i18n.t('dashboard.tabCalendar') }}</span>
              </button>
            </div>
          </div>

          <!-- Scrollable Content Body -->
          <div class="hud-scrollbar flex-1 overflow-y-auto px-4 pt-2 pb-4">
            @switch (activeSection()) {
              @case ('journeys') {
                <div class="mb-2.5 flex items-center justify-between gap-2">
                  <span class="font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    {{ i18n.t('dashboard.sortBy') }}
                  </span>
                  <select
                    [attr.aria-label]="i18n.t('dashboard.sortAria')"
                    [ngModel]="tripService.sortBy()"
                    (ngModelChange)="onSortChange($event)"
                    class="cursor-pointer rounded-full border border-slate-900/10 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 focus:border-[#d95d39] focus:outline-none"
                  >
                    <option value="soonest">{{ i18n.t('dashboard.sortSoonest') }}</option>
                    <option value="updated">{{ i18n.t('dashboard.sortUpdated') }}</option>
                    <option value="newest">{{ i18n.t('dashboard.sortNewest') }}</option>
                    <option value="name">{{ i18n.t('dashboard.sortName') }}</option>
                  </select>
                </div>

                <div class="flex flex-col gap-3">
                  @for (trip of filteredTrips(); track trip.id) {
                    <div
                      (mouseenter)="hoveredTripId.set(trip.id)"
                      (mouseleave)="hoveredTripId.set(null)"
                      class="group relative overflow-hidden rounded-2xl border border-slate-900/8 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-900/18 hover:bg-white hover:shadow-md"
                    >
                      <div
                        class="absolute top-0 bottom-0 left-0 w-1"
                        [style.backgroundColor]="trip.color"
                      ></div>

                      <a
                        [routerLink]="['/trip', trip.id]"
                        (focus)="hoveredTripId.set(trip.id)"
                        (blur)="hoveredTripId.set(null)"
                        class="block cursor-pointer p-4 pb-2.5 pl-5"
                      >
                        <div class="mb-1.5 flex items-start justify-between gap-2">
                          <h3 class="truncate font-serif text-[16px] font-semibold tracking-tight text-slate-900 transition-colors group-hover:text-[#d95d39]">
                            {{ trip.name }}
                          </h3>
                          <span
                            class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider"
                            [class]="
                              trip.status === 'past'
                                ? 'bg-slate-900/6 text-slate-600'
                                : 'bg-[#d95d39]/12 text-[#b84323]'
                            "
                          >
                            <span
                              class="h-1.5 w-1.5 rounded-full"
                              [class]="
                                trip.status === 'past'
                                  ? 'bg-slate-400'
                                  : 'bg-[#d95d39]'
                              "
                            ></span>
                            {{ i18n.getStatusLabel(trip.status) }}
                          </span>
                        </div>

                        @if (trip.description) {
                          <p class="mb-2.5 line-clamp-1 text-xs text-slate-500">
                            {{ trip.description }}
                          </p>
                        }

                        <!-- Mini Stop-Chain Preview -->
                        @if (trip.locations.length > 0) {
                          <div class="mb-2.5 flex items-center gap-1.5 overflow-hidden rounded-xl bg-[#f3f0ea]/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                            <span
                              class="h-1.5 w-1.5 shrink-0 rounded-full"
                              [style.backgroundColor]="trip.color"
                            ></span>
                            <span class="truncate">{{ getStopChain(trip) }}</span>
                            @if (trip.locations.length > 3) {
                              <span class="shrink-0 rounded bg-white/80 px-1 font-mono text-[9.5px] text-slate-500">
                                +{{ trip.locations.length - 3 }}
                              </span>
                            }
                          </div>
                        }

                        <div class="flex items-center justify-between gap-2 font-mono text-[10.5px] text-slate-500">
                          <div class="flex flex-wrap items-center gap-2.5">
                            <span class="flex items-center gap-0.5">
                              <mat-icon class="h-[13px] w-[13px] text-[13px] text-slate-400">
                                place
                              </mat-icon>
                              {{ trip.locations.length }}
                            </span>
                            @if (getDurationLabel(trip); as dur) {
                              <span>{{ dur }}</span>
                            }
                            @if (getDistanceLabel(trip); as dist) {
                              <span>{{ dist }}</span>
                            }
                          </div>
                          @if (trip.startDate) {
                            <span class="shrink-0">{{ i18n.formatMonthYear(trip.startDate, 'short') }}</span>
                          }
                        </div>
                      </a>

                      <!-- Quick Management Actions Bar -->
                      <div class="flex items-center justify-end gap-1 border-t border-slate-900/6 bg-[#f6f4ef]/45 px-3 py-1.5 pl-5 opacity-75 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <button
                          type="button"
                          (click)="tripService.toggleTripStatus(trip.id)"
                          class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-950"
                          [title]="
                            trip.status === 'planned'
                              ? i18n.t('dashboard.markPastTitle')
                              : i18n.t('dashboard.reopenTitle')
                          "
                        >
                          <mat-icon class="h-[13px] w-[13px] text-[13px]">
                            {{ trip.status === 'planned' ? 'check_circle' : 'schedule' }}
                          </mat-icon>
                          <span>
                            {{
                              trip.status === 'planned'
                                ? i18n.t('dashboard.markPast')
                                : i18n.t('dashboard.reopen')
                            }}
                          </span>
                        </button>
                        <button
                          type="button"
                          (click)="duplicateTrip(trip.id)"
                          class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-white hover:text-slate-950"
                          [title]="i18n.t('dashboard.duplicateTripTitle')"
                          [attr.aria-label]="i18n.t('dashboard.duplicateTripAria', {name: trip.name})"
                        >
                          <mat-icon class="h-[14px] w-[14px] text-[14px]">content_copy</mat-icon>
                        </button>
                        <button
                          type="button"
                          (click)="tripService.deleteTrip(trip.id)"
                          class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-600"
                          [title]="i18n.t('dashboard.deleteTripTitle')"
                          [attr.aria-label]="i18n.t('dashboard.deleteTripAria', {name: trip.name})"
                        >
                          <mat-icon class="h-[14px] w-[14px] text-[14px]">delete</mat-icon>
                        </button>
                      </div>
                    </div>
                  } @empty {
                    <div class="rounded-2xl border border-dashed border-slate-900/15 bg-white/60 px-4 py-10 text-center">
                      <mat-icon class="mb-2 h-8 w-8 text-[32px] text-slate-300">
                        flight_takeoff
                      </mat-icon>
                      <p class="font-serif text-sm font-semibold text-slate-700">
                        {{ i18n.t('dashboard.noJourneysTitle') }}
                      </p>
                      <p class="mt-1 text-xs text-slate-500">
                        {{ i18n.t('dashboard.noJourneysHint') }}
                      </p>
                    </div>
                  }
                </div>
              }

              @case ('bucket') {
                <div class="flex flex-col gap-3">
                  <div class="flex items-center justify-between">
                    <p class="font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      {{ i18n.t('dashboard.savedPlaces') }}
                    </p>
                    <button
                      type="button"
                      (click)="openBucketListModal()"
                      class="flex cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                      [title]="i18n.t('dashboard.createBucketListAria')"
                      [attr.aria-label]="i18n.t('dashboard.createBucketListAria')"
                    >
                      <mat-icon class="h-[14px] w-[14px] text-[14px]">add</mat-icon>
                      <span>{{ i18n.t('dashboard.newList') }}</span>
                    </button>
                  </div>

                  @for (list of tripService.bucketLists(); track list.id) {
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
                            (click)="openBucketListModal(list)"
                            class="cursor-pointer rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-900/5 hover:text-slate-900"
                            [title]="i18n.t('dashboard.editBucketListTitle')"
                            [attr.aria-label]="i18n.t('dashboard.editBucketListTitle')"
                          >
                            <mat-icon class="flex h-[15px] w-[15px] items-center justify-center text-[15px]">
                              edit
                            </mat-icon>
                          </button>
                          <button
                            type="button"
                            (click)="openBucketListItemModal(list.id)"
                            class="cursor-pointer rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-900/5 hover:text-[#d95d39]"
                            [title]="i18n.t('dashboard.addLocationTitle')"
                            [attr.aria-label]="i18n.t('dashboard.addLocationToBucketAria')"
                          >
                            <mat-icon class="flex h-[15px] w-[15px] items-center justify-center text-[15px]">
                              add
                            </mat-icon>
                          </button>
                        </div>
                      </div>

                      <!-- Visited Progress -->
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
                        (cdkDropListDropped)="dropBucketList($event, list.id)"
                      >
                        @for (item of list.items; track item.id) {
                          <div
                            cdkDrag
                            class="group rounded-xl border border-transparent bg-[#f6f4ef]/60 p-2 transition-colors hover:border-slate-900/10 hover:bg-white"
                          >
                            <div class="flex items-center justify-between gap-2">
                              <div class="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-700">
                                <mat-icon
                                  cdkDragHandle
                                  class="h-[16px] w-[16px] shrink-0 cursor-grab text-[16px] text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                                >
                                  drag_indicator
                                </mat-icon>
                                <button
                                  type="button"
                                  (click)="toggleVisited(list.id, item)"
                                  class="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors"
                                  [class]="
                                    item.visited
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-slate-300 bg-white text-transparent hover:border-[#d95d39]'
                                  "
                                  [attr.aria-label]="
                                    item.visited
                                      ? i18n.t('dashboard.markNotVisitedAria', {name: item.name})
                                      : i18n.t('dashboard.markVisitedAria', {name: item.name})
                                  "
                                >
                                  <mat-icon class="h-[12px] w-[12px] text-[12px]">check</mat-icon>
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
                                  class="cursor-pointer rounded p-1 text-slate-400 transition-colors hover:text-[#d95d39]"
                                  [title]="i18n.t('dashboard.planTripTitle')"
                                  [attr.aria-label]="i18n.t('dashboard.planTripAria', {name: item.name})"
                                >
                                  <mat-icon class="block h-[14px] w-[14px] text-[14px]">flight_takeoff</mat-icon>
                                </button>
                                <button
                                  type="button"
                                  (click)="openBucketListItemModal(list.id, item)"
                                  class="cursor-pointer rounded p-1 text-slate-400 transition-colors hover:text-slate-900"
                                  [title]="i18n.t('dashboard.editLocationTitle')"
                                  [attr.aria-label]="i18n.t('common.edit') + ' ' + item.name"
                                >
                                  <mat-icon class="block h-[14px] w-[14px] text-[14px]">edit</mat-icon>
                                </button>
                                <button
                                  type="button"
                                  (click)="tripService.removeBucketListItem(list.id, item.id)"
                                  class="cursor-pointer rounded p-1 text-slate-400 transition-colors hover:text-red-500"
                                  [title]="i18n.t('dashboard.removeLocationTitle')"
                                  [attr.aria-label]="i18n.t('dashboard.removeAria', {name: item.name})"
                                >
                                  <mat-icon class="block h-[14px] w-[14px] text-[14px]">delete</mat-icon>
                                </button>
                              </div>
                            </div>

                            @if (promotingItemKey() === list.id + ':' + item.id) {
                              <div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-900/8 pt-2">
                                <button
                                  type="button"
                                  (click)="promoteToNewTrip(list.id, item.id)"
                                  class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors hover:bg-[#d95d39]"
                                >
                                  <mat-icon class="h-[12px] w-[12px] text-[12px]">add</mat-icon>
                                  {{ i18n.t('dashboard.newTrip') }}
                                </button>
                                @for (planned of tripService.plannedTrips(); track planned.id) {
                                  <button
                                    type="button"
                                    (click)="promoteToExistingTrip(list.id, item.id, planned.id)"
                                    class="cursor-pointer truncate rounded-full border border-slate-900/12 bg-white px-2.5 py-1 text-[10.5px] font-medium text-slate-700 transition-colors hover:border-[#d95d39] hover:text-[#d95d39]"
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
                        (click)="openBucketListModal()"
                        class="cursor-pointer text-xs font-semibold text-[#d95d39] hover:underline"
                      >
                        {{ i18n.t('dashboard.createFirstList') }}
                      </button>
                    </div>
                  }
                </div>
              }

              @case ('calendar') {
                <div class="rounded-2xl border border-slate-900/8 bg-white/85 p-3.5 shadow-sm">
                  <div class="mb-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      (click)="prevMonth()"
                      class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950"
                      [attr.aria-label]="i18n.t('dashboard.prevMonth')"
                    >
                      <mat-icon class="h-5 w-5 text-[20px]">chevron_left</mat-icon>
                    </button>
                    <div class="flex items-center gap-2">
                      <h3 class="font-serif text-sm font-semibold text-slate-900">
                        {{ i18n.formatMonthYear(currentMonth(), 'long') }}
                      </h3>
                      <button
                        type="button"
                        (click)="goToToday()"
                        class="cursor-pointer rounded-full border border-slate-900/10 bg-[#f3f0ea] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-900 hover:text-white"
                      >
                        {{ i18n.t('common.today') }}
                      </button>
                    </div>
                    <button
                      type="button"
                      (click)="nextMonth()"
                      class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950"
                      [attr.aria-label]="i18n.t('dashboard.nextMonth')"
                    >
                      <mat-icon class="h-5 w-5 text-[20px]">chevron_right</mat-icon>
                    </button>
                  </div>

                  <div class="mb-1 grid grid-cols-7 gap-1 text-center font-mono text-[9.5px] font-medium uppercase text-slate-400">
                    @for (wd of i18n.getWeekdayHeaders(); track wd) {
                      <div>{{ wd }}</div>
                    }
                  </div>

                  <div class="grid grid-cols-7 gap-1">
                    @for (day of calendarDays(); track day.date.toISOString()) {
                      <div
                        class="flex h-14 flex-col overflow-hidden rounded-lg border p-1 transition-colors"
                        [class]="
                          (day.isCurrentMonth
                            ? 'border-slate-900/6 bg-white'
                            : 'border-transparent bg-[#f3f0ea]/55 opacity-55') +
                          (day.isToday ? ' ring-1 ring-inset ring-[#d95d39]' : '')
                        "
                      >
                        <span
                          class="mb-0.5 font-mono text-[9.5px] font-semibold leading-none"
                          [class]="day.isToday ? 'text-[#d95d39]' : 'text-slate-600'"
                        >
                          {{ day.date.getDate() }}
                        </span>
                        <div class="hud-scrollbar flex flex-1 flex-col gap-0.5 overflow-y-auto">
                          @for (trip of day.trips; track trip.id) {
                            <a
                              [routerLink]="['/trip', trip.id]"
                              class="block cursor-pointer truncate rounded-[3px] px-1 py-0.5 text-[8.5px] font-semibold leading-tight text-white transition-opacity hover:opacity-85"
                              [style.backgroundColor]="trip.color"
                              [title]="trip.name"
                              (mouseenter)="hoveredTripId.set(trip.id)"
                              (mouseleave)="hoveredTripId.set(null)"
                            >
                              {{ trip.name }}
                            </a>
                          }
                        </div>
                      </div>
                    }
                  </div>
                </div>
              }
            }
          </div>
        </aside>
      }
    </div>

    @if (showAddModal()) {
      <app-trip-form-modal
        (tripCreated)="onTripCreated($event)"
        (closeModal)="showAddModal.set(false)"
      ></app-trip-form-modal>
    }

    @if (showAddBucketListModal() && selectedListId()) {
      <app-bucket-list-form-modal
        [listId]="selectedListId()!"
        [item]="editingBucketListItem()"
        (closeModal)="closeBucketListItemModal()"
      ></app-bucket-list-form-modal>
    }

    @if (showBucketListModal()) {
      <app-bucket-list-modal
        [list]="selectedList()"
        (closeModal)="closeBucketListModal()"
      ></app-bucket-list-modal>
    }
  `,
})
export class DashboardComponent {
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly activeSection = signal<AtlasSection>('journeys');
  readonly hoveredTripId = signal<string | null>(null);
  readonly showAddModal = signal(false);
  readonly showAddBucketListModal = signal(false);
  readonly showBucketListModal = signal(false);
  readonly selectedListId = signal<string | null>(null);
  readonly selectedList = signal<BucketList | undefined>(undefined);
  readonly editingBucketListItem = signal<BucketListItem | null>(null);
  readonly promotingItemKey = signal<string | null>(null);
  readonly isSidebarCollapsed = signal(false);

  readonly currentMonth = signal(new Date());
  private readonly isDesktop = signal(
    this.isBrowser ? window.innerWidth >= 768 : true,
  );

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    if (this.isDesktop() && !this.isSidebarCollapsed()) {
      return {topLeft: [412, 92], bottomRight: [56, 92]};
    }
    return {topLeft: [56, 92], bottomRight: [56, 92]};
  });

  readonly filteredTrips = computed(() => {
    const query = this.tripService.searchQuery().toLowerCase().trim();
    const status = this.tripService.filterStatus();
    const sortBy = this.tripService.sortBy();
    let trips = this.tripService.trips();

    if (status !== 'all') {
      trips = trips.filter(t => t.status === status);
    }

    if (query) {
      trips = trips.filter(
        trip =>
          trip.name.toLowerCase().includes(query) ||
          trip.description.toLowerCase().includes(query) ||
          trip.locations.some(loc => loc.name.toLowerCase().includes(query)),
      );
    }

    return [...trips].sort((a, b) => this.compareTrips(a, b, sortBy));
  });

  readonly calendarDays = computed(() => {
    const month = this.currentMonth();
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    const days = eachDayOfInterval({start, end});
    const trips = this.filteredTrips();

    return days.map(date => ({
      date,
      isCurrentMonth: isSameMonth(date, month),
      isToday: isToday(date),
      trips: trips.filter(trip =>
        isDateInTripRange(date, trip.startDate, trip.endDate),
      ),
    }));
  });

  protected onSortChange(value: string): void {
    this.tripService.sortBy.set(value as TripSortOption);
  }

  protected onTripCreated(trip: Trip): void {
    void this.router.navigate(['/trip', trip.id]);
  }

  protected duplicateTrip(tripId: string): void {
    this.tripService.duplicateTrip(tripId);
  }

  protected getStopChain(trip: Trip): string {
    return [...trip.locations]
      .sort((a, b) => a.order - b.order)
      .slice(0, 3)
      .map(loc => loc.name.split(',')[0].trim())
      .join(' → ');
  }

  protected getDurationLabel(trip: Trip): string | null {
    const days = calculateTripDurationDays(trip.startDate, trip.endDate);
    return days !== null ? this.i18n.formatDurationShort(days) : null;
  }

  protected getDistanceLabel(trip: Trip): string | null {
    if (trip.locations.length < 2) return null;
    const km = calculateRouteDistanceKm(trip.locations);
    return km > 0 ? this.i18n.formatDistance(km) : null;
  }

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

  protected promoteToNewTrip(listId: string, itemId: string): void {
    const created = this.tripService.promoteBucketItemToTrip(listId, itemId);
    this.promotingItemKey.set(null);
    if (created) {
      void this.router.navigate(['/trip', created.id]);
    }
  }

  protected promoteToExistingTrip(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.tripService.promoteBucketItemToTrip(listId, itemId, tripId);
    this.promotingItemKey.set(null);
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.isDesktop.set(window.innerWidth >= 768);
    }
  }

  protected nextMonth(): void {
    this.currentMonth.update(d => addMonths(d, 1));
  }

  protected prevMonth(): void {
    this.currentMonth.update(d => subMonths(d, 1));
  }

  protected goToToday(): void {
    this.currentMonth.set(new Date());
  }

  protected dropBucketList(event: CdkDragDrop<unknown[]>, listId: string): void {
    if (event.previousIndex !== event.currentIndex) {
      this.tripService.reorderBucketList(
        listId,
        event.previousIndex,
        event.currentIndex,
      );
    }
  }

  protected openBucketListModal(list?: BucketList): void {
    this.selectedList.set(list);
    this.showBucketListModal.set(true);
  }

  protected closeBucketListModal(): void {
    this.showBucketListModal.set(false);
    this.selectedList.set(undefined);
  }

  protected openBucketListItemModal(
    listId: string,
    item?: BucketListItem,
  ): void {
    this.selectedListId.set(listId);
    this.editingBucketListItem.set(item ?? null);
    this.showAddBucketListModal.set(true);
  }

  protected closeBucketListItemModal(): void {
    this.showAddBucketListModal.set(false);
    this.selectedListId.set(null);
    this.editingBucketListItem.set(null);
  }

  protected toggleVisited(listId: string, item: BucketListItem): void {
    this.tripService.updateBucketListItem(listId, {
      ...item,
      visited: !item.visited,
    });
  }

  private compareTrips(a: Trip, b: Trip, sortBy: TripSortOption): number {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'updated': {
        const aTime = a.updatedAt ?? a.createdAt ?? '';
        const bTime = b.updatedAt ?? b.createdAt ?? '';
        return bTime.localeCompare(aTime);
      }
      case 'newest': {
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
      case 'soonest':
      default: {
        if (a.status !== b.status) {
          return a.status === 'planned' ? -1 : 1;
        }
        if (a.status === 'planned') {
          if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
          if (!a.startDate) return 1;
          if (!b.startDate) return -1;
          return a.startDate.localeCompare(b.startDate);
        }
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
    }
  }
}
