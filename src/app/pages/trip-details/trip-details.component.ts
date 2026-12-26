import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {DecimalPipe, isPlatformBrowser} from '@angular/common';
import {DomSanitizer, type SafeResourceUrl} from '@angular/platform-browser';
import {Router, RouterLink} from '@angular/router';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {arc, pie, type PieArcDatum} from 'd3-shape';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {
  Subject,
  type Subscription,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  tap,
} from 'rxjs';
import {
  CurrencyService,
  type ExchangeRateResult,
  getExpenseHomeAmount,
} from '../../services/currency.service';
import {
  GeocodingResult,
  GeocodingService,
} from '../../services/geocoding.service';
import {I18nService} from '../../services/i18n.service';
import {
  MediaStorageService,
  formatByteSize,
} from '../../services/media-storage.service';
import {RoutingService} from '../../services/routing.service';
import {TripService} from '../../services/trip.service';
import {UnitsService} from '../../services/units.service';
import {
  DailyWeather,
  SeasonalWeatherSummary,
  WeatherService,
} from '../../services/weather.service';
import {
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../components/map/map.component';
import {HeaderActionsComponent} from '../../components/header-actions/header-actions.component';
import {LocationFormModalComponent} from '../../components/location-form-modal/location-form-modal.component';
import {LinkFormModalComponent} from '../../components/link-form-modal/link-form-modal.component';
import {PhotoFormModalComponent} from '../../components/photo-form-modal/photo-form-modal.component';
import {NotesFormModalComponent} from '../../components/notes-form-modal/notes-form-modal.component';
import {TripFormModalComponent} from '../../components/trip-form-modal/trip-form-modal.component';
import {TripPrintSheetComponent} from '../../components/trip-print-sheet/trip-print-sheet.component';
import {
  DEFAULT_CURRENCY,
  DocumentType,
  Expense,
  ExpenseCategory,
  ItineraryActivity,
  Location,
  PackingItem,
  PackingPresetId,
  SUPPORTED_CURRENCIES,
  TransportMode,
  Trip,
  TripDocument,
  TripPhoto,
} from '../../models/trip.model';
import {
  calculateNights,
  calculateTripDurationDays,
  generateDateRangeStrings,
  isDateInTripRange,
  parseLocalDate,
  resolveSeasonalArchiveRange,
  shouldDefaultToSeasonalWeather,
} from '../../utils/date.utils';
import {
  calculateRouteDistanceKm,
  haversineDistanceKm,
} from '../../utils/geo.utils';
import {
  buildIcsFilename,
  buildTripIcs,
  countTripCalendarEvents,
} from '../../utils/ics.utils';
import {TranslationKey} from '../../i18n/en';

interface ExpenseDatum {
  category: ExpenseCategory;
  amount: number;
  color: string;
}

type DetailTab =
  | 'itinerary'
  | 'packing'
  | 'budget'
  | 'documents'
  | 'links'
  | 'photos';

const STOP_FOCUS_ZOOM = 13;
const VENUE_FOCUS_ZOOM = 14;

@Component({
  selector: 'app-trip-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    FormsModule,
    MatIconModule,
    DragDropModule,
    MapComponent,
    HeaderActionsComponent,
    LocationFormModalComponent,
    LinkFormModalComponent,
    PhotoFormModalComponent,
    NotesFormModalComponent,
    TripFormModalComponent,
    TripPrintSheetComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
    '(document:keydown.escape)': 'onEscapeKey()',
  },
  template: `
    @if (trip(); as currentTrip) {
      <div class="no-print relative h-dvh w-full overflow-hidden">
        <!-- Full-Bleed Vector Map -->
        <div class="absolute inset-0 z-0">
          <app-map
            [trips]="mapTrips()"
            [focusedTripId]="currentTrip.id"
            [fitPadding]="mapFitPadding()"
            [focusedCoordinate]="focusedStopCoordinate()"
            [highlightedLocationIds]="highlightedStopIds()"
            [showActivityPins]="showActivityPinsOnMap()"
            [activeItineraryDayId]="activeItineraryDayId()"
            [hintText]="i18n.t('map.clickToAddStop')"
            (mapClick)="onMapClick($event)"
          ></app-map>
        </div>

        <!-- Collapsed Left Dossier Pill -->
        @if (isDossierCollapsed()) {
          <div class="hud-glass hud-enter fixed top-[calc(0.75rem+env(safe-area-inset-top))] left-3 z-20 flex max-w-[calc(100vw-6rem)] items-center gap-1.5 rounded-full py-1 pr-1.5 pl-1.5 lg:top-4 lg:left-4 lg:gap-2 lg:py-1.5 lg:pr-2 lg:pl-2">
            <a
              routerLink="/"
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
              [attr.aria-label]="i18n.t('details.backToAtlasAria')"
            >
              <mat-icon class="h-[18px] w-[18px] text-[18px]">arrow_back</mat-icon>
            </a>
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-full"
              [style.backgroundColor]="currentTrip.color"
            ></span>
            <span class="truncate font-serif text-sm font-semibold text-slate-900">
              {{ currentTrip.name }}
            </span>
            <button
              type="button"
              (click)="isDossierCollapsed.set(false)"
              class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
              [title]="i18n.t('details.showDossier')"
              [attr.aria-label]="i18n.t('details.showDossier')"
            >
              <mat-icon class="h-[18px] w-[18px] text-[18px]">chevron_right</mat-icon>
            </button>
          </div>
        }

        <!-- Unified Left Floating Trip Dossier Rail -->
        @if (!isDossierCollapsed()) {
          <aside
            [attr.aria-label]="i18n.t('details.dossierAria')"
            class="hud-glass hud-enter fixed top-[calc(0.75rem+env(safe-area-inset-top))] right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-3 z-20 flex flex-col overflow-hidden rounded-[24px] lg:top-4 lg:right-auto lg:bottom-4 lg:left-4 lg:w-[380px]"
          >
            <!-- Accent Strip -->
            <div
              class="h-1.5 w-full shrink-0"
              [style.backgroundColor]="currentTrip.color"
            ></div>

            <!-- Fixed Action Header -->
            <div class="flex shrink-0 items-center justify-between gap-2 border-b border-slate-900/8 px-3.5 py-2.5 lg:px-4 lg:py-3">
              <a
                routerLink="/"
                class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-900/10 bg-white/75 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-slate-950"
              >
                <mat-icon class="h-[15px] w-[15px] text-[15px]">arrow_back</mat-icon>
                <span>{{ i18n.t('details.backToAtlas') }}</span>
              </a>

              <div class="flex items-center gap-0.5 lg:gap-1">
                <span
                  class="hidden items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider sm:inline-flex"
                  [class]="
                    currentTrip.status === 'past'
                      ? 'bg-slate-900/6 text-slate-600'
                      : 'bg-[#d95d39]/12 text-[#b84323]'
                  "
                >
                  <span
                    class="h-1.5 w-1.5 rounded-full"
                    [class]="
                      currentTrip.status === 'past'
                        ? 'bg-slate-400'
                        : 'bg-[#d95d39]'
                    "
                  ></span>
                  {{ i18n.getStatusLabel(currentTrip.status) }}
                </span>
                <button
                  type="button"
                  (click)="duplicateCurrentTrip()"
                  class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
                  [title]="i18n.t('details.duplicateTrip')"
                  [attr.aria-label]="i18n.t('details.duplicateTripAria')"
                >
                  <mat-icon class="h-[17px] w-[17px] text-[17px] lg:h-[16px] lg:w-[16px] lg:text-[16px]">content_copy</mat-icon>
                </button>
                <button
                  type="button"
                  (click)="showEditTripModal.set(true)"
                  class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
                  [title]="i18n.t('details.editTrip')"
                  [attr.aria-label]="i18n.t('details.editTripAria')"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px] lg:h-[17px] lg:w-[17px] lg:text-[17px]">edit</mat-icon>
                </button>
                @if (!confirmDeleteTrip()) {
                  <button
                    type="button"
                    (click)="confirmDeleteTrip.set(true)"
                    class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-600 lg:h-8 lg:w-8"
                    [title]="i18n.t('details.deleteTrip')"
                    [attr.aria-label]="i18n.t('details.deleteTripAria')"
                  >
                    <mat-icon class="h-[18px] w-[18px] text-[18px] lg:h-[17px] lg:w-[17px] lg:text-[17px]">delete</mat-icon>
                  </button>
                } @else {
                  <div class="flex items-center gap-1 rounded-full bg-red-500/10 px-1.5 py-0.5">
                    <button
                      type="button"
                      (click)="confirmDeleteTrip.set(false)"
                      class="min-h-9 cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium text-slate-600 hover:bg-white/90"
                    >
                      {{ i18n.t('common.cancel') }}
                    </button>
                    <button
                      type="button"
                      (click)="deleteTrip()"
                      class="min-h-9 cursor-pointer rounded-full bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                    >
                      {{ i18n.t('common.delete') }}
                    </button>
                  </div>
                }
                <button
                  type="button"
                  (click)="isDossierCollapsed.set(true)"
                  class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
                  [title]="i18n.t('details.hideDossier')"
                  [attr.aria-label]="i18n.t('details.hideDossierAria')"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">chevron_left</mat-icon>
                </button>
              </div>
            </div>

            <!-- Scrollable Dossier Body -->
            <div class="hud-scrollbar flex-1 overflow-y-auto">
              <!-- Editorial Hero -->
              <div class="border-b border-slate-900/8 px-5 pt-4 pb-5">
                <h1 class="font-serif text-[26px] font-semibold leading-tight tracking-tight text-slate-900">
                  {{ currentTrip.name }}
                </h1>
                @if (currentTrip.description) {
                  <p class="mt-1.5 text-sm leading-relaxed text-slate-500">
                    {{ currentTrip.description }}
                  </p>
                }

                @if (dateRangeLabel()) {
                  <div class="mt-3.5 inline-flex items-center gap-2 rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 px-3 py-1 font-mono text-[11px] font-medium text-slate-700">
                    <mat-icon class="h-[14px] w-[14px] text-[14px] text-[#d95d39]">event</mat-icon>
                    <span>{{ dateRangeLabel() }}</span>
                  </div>
                }

                <!-- 4-Cell Mono Stats Strip -->
                <div class="mt-4 grid grid-cols-4 overflow-hidden rounded-2xl border border-slate-900/8 bg-white/75 text-center">
                  <div class="border-r border-slate-900/8 py-2.5">
                    <p class="font-mono text-base font-semibold tabular-nums leading-none text-slate-900">
                      {{ sortedLocations().length }}
                    </p>
                    <p class="mt-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                      {{ i18n.t('details.statStops') }}
                    </p>
                  </div>
                  <div class="border-r border-slate-900/8 py-2.5">
                    <p class="font-mono text-base font-semibold tabular-nums leading-none text-slate-900">
                      {{ durationLabel() }}
                    </p>
                    <p class="mt-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                      {{ i18n.t('details.statDays') }}
                    </p>
                  </div>
                  <div class="border-r border-slate-900/8 py-2.5">
                    <p class="font-mono text-base font-semibold tabular-nums leading-none text-slate-900">
                      {{ currentTrip.photos.length }}
                    </p>
                    <p class="mt-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                      {{ i18n.t('details.statPhotos') }}
                    </p>
                  </div>
                  <div class="py-2.5">
                    <p class="font-mono text-base font-semibold tabular-nums leading-none text-slate-900">
                      {{ currentTrip.links.length }}
                    </p>
                    <p class="mt-1 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                      {{ i18n.t('details.statLinks') }}
                    </p>
                  </div>
                </div>

                <!-- Export & Print Strip -->
                <div class="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    (click)="exportCalendarIcs(currentTrip)"
                    [attr.aria-label]="i18n.t('details.exportIcsAria')"
                    class="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-900/12 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-900/25 hover:bg-white hover:text-[#d95d39]"
                  >
                    <mat-icon class="h-[15px] w-[15px] text-[15px]">calendar_today</mat-icon>
                    <span>{{ i18n.t('details.exportIcs') }}</span>
                  </button>
                  <button
                    type="button"
                    (click)="printTripDossier()"
                    [attr.aria-label]="i18n.t('details.printDossierAria')"
                    class="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-900/12 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-900/25 hover:bg-white hover:text-slate-950"
                  >
                    <mat-icon class="h-[15px] w-[15px] text-[15px]">print</mat-icon>
                    <span>{{ i18n.t('details.printDossier') }}</span>
                  </button>
                </div>
              </div>

              <!-- Interactive Route Timeline (Map Stops) -->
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
                    (click)="showAddLocationModal.set(true)"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                  >
                    <mat-icon class="h-[13px] w-[13px] text-[13px]">add</mat-icon>
                    <span>{{ i18n.t('details.addStop') }}</span>
                  </button>
                </div>

                <div
                  class="relative flex flex-col gap-2 pl-7"
                  cdkDropList
                  (cdkDropListDropped)="dropLocation($event)"
                >
                  @for (loc of sortedLocations(); track loc.id; let idx = $index; let last = $last) {
                    <div
                      cdkDrag
                      [cdkDragStartDelay]="{touch: 80, mouse: 0}"
                      class="group relative flex items-center justify-between gap-1.5 rounded-xl border border-transparent bg-white/75 p-2 transition-all hover:border-slate-900/12 hover:bg-white hover:shadow-sm lg:gap-2 lg:p-2.5"
                    >
                      <!-- Per-Stop Vertical Connector Segments (no stray stubs above 1 or below last) -->
                      @if (idx > 0) {
                        <div
                          class="pointer-events-none absolute -top-1 bottom-1/2 -left-[17px] w-px"
                          [class]="
                            currentTrip.status === 'planned'
                              ? 'border-l border-dashed border-slate-400'
                              : 'bg-slate-300'
                          "
                        ></div>
                      }
                      @if (!last) {
                        <div
                          class="pointer-events-none absolute top-1/2 -bottom-1 -left-[17px] w-px"
                          [class]="
                            currentTrip.status === 'planned'
                              ? 'border-l border-dashed border-slate-400'
                              : 'bg-slate-300'
                          "
                        ></div>
                      }

                      <!-- Numbered Stop Badge -->
                      <div
                        class="absolute top-1/2 -left-7 z-10 flex h-5.5 w-5.5 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#fcfbf8] font-mono text-[10px] font-semibold text-white shadow-sm"
                        [style.backgroundColor]="currentTrip.color"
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
                          <mat-icon class="h-[16px] w-[16px] text-[16px]">
                            drag_indicator
                          </mat-icon>
                        </span>
                        <button
                          type="button"
                          (click)="focusStopOnMap(loc)"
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
                          (click)="editLocation(loc.id)"
                          class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                          [attr.aria-label]="i18n.t('common.edit') + ' ' + loc.name"
                        >
                          <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
                        </button>
                        <button
                          type="button"
                          (click)="removeLocation(loc.id)"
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

              <!-- Weather (Seasonal Typical vs Current 7-Day Forecast) -->
              @if (sortedLocations().length > 0) {
                <div class="border-b border-slate-900/8 px-5 py-4">
                  <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 class="flex items-center gap-1.5 font-serif text-sm font-semibold text-slate-900">
                      <mat-icon class="h-[16px] w-[16px] text-[16px] text-slate-400">cloud</mat-icon>
                      {{
                        seasonalArchiveRange() && weatherMode() === 'seasonal'
                          ? i18n.t('details.seasonalWeatherHeading')
                          : i18n.t('details.forecastHeading')
                      }}
                    </h2>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <div
                        class="flex items-center rounded-full border border-slate-900/10 bg-[#f3f0ea]/80 p-0.5"
                        role="group"
                        [attr.aria-label]="i18n.t('units.temperatureLabel')"
                      >
                        <button
                          type="button"
                          (click)="units.setTemperatureUnit('c')"
                          class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-1.5 lg:py-0.5"
                          [class]="
                            units.temperatureUnit() === 'c'
                              ? 'bg-slate-900 text-[#fcfbf8]'
                              : 'text-slate-600 hover:text-slate-950'
                          "
                          [attr.aria-pressed]="units.temperatureUnit() === 'c'"
                        >
                          &deg;C
                        </button>
                        <button
                          type="button"
                          (click)="units.setTemperatureUnit('f')"
                          class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-1.5 lg:py-0.5"
                          [class]="
                            units.temperatureUnit() === 'f'
                              ? 'bg-slate-900 text-[#fcfbf8]'
                              : 'text-slate-600 hover:text-slate-950'
                          "
                          [attr.aria-pressed]="units.temperatureUnit() === 'f'"
                        >
                          &deg;F
                        </button>
                      </div>
                      @if (seasonalArchiveRange()) {
                        <div class="flex items-center rounded-full border border-slate-900/10 bg-[#f3f0ea]/80 p-0.5">
                          <button
                            type="button"
                            (click)="weatherMode.set('seasonal')"
                            class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-2 lg:py-0.5"
                            [class]="
                              weatherMode() === 'seasonal'
                                ? 'bg-slate-900 text-[#fcfbf8]'
                                : 'text-slate-600 hover:text-slate-950'
                            "
                          >
                            {{ i18n.t('details.weatherTabSeasonal') }}
                          </button>
                          <button
                            type="button"
                            (click)="weatherMode.set('live')"
                            class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors lg:min-h-0 lg:px-2 lg:py-0.5"
                            [class]="
                              weatherMode() === 'live'
                                ? 'bg-slate-900 text-[#fcfbf8]'
                                : 'text-slate-600 hover:text-slate-950'
                            "
                          >
                            {{ i18n.t('details.weatherTabLive') }}
                          </button>
                        </div>
                      }
                      @if (sortedLocations().length > 1) {
                        <select
                          [attr.aria-label]="i18n.t('details.selectWeatherStopAria')"
                          [ngModel]="activeWeatherLocation()?.id ?? ''"
                          (ngModelChange)="selectedWeatherLocationId.set($event)"
                          class="min-h-9 max-w-[140px] rounded-full border border-slate-900/10 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-slate-700 focus:border-[#d95d39] focus:outline-none lg:min-h-0 lg:max-w-[120px]"
                        >
                          @for (loc of sortedLocations(); track loc.id) {
                            <option [value]="loc.id">{{ loc.name }}</option>
                          }
                        </select>
                      } @else {
                        <span
                          class="max-w-[120px] truncate font-mono text-[10.5px] text-slate-500"
                          [title]="activeWeatherLocation()?.name ?? ''"
                        >
                          {{ activeWeatherLocation()?.name }}
                        </span>
                      }
                    </div>
                  </div>

                  @if (seasonalArchiveRange() && weatherMode() === 'seasonal') {
                    @if (isLoadingSeasonal()) {
                      <div class="flex justify-center py-4">
                        <mat-icon class="animate-spin text-slate-400">refresh</mat-icon>
                      </div>
                    } @else if (seasonalWeather(); as seasonal) {
                      <div class="rounded-2xl border border-slate-900/8 bg-white/75 p-3.5">
                        <div class="flex items-center justify-between gap-3">
                          <div class="flex items-center gap-2.5">
                            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ea] text-[#d95d39]">
                              <mat-icon class="h-[22px] w-[22px] text-[22px]">
                                {{ seasonal.icon }}
                              </mat-icon>
                            </span>
                            <div>
                              <p class="font-mono text-base font-semibold leading-tight text-slate-900">
                                {{ units.formatTemp(seasonal.avgHigh, true) }} /
                                <span class="text-slate-500">{{ units.formatTemp(seasonal.avgLow, true) }}</span>
                              </p>
                              <p class="text-[11px] font-medium text-slate-600">
                                {{ i18n.getWeatherDescription(seasonal.dominantWeatherCode) }}
                              </p>
                            </div>
                          </div>
                          <div class="text-right">
                            <p class="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                              {{ i18n.t('details.avgHighLow') }}
                            </p>
                            <p class="mt-0.5 inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                              <mat-icon class="h-[12px] w-[12px] text-[12px] text-sky-600">water_drop</mat-icon>
                              <span>
                                {{
                                  i18n.t('details.rainyDays', {
                                    rainy: seasonal.rainyDays,
                                    total: seasonal.totalDays,
                                  })
                                }}
                              </span>
                            </p>
                          </div>
                        </div>
                        <p class="mt-2.5 border-t border-slate-900/6 pt-2 font-mono text-[9.5px] text-slate-500">
                          {{
                            i18n.t('details.archiveSource', {
                              range: i18n.formatTripDateRange(
                                seasonal.archiveStartDate,
                                seasonal.archiveEndDate
                              ),
                            })
                          }}
                        </p>
                      </div>
                    } @else {
                      <p class="text-xs italic text-slate-500">
                        {{ i18n.t('details.seasonalUnavailable') }}
                      </p>
                    }
                  } @else if (isLoadingWeather()) {
                    <div class="flex justify-center py-4">
                      <mat-icon class="animate-spin text-slate-400">refresh</mat-icon>
                    </div>
                  } @else if (weatherForecast().length > 0) {
                    <div class="grid grid-cols-7 gap-1">
                      @for (day of weatherForecast(); track day.date) {
                        <div
                          class="flex flex-col items-center justify-center rounded-xl border border-slate-900/6 bg-white/75 px-0.5 py-2"
                          [title]="i18n.getWeatherDescription(day.weatherCode)"
                        >
                          <span class="mb-1 font-mono text-[9.5px] font-medium text-slate-500">
                            {{ i18n.formatWeekdayShort(day.date) }}
                          </span>
                          <mat-icon class="mb-1 h-[17px] w-[17px] text-[17px] text-slate-700">
                            {{ day.icon }}
                          </mat-icon>
                          <div class="flex flex-col items-center font-mono text-[9.5px] leading-tight">
                            <span class="font-semibold text-slate-900">{{ units.formatTemp(day.maxTemp) }}</span>
                            <span class="text-slate-400">{{ units.formatTemp(day.minTemp) }}</span>
                          </div>
                        </div>
                      }
                    </div>
                  } @else {
                    <p class="text-xs italic text-slate-500">
                      {{ i18n.t('details.weatherDataUnavailable') }}
                    </p>
                  }
                </div>
              }

              <!-- Notes Section -->
              <div class="px-5 py-4">
                <div class="mb-2.5 flex items-center justify-between">
                  <h2 class="flex items-center gap-1.5 font-serif text-sm font-semibold text-slate-900">
                    <mat-icon class="h-[16px] w-[16px] text-[16px] text-slate-400">notes</mat-icon>
                    {{ i18n.t('details.notes') }}
                  </h2>
                  <button
                    type="button"
                    (click)="showEditNotesModal.set(true)"
                    class="cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold text-[#d95d39] transition-colors hover:bg-[#d95d39]/10"
                  >
                    {{ i18n.t('details.editNotes') }}
                  </button>
                </div>
                @if (currentTrip.notes) {
                  <div class="rounded-2xl border border-slate-900/6 bg-white/75 p-4">
                    <div
                      class="prose prose-sm prose-slate max-w-none text-slate-700 prose-headings:my-2 prose-headings:font-serif prose-p:my-1 prose-ol:my-1 prose-ul:my-1"
                      [innerHTML]="parsedNotes()"
                    ></div>
                  </div>
                } @else {
                  <div class="rounded-2xl border border-dashed border-slate-900/12 bg-white/50 p-4 text-center">
                    <p class="text-xs italic text-slate-500">
                      {{ i18n.t('details.noNotesYet') }}
                    </p>
                    <button
                      type="button"
                      (click)="showEditNotesModal.set(true)"
                      class="mt-1 cursor-pointer text-xs font-semibold text-[#d95d39] hover:underline"
                    >
                      {{ i18n.t('details.addSomeNotes') }}
                    </button>
                  </div>
                }
              </div>
            </div>
          </aside>
        }

        <!-- Right Floating Planner Dock / Drawer -->
        <div
          class="pointer-events-none fixed z-40 flex flex-col items-end gap-2"
          [class]="
            isTabsExpanded()
              ? 'top-[calc(0.75rem+env(safe-area-inset-top))] right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 lg:top-4 lg:right-4 lg:bottom-32 lg:left-auto w-auto lg:w-[min(510px,calc(100vw-440px))]'
              : 'bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 lg:top-4 lg:right-4 lg:bottom-auto lg:left-auto lg:translate-x-0 w-auto max-w-[calc(100vw-1rem)]'
          "
        >
          @if (isTabsExpanded()) {
            <section
              [attr.aria-label]="i18n.t('details.drawerAria')"
              class="hud-glass hud-sheet-enter lg:hud-enter pointer-events-auto flex h-full w-full flex-col overflow-hidden rounded-[24px]"
            >
              <!-- Drawer Header -->
              <div class="flex shrink-0 items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/50 px-4 py-3">
                <a
                  routerLink="/"
                  class="flex shrink-0 items-center gap-2 pl-1 text-slate-900 transition-colors hover:text-[#d95d39]"
                >
                  <mat-icon class="h-[20px] w-[20px] text-[20px] text-[#d95d39]">explore</mat-icon>
                  <span class="hidden font-serif text-lg font-semibold tracking-tight sm:block">
                    {{ i18n.t('brand.name') }}
                  </span>
                </a>

                <div class="flex shrink-0 items-center gap-1.5 border-l border-slate-900/10 pl-3">
                  <app-header-actions />
                  <button
                    type="button"
                    (click)="isTabsExpanded.set(false)"
                    class="ml-0.5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-900/6 hover:text-slate-950 lg:h-8 lg:w-8"
                    [title]="i18n.t('details.collapsePanelTitle')"
                    [attr.aria-label]="i18n.t('details.collapsePanelAria')"
                  >
                    <mat-icon class="block h-[18px] w-[18px] text-[18px]">close</mat-icon>
                  </button>
                </div>
              </div>

              <!-- 6-Column Tab Bar with Counts -->
              <div
                class="hud-scrollbar-none grid shrink-0 grid-cols-6 overflow-x-auto border-b border-slate-900/8 bg-white/45"
                role="tablist"
                [attr.aria-label]="i18n.t('details.tripSectionsAria')"
              >
                @for (tab of tabDefinitions; track tab.id) {
                  <button
                    type="button"
                    role="tab"
                    [attr.aria-selected]="activeTab() === tab.id"
                    (click)="activeTab.set(tab.id)"
                    class="relative flex min-h-[52px] min-w-[54px] cursor-pointer flex-col items-center justify-center gap-1 border-b-2 px-1 py-2 text-[10.5px] font-semibold transition-colors hover:text-slate-950"
                    [class]="
                      activeTab() === tab.id
                        ? 'border-[#d95d39] text-slate-950'
                        : 'border-transparent text-slate-500'
                    "
                  >
                    <div class="relative">
                      <mat-icon
                        class="h-[18px] w-[18px] text-[18px]"
                        [class]="activeTab() === tab.id ? 'text-[#d95d39]' : ''"
                      >
                        {{ tab.icon }}
                      </mat-icon>
                      @if (getTabBadge(tab.id); as badge) {
                        <span class="absolute -top-1.5 -right-2.5 rounded-full bg-slate-900/8 px-1 font-mono text-[8.5px] leading-tight font-semibold text-slate-700">
                          {{ badge }}
                        </span>
                      }
                    </div>
                    <span class="truncate">{{ i18n.t(tab.labelKey) }}</span>
                  </button>
                }
              </div>

              <!-- Drawer Tab Body -->
              <div class="hud-scrollbar flex-1 overflow-y-auto p-5">
                @switch (activeTab()) {
                  @case ('itinerary') {
                    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">event_note</mat-icon>
                        {{ i18n.t('itinerary.heading') }}
                      </h2>
                      <div class="flex flex-wrap items-center gap-1.5">
                        @if (geocodedActivityCount() > 0) {
                          <button
                            type="button"
                            (click)="showActivityPinsOnMap.set(!showActivityPinsOnMap())"
                            [attr.aria-label]="i18n.t('itinerary.togglePinsAria')"
                            [attr.aria-pressed]="showActivityPinsOnMap()"
                            class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors"
                            [class]="
                              showActivityPinsOnMap()
                                ? 'border-slate-900/15 bg-white text-slate-800 shadow-sm'
                                : 'border-slate-900/10 bg-white/50 text-slate-500 hover:text-slate-800'
                            "
                          >
                            <mat-icon
                              class="h-[13px] w-[13px] text-[13px]"
                              [class]="showActivityPinsOnMap() ? 'text-[#d95d39]' : 'text-slate-400'"
                            >
                              {{ showActivityPinsOnMap() ? 'location_on' : 'location_off' }}
                            </mat-icon>
                            <span>{{ i18n.t('itinerary.showPinsOnMap') }}</span>
                            @if (showActivityPinsOnMap()) {
                              <span class="rounded-full bg-[#f3f0ea] px-1.5 py-0.5 font-mono text-[8.5px] leading-none text-slate-600">
                                {{
                                  activeItineraryDayId()
                                    ? i18n.t('itinerary.modeDayPath')
                                    : i18n.t('itinerary.modeSpokes')
                                }}
                              </span>
                            }
                          </button>
                        }
                        @if (missingItineraryDayCount() > 0) {
                          <button
                            type="button"
                            (click)="generateMissingDays()"
                            class="cursor-pointer rounded-full border border-[#d95d39]/30 bg-[#d95d39]/10 px-2.5 py-1 text-[11px] font-semibold text-[#b84323] transition-colors hover:bg-[#d95d39] hover:text-white"
                          >
                            {{ i18n.t('itinerary.generateShort', {count: missingItineraryDayCount()}) }}
                          </button>
                        }
                        <button
                          type="button"
                          (click)="toggleAddItineraryDay()"
                          class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                        >
                          {{ i18n.t('itinerary.addDay') }}
                        </button>
                      </div>
                    </div>

                    @if (showAddItineraryDay()) {
                      <div class="mb-4 flex flex-col gap-2 rounded-2xl border border-slate-900/10 bg-white/80 p-3">
                        <div class="flex gap-2">
                          <input
                            type="date"
                            [attr.aria-label]="i18n.t('itinerary.dayDateAria')"
                            [ngModel]="newItineraryDate()"
                            (ngModelChange)="onItineraryDateChange($event)"
                            class="flex-1 rounded-xl border border-slate-900/15 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                          />
                          <button
                            type="button"
                            (click)="addItineraryDay()"
                            class="cursor-pointer rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d95d39]"
                          >
                            {{ i18n.t('common.add') }}
                          </button>
                          <button
                            type="button"
                            (click)="closeAddItineraryDay()"
                            class="cursor-pointer rounded-xl px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                          >
                            {{ i18n.t('common.cancel') }}
                          </button>
                        </div>
                        @if (itineraryError()) {
                          <p class="text-xs font-medium text-red-600">{{ itineraryError() }}</p>
                        }
                      </div>
                    }

                    <div class="flex flex-col gap-3" cdkDropListGroup>
                      @for (day of currentTrip.itinerary; track day.id) {
                        <div
                          class="overflow-hidden rounded-2xl border bg-white/80 transition-colors"
                          [class]="
                            activeItineraryDayId() === day.id
                              ? 'border-[#d95d39]/45 ring-1 ring-[#d95d39]/25'
                              : 'border-slate-900/8'
                          "
                        >
                          <div class="flex items-center justify-between gap-2 border-b border-slate-900/6 bg-[#f3f0ea]/70 px-4 py-2.5">
                            <button
                              type="button"
                              (click)="toggleActiveItineraryDay(day.id)"
                              class="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                              [title]="i18n.t('itinerary.highlightDayStopsTitle')"
                              [attr.aria-pressed]="activeItineraryDayId() === day.id"
                            >
                              <h3 class="truncate font-serif text-sm font-semibold text-slate-900">
                                {{ i18n.formatFullWeekdayDate(day.date) }}
                              </h3>
                              @if (activeItineraryDayId() === day.id) {
                                <span class="shrink-0 rounded-full bg-[#d95d39]/15 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#b84323]">
                                  {{ i18n.t('itinerary.showingStopsOnMap') }}
                                </span>
                              }
                            </button>
                            <div class="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                (click)="openAddActivity(day.id)"
                                class="min-h-9 cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold text-[#d95d39] transition-colors hover:bg-[#d95d39]/10"
                              >
                                {{ i18n.t('itinerary.addActivity') }}
                              </button>
                              <button
                                type="button"
                                (click)="removeItineraryDay(day.id)"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                                [title]="i18n.t('itinerary.removeDayTitle')"
                                [attr.aria-label]="i18n.t('itinerary.removeDayAria')"
                              >
                                <mat-icon class="block h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">
                                  delete
                                </mat-icon>
                              </button>
                            </div>
                          </div>

                          <div
                            class="flex min-h-[44px] flex-col gap-1 p-2.5"
                            cdkDropList
                            [cdkDropListData]="day.id"
                            (cdkDropListDropped)="dropActivity($event, day.id)"
                          >
                            @if (showAddActivityForDay() === day.id) {
                              <div class="mb-2 flex flex-col gap-2 rounded-xl border border-[#d95d39]/25 bg-[#d95d39]/6 p-2.5">
                                <div class="flex gap-2">
                                  <input
                                    type="time"
                                    [attr.aria-label]="i18n.t('itinerary.activityTimeAria')"
                                    [ngModel]="newActivityTime()"
                                    (ngModelChange)="newActivityTime.set($event)"
                                    class="w-28 rounded-lg border border-slate-900/15 bg-white px-2 py-1 font-mono text-xs focus:border-[#d95d39] focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    [attr.aria-label]="i18n.t('itinerary.activityTitleAria')"
                                    [ngModel]="newActivityTitle()"
                                    (ngModelChange)="newActivityTitle.set($event)"
                                    (keyup.enter)="addActivity(day.id)"
                                    [placeholder]="i18n.t('itinerary.activityTitlePlaceholder')"
                                    class="flex-1 rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                  />
                                </div>
                                <input
                                  type="text"
                                  [attr.aria-label]="i18n.t('itinerary.activityDescAria')"
                                  [ngModel]="newActivityDesc()"
                                  (ngModelChange)="newActivityDesc.set($event)"
                                  [placeholder]="i18n.t('itinerary.activityDescPlaceholder')"
                                  class="w-full rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                />
                                @if (sortedLocations().length > 0) {
                                  <select
                                    [attr.aria-label]="i18n.t('itinerary.linkStopAria')"
                                    [ngModel]="newActivityLocationId()"
                                    (ngModelChange)="newActivityLocationId.set($event)"
                                    class="w-full rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                  >
                                    <option value="">{{ i18n.t('itinerary.noLinkedStop') }}</option>
                                    @for (loc of sortedLocations(); track loc.id) {
                                      <option [value]="loc.id">{{ loc.name }}</option>
                                    }
                                  </select>
                                }
                                <!-- Optional Venue Pin Search -->
                                <div class="relative">
                                  @if (newActivityLat() !== null && newActivityLng() !== null) {
                                    <div class="flex items-center justify-between gap-2 rounded-lg border border-teal-600/20 bg-teal-500/8 px-2.5 py-1 text-[11px] text-teal-900">
                                      <span class="flex min-w-0 items-center gap-1 font-medium">
                                        <mat-icon class="h-[13px] w-[13px] shrink-0 text-[13px] text-teal-700">pin_drop</mat-icon>
                                        <span class="truncate">{{ newActivityPlaceName() || i18n.t('itinerary.showPinsOnMap') }}</span>
                                        <span class="shrink-0 font-mono text-[9.5px] text-teal-700/80">
                                          {{ newActivityLat()! | number: '1.3-3' }}, {{ newActivityLng()! | number: '1.3-3' }}
                                        </span>
                                      </span>
                                      <button
                                        type="button"
                                        (click)="clearNewActivityVenue()"
                                        [attr.aria-label]="i18n.t('itinerary.clearVenuePin')"
                                        class="cursor-pointer rounded p-0.5 text-teal-700 hover:bg-teal-600/15"
                                      >
                                        <mat-icon class="h-[13px] w-[13px] text-[13px]">close</mat-icon>
                                      </button>
                                    </div>
                                  } @else {
                                    <input
                                      type="text"
                                      [value]="newVenueQuery()"
                                      (input)="onNewVenueQueryInput($event)"
                                      [attr.aria-label]="i18n.t('itinerary.searchVenueAria')"
                                      [placeholder]="i18n.t('itinerary.searchVenuePlaceholder')"
                                      class="w-full rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 pr-7 text-xs focus:border-[#d95d39] focus:outline-none"
                                    />
                                    @if (isSearchingNewVenue()) {
                                      <mat-icon class="absolute top-1/2 right-2 h-[13px] w-[13px] -translate-y-1/2 animate-spin text-[13px] text-slate-400">
                                        refresh
                                      </mat-icon>
                                    }
                                    @if (newVenueResults().length > 0) {
                                      <div class="absolute top-full right-0 left-0 z-30 mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-900/12 bg-white shadow-lg">
                                        @for (res of newVenueResults(); track res.displayName + res.lat + res.lng) {
                                          <button
                                            type="button"
                                            (click)="selectNewActivityVenue(res)"
                                            class="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[11px] hover:bg-[#f3f0ea]"
                                          >
                                            <span class="truncate font-medium text-slate-800">{{ res.displayName }}</span>
                                            <span class="shrink-0 font-mono text-[9px] text-slate-400">
                                              {{ res.lat.toFixed(2) }}, {{ res.lng.toFixed(2) }}
                                            </span>
                                          </button>
                                        }
                                      </div>
                                    }
                                  }
                                </div>
                                <div class="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    (click)="showAddActivityForDay.set(null)"
                                    class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                                  >
                                    {{ i18n.t('common.cancel') }}
                                  </button>
                                  <button
                                    type="button"
                                    (click)="addActivity(day.id)"
                                    [disabled]="!newActivityTitle().trim()"
                                    class="min-h-9 cursor-pointer rounded-full bg-[#d95d39]/12 px-3.5 py-1.5 text-xs font-semibold text-[#b84323] hover:bg-[#d95d39] hover:text-white disabled:opacity-40"
                                  >
                                    {{ i18n.t('common.save') }}
                                  </button>
                                </div>
                              </div>
                            }

                            @for (activity of day.activities; track activity.id) {
                              @if (editingActivityKey() === day.id + ':' + activity.id) {
                                <div class="flex flex-col gap-2 rounded-xl border border-slate-900/15 bg-white p-2.5 shadow-sm">
                                  <div class="flex gap-2">
                                    <input
                                      type="time"
                                      [attr.aria-label]="i18n.t('itinerary.editActivityTimeAria')"
                                      [ngModel]="editActivityTime()"
                                      (ngModelChange)="editActivityTime.set($event)"
                                      class="w-28 rounded-lg border border-slate-900/15 px-2 py-1 font-mono text-xs focus:border-[#d95d39] focus:outline-none"
                                    />
                                    <input
                                      type="text"
                                      [attr.aria-label]="i18n.t('itinerary.editActivityTitleAria')"
                                      [ngModel]="editActivityTitle()"
                                      (ngModelChange)="editActivityTitle.set($event)"
                                      class="flex-1 rounded-lg border border-slate-900/15 px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    [attr.aria-label]="i18n.t('itinerary.editActivityDescAria')"
                                    [ngModel]="editActivityDesc()"
                                    (ngModelChange)="editActivityDesc.set($event)"
                                    [placeholder]="i18n.t('itinerary.editNotesPlaceholder')"
                                    class="w-full rounded-lg border border-slate-900/15 px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                  />
                                  @if (sortedLocations().length > 0) {
                                    <select
                                      [attr.aria-label]="i18n.t('itinerary.editLinkedStopAria')"
                                      [ngModel]="editActivityLocationId()"
                                      (ngModelChange)="editActivityLocationId.set($event)"
                                      class="w-full rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 text-xs focus:border-[#d95d39] focus:outline-none"
                                    >
                                      <option value="">{{ i18n.t('itinerary.noLinkedStop') }}</option>
                                      @for (loc of sortedLocations(); track loc.id) {
                                        <option [value]="loc.id">{{ loc.name }}</option>
                                      }
                                    </select>
                                  }
                                  <!-- Optional Venue Pin Search (Edit) -->
                                  <div class="relative">
                                    @if (editActivityLat() !== null && editActivityLng() !== null) {
                                      <div class="flex items-center justify-between gap-2 rounded-lg border border-teal-600/20 bg-teal-500/8 px-2.5 py-1 text-[11px] text-teal-900">
                                        <span class="flex min-w-0 items-center gap-1 font-medium">
                                          <mat-icon class="h-[13px] w-[13px] shrink-0 text-[13px] text-teal-700">pin_drop</mat-icon>
                                          <span class="truncate">{{ editActivityPlaceName() || i18n.t('itinerary.showPinsOnMap') }}</span>
                                          <span class="shrink-0 font-mono text-[9.5px] text-teal-700/80">
                                            {{ editActivityLat()! | number: '1.3-3' }}, {{ editActivityLng()! | number: '1.3-3' }}
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          (click)="clearEditActivityVenue()"
                                          [attr.aria-label]="i18n.t('itinerary.clearVenuePin')"
                                          class="cursor-pointer rounded p-0.5 text-teal-700 hover:bg-teal-600/15"
                                        >
                                          <mat-icon class="h-[13px] w-[13px] text-[13px]">close</mat-icon>
                                        </button>
                                      </div>
                                    } @else {
                                      <input
                                        type="text"
                                        [value]="editVenueQuery()"
                                        (input)="onEditVenueQueryInput($event)"
                                        [attr.aria-label]="i18n.t('itinerary.searchVenueAria')"
                                        [placeholder]="i18n.t('itinerary.searchVenuePlaceholder')"
                                        class="w-full rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 pr-7 text-xs focus:border-[#d95d39] focus:outline-none"
                                      />
                                      @if (isSearchingEditVenue()) {
                                        <mat-icon class="absolute top-1/2 right-2 h-[13px] w-[13px] -translate-y-1/2 animate-spin text-[13px] text-slate-400">
                                          refresh
                                        </mat-icon>
                                      }
                                      @if (editVenueResults().length > 0) {
                                        <div class="absolute top-full right-0 left-0 z-30 mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-900/12 bg-white shadow-lg">
                                          @for (res of editVenueResults(); track res.displayName + res.lat + res.lng) {
                                            <button
                                              type="button"
                                              (click)="selectEditActivityVenue(res)"
                                              class="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[11px] hover:bg-[#f3f0ea]"
                                            >
                                              <span class="truncate font-medium text-slate-800">{{ res.displayName }}</span>
                                              <span class="shrink-0 font-mono text-[9px] text-slate-400">
                                                {{ res.lat.toFixed(2) }}, {{ res.lng.toFixed(2) }}
                                              </span>
                                            </button>
                                          }
                                        </div>
                                      }
                                    }
                                  </div>
                                  <div class="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      (click)="editingActivityKey.set(null)"
                                      class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                                    >
                                      {{ i18n.t('common.cancel') }}
                                    </button>
                                    <button
                                      type="button"
                                      (click)="saveActivityEdit(day.id, activity.id)"
                                      [disabled]="!editActivityTitle().trim()"
                                      class="min-h-9 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d95d39] disabled:opacity-40"
                                    >
                                      {{ i18n.t('common.save') }}
                                    </button>
                                  </div>
                                </div>
                              } @else {
                                <div
                                  cdkDrag
                                  [cdkDragStartDelay]="{touch: 80, mouse: 0}"
                                  class="group flex items-start gap-1.5 rounded-xl p-1.5 transition-colors hover:bg-[#f3f0ea]/70 lg:gap-2 lg:p-2"
                                >
                                  <span
                                    cdkDragHandle
                                    class="touch-drag-handle flex h-9 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-300 hover:text-slate-500 active:cursor-grabbing lg:h-7 lg:w-5"
                                    [attr.aria-label]="i18n.t('itinerary.dragActivityAria', {title: activity.title})"
                                  >
                                    <mat-icon class="h-[16px] w-[16px] text-[16px]">
                                      drag_indicator
                                    </mat-icon>
                                  </span>
                                  <span class="mt-1.5 w-14 shrink-0 rounded-md bg-[#f3f0ea] px-1.5 py-0.5 text-center font-mono text-[10.5px] font-medium text-slate-600 lg:mt-0.5">
                                    {{ activity.time || '--:--' }}
                                  </span>
                                  <div class="min-w-0 flex-1">
                                    <p class="truncate text-sm font-medium text-slate-800">
                                      {{ activity.title }}
                                    </p>
                                    @if (activity.description) {
                                      <p class="mt-0.5 text-xs text-slate-500">
                                        {{ activity.description }}
                                      </p>
                                    }
                                    @if (activity.lat !== undefined && activity.lng !== undefined) {
                                      <button
                                        type="button"
                                        (click)="focusCoordinateOnMap(activity.lat, activity.lng)"
                                        [title]="i18n.t('itinerary.focusVenueTitle', {name: activity.placeName || activity.title})"
                                        class="mt-1.5 mr-1 inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-teal-600/20 bg-teal-500/8 px-2.5 py-1 text-[10px] font-medium text-teal-800 transition-colors hover:bg-teal-600/15 lg:mt-1 lg:min-h-0 lg:px-2 lg:py-0.5"
                                      >
                                        <mat-icon class="h-[11px] w-[11px] text-[11px] text-teal-700">pin_drop</mat-icon>
                                        <span class="max-w-[160px] truncate">{{ activity.placeName || activity.title }}</span>
                                      </button>
                                    }
                                    @if (getLinkedLocation(activity.locationId); as linkedLoc) {
                                      <button
                                        type="button"
                                        (click)="focusStopOnMap(linkedLoc)"
                                        [title]="i18n.t('details.focusStopTitle', {name: linkedLoc.name})"
                                        class="mt-1.5 inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-sm ring-1 ring-slate-900/8 transition-colors hover:text-[#d95d39] lg:mt-1 lg:min-h-0 lg:px-2 lg:py-0.5"
                                      >
                                        <mat-icon class="h-[11px] w-[11px] text-[11px] text-[#d95d39]">place</mat-icon>
                                        <span class="truncate max-w-[160px]">{{ linkedLoc.name }}</span>
                                      </button>
                                    }
                                  </div>
                                  <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                                    <button
                                      type="button"
                                      (click)="startEditActivity(day.id, activity)"
                                      class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                                      [attr.aria-label]="i18n.t('common.edit') + ' ' + activity.title"
                                    >
                                      <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
                                    </button>
                                    <button
                                      type="button"
                                      (click)="removeActivity(day.id, activity.id)"
                                      class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                                      [attr.aria-label]="i18n.t('dashboard.removeAria', {name: activity.title})"
                                    >
                                      <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
                                    </button>
                                  </div>
                                </div>
                              }
                            } @empty {
                              <p class="p-2 text-xs italic text-slate-400">
                                {{ i18n.t('itinerary.noActivities') }}
                              </p>
                            }
                          </div>
                        </div>
                      } @empty {
                        <div class="rounded-2xl border border-dashed border-slate-900/15 bg-white/50 py-10 text-center">
                          <mat-icon class="mb-2 h-8 w-8 text-[32px] text-slate-300">calendar_today</mat-icon>
                          <p class="text-xs italic text-slate-500">
                            {{ i18n.t('itinerary.noDays') }}
                          </p>
                          @if (missingItineraryDayCount() > 0) {
                            <button
                              type="button"
                              (click)="generateMissingDays()"
                              class="mt-3 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d95d39]"
                            >
                              {{ i18n.t('itinerary.generateFromDates', {count: missingItineraryDayCount()}) }}
                            </button>
                          }
                        </div>
                      }
                    </div>
                  }

                  @case ('packing') {
                    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">luggage</mat-icon>
                        {{ i18n.t('packing.heading') }}
                      </h2>
                      <div class="flex items-center gap-1.5">
                        @if (totalPackingCount() > 0) {
                          <span class="rounded-full bg-[#f3f0ea] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700">
                            {{ packedCount() }}/{{ totalPackingCount() }}
                          </span>
                        }
                        <button
                          type="button"
                          (click)="showPackingPresets.update(v => !v)"
                          class="cursor-pointer rounded-full border border-slate-900/12 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-[#f3f0ea]"
                        >
                          {{ i18n.t('packing.presetToggle') }}
                        </button>
                      </div>
                    </div>

                    @if (totalPackingCount() > 0) {
                      <div class="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/8">
                        <div
                          class="h-full rounded-full bg-emerald-600 transition-all duration-300"
                          [style.width.%]="packingProgress()"
                        ></div>
                      </div>

                      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex rounded-full border border-slate-900/8 bg-[#f3f0ea]/80 p-0.5">
                          <button
                            type="button"
                            (click)="packingFilter.set('all')"
                            class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[10.5px] font-semibold lg:min-h-0 lg:px-2.5 lg:py-1"
                            [class]="
                              packingFilter() === 'all'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            "
                          >
                            {{ i18n.t('common.all') }}
                          </button>
                          <button
                            type="button"
                            (click)="packingFilter.set('unpacked')"
                            class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[10.5px] font-semibold lg:min-h-0 lg:px-2.5 lg:py-1"
                            [class]="
                              packingFilter() === 'unpacked'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            "
                          >
                            {{ i18n.t('packing.filterToPack') }}
                          </button>
                          <button
                            type="button"
                            (click)="packingFilter.set('packed')"
                            class="min-h-9 cursor-pointer rounded-full px-3 py-1.5 text-[10.5px] font-semibold lg:min-h-0 lg:px-2.5 lg:py-1"
                            [class]="
                              packingFilter() === 'packed'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            "
                          >
                            {{ i18n.t('packing.filterPacked') }}
                          </button>
                        </div>

                        <div class="flex items-center gap-1 text-[10.5px] font-medium">
                          @if (packedCount() > 0) {
                            <button
                              type="button"
                              (click)="resetPackingList()"
                              class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900"
                            >
                              {{ i18n.t('packing.resetAll') }}
                            </button>
                            <button
                              type="button"
                              (click)="clearPackedItems()"
                              class="min-h-8 cursor-pointer rounded-full px-2.5 py-1 text-red-600 hover:bg-red-500/10"
                            >
                              {{ i18n.t('packing.clearPacked') }}
                            </button>
                          }
                        </div>
                      </div>
                    }

                    @if (showPackingPresets() || totalPackingCount() === 0) {
                      <div class="mb-3 flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-900/8 bg-[#f3f0ea]/60 p-2.5">
                        <span class="mr-1 font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                          {{ i18n.t('packing.quickFill') }}
                        </span>
                        @for (presetId of packingPresetIds; track presetId) {
                          <button
                            type="button"
                            (click)="applyPackingPreset(presetId)"
                            class="min-h-9 cursor-pointer rounded-full border border-slate-900/12 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 transition-colors hover:border-[#d95d39] hover:text-[#d95d39] lg:min-h-0 lg:px-2.5 lg:py-1"
                          >
                            {{ i18n.getPackingPresetLabel(presetId) }}
                          </button>
                        }
                      </div>
                    }

                    <div class="mb-4 flex gap-2">
                      <select
                        [attr.aria-label]="i18n.t('packing.categoryAria')"
                        [ngModel]="newPackingItemCategory()"
                        (ngModelChange)="newPackingItemCategory.set($event)"
                        class="w-28 rounded-xl border border-slate-900/15 bg-white px-2 py-1.5 text-xs font-medium focus:border-[#d95d39] focus:outline-none"
                      >
                        <option value="Essentials">{{ i18n.t('packingCat.Essentials') }}</option>
                        <option value="Clothing">{{ i18n.t('packingCat.Clothing') }}</option>
                        <option value="Toiletries">{{ i18n.t('packingCat.Toiletries') }}</option>
                        <option value="Electronics">{{ i18n.t('packingCat.Electronics') }}</option>
                        <option value="Other">{{ i18n.t('packingCat.Other') }}</option>
                      </select>
                      <input
                        type="text"
                        [attr.aria-label]="i18n.t('packing.itemNameAria')"
                        [ngModel]="newPackingItemName()"
                        (ngModelChange)="newPackingItemName.set($event)"
                        (keyup.enter)="addPackingItem()"
                        [placeholder]="i18n.t('packing.addPlaceholder')"
                        class="flex-1 rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 text-xs focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
                      />
                      <button
                        type="button"
                        (click)="addPackingItem()"
                        [disabled]="!newPackingItemName().trim()"
                        class="cursor-pointer rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#d95d39] disabled:opacity-40"
                      >
                        {{ i18n.t('common.add') }}
                      </button>
                    </div>

                    <div class="flex flex-col gap-1.5">
                      @for (item of filteredPackingItems(); track item.id) {
                        @if (editingPackingId() === item.id) {
                          <div class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-900/15 bg-white p-2.5 shadow-sm">
                            <select
                              [attr.aria-label]="i18n.t('packing.editCategoryAria')"
                              [ngModel]="editPackingCategory()"
                              (ngModelChange)="editPackingCategory.set($event)"
                              class="w-28 rounded-lg border border-slate-900/15 bg-white px-2 py-1 text-xs"
                            >
                              <option value="Essentials">{{ i18n.t('packingCat.Essentials') }}</option>
                              <option value="Clothing">{{ i18n.t('packingCat.Clothing') }}</option>
                              <option value="Toiletries">{{ i18n.t('packingCat.Toiletries') }}</option>
                              <option value="Electronics">{{ i18n.t('packingCat.Electronics') }}</option>
                              <option value="Other">{{ i18n.t('packingCat.Other') }}</option>
                            </select>
                            <input
                              type="text"
                              [attr.aria-label]="i18n.t('packing.editItemNameAria')"
                              [ngModel]="editPackingName()"
                              (ngModelChange)="editPackingName.set($event)"
                              (keyup.enter)="savePackingEdit(item.id)"
                              class="min-w-[120px] flex-1 rounded-lg border border-slate-900/15 px-2.5 py-1 text-xs"
                            />
                            <div class="flex gap-1">
                              <button
                                type="button"
                                (click)="editingPackingId.set(null)"
                                class="cursor-pointer px-2 py-1 text-xs text-slate-500"
                              >
                                {{ i18n.t('common.cancel') }}
                              </button>
                              <button
                                type="button"
                                (click)="savePackingEdit(item.id)"
                                [disabled]="!editPackingName().trim()"
                                class="cursor-pointer rounded-full bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
                              >
                                {{ i18n.t('common.save') }}
                              </button>
                            </div>
                          </div>
                        } @else {
                          <div class="group flex items-center justify-between rounded-xl border border-transparent bg-white/75 p-2.5 transition-colors hover:border-slate-900/10 hover:bg-white">
                            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1">
                              <input
                                type="checkbox"
                                [checked]="item.packed"
                                (change)="togglePackingItem(item.id)"
                                class="h-5 w-5 rounded border-slate-300 text-slate-900 focus:ring-[#d95d39] lg:h-4 lg:w-4"
                              />
                              <div class="flex min-w-0 flex-col">
                                <span
                                  class="truncate text-sm font-medium"
                                  [class]="
                                    item.packed
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-800'
                                  "
                                >
                                  {{ item.name }}
                                </span>
                                <span class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                                  {{ i18n.getPackingCategoryLabel(item.category) }}
                                </span>
                              </div>
                            </label>
                            <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                              <button
                                type="button"
                                (click)="startEditPacking(item)"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                                [attr.aria-label]="i18n.t('common.edit') + ' ' + item.name"
                              >
                                <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
                              </button>
                              <button
                                type="button"
                                (click)="removePackingItem(item.id)"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                                [attr.aria-label]="i18n.t('dashboard.removeAria', {name: item.name})"
                              >
                                <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
                              </button>
                            </div>
                          </div>
                        }
                      } @empty {
                        <p class="py-6 text-center text-xs italic text-slate-500">
                          {{ i18n.t('packing.noMatchingItems') }}
                        </p>
                      }
                    </div>
                  }

                  @case ('budget') {
                    <div class="mb-4 flex items-center justify-between gap-2">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">
                          account_balance_wallet
                        </mat-icon>
                        {{ i18n.t('budget.heading') }}
                      </h2>
                      <button
                        type="button"
                        (click)="openAddExpense()"
                        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                      >
                        {{ i18n.t('budget.addExpense') }}
                      </button>
                    </div>

                    <div class="mb-5 rounded-2xl border border-slate-900/8 bg-white/80 p-4">
                      <!-- Currency & Travelers Controls -->
                      <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/6 pb-3">
                        <select
                          [attr.aria-label]="i18n.t('budget.currencyAria')"
                          [ngModel]="homeCurrency()"
                          (ngModelChange)="onTripCurrencyChange($event)"
                          class="cursor-pointer rounded-full border border-slate-900/12 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 focus:border-[#d95d39] focus:outline-none"
                        >
                          @for (code of supportedCurrencies; track code) {
                            <option [value]="code">{{ code }}</option>
                          }
                        </select>

                        <div
                          class="flex items-center gap-1 rounded-full border border-slate-900/10 bg-[#f3f0ea]/70 p-0.5"
                          [attr.aria-label]="i18n.t('budget.travelersLabel')"
                        >
                          <button
                            type="button"
                            (click)="stepTravelers(-1)"
                            [disabled]="travelersCount() <= 1"
                            class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-slate-700 shadow-sm transition-colors hover:text-[#d95d39] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 lg:h-7 lg:w-7"
                            [attr.aria-label]="i18n.t('budget.decreaseTravelersAria')"
                          >
                            <mat-icon class="h-[15px] w-[15px] text-[15px] lg:h-[13px] lg:w-[13px] lg:text-[13px]">remove</mat-icon>
                          </button>
                          <span class="px-1.5 font-mono text-[10.5px] font-semibold text-slate-700">
                            {{
                              travelersCount() === 1
                                ? i18n.t('budget.travelerOne')
                                : i18n.t('budget.travelerMany', {count: travelersCount()})
                            }}
                          </span>
                          <button
                            type="button"
                            (click)="stepTravelers(1)"
                            [disabled]="travelersCount() >= 99"
                            class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-slate-700 shadow-sm transition-colors hover:text-[#d95d39] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 lg:h-7 lg:w-7"
                            [attr.aria-label]="i18n.t('budget.increaseTravelersAria')"
                          >
                            <mat-icon class="h-[15px] w-[15px] text-[15px] lg:h-[13px] lg:w-[13px] lg:text-[13px]">add</mat-icon>
                          </button>
                        </div>
                      </div>

                      <div class="mb-2.5 flex items-end justify-between gap-2">
                        <div>
                          <p class="mb-1 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
                            {{ i18n.t('budget.totalSpent') }}
                          </p>
                          <p class="font-mono text-2xl font-semibold tabular-nums text-slate-900">
                            {{ i18n.formatCurrency(totalSpent(), homeCurrency()) }}
                          </p>
                        </div>
                        <div class="text-right">
                          <p class="mb-1 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-500">
                            {{ i18n.t('budget.budget') }}
                          </p>
                          @if (showEditBudget()) {
                            <div class="flex items-center gap-1">
                              <span class="font-mono text-xs text-slate-500">
                                {{ i18n.getCurrencySymbol(homeCurrency()) }}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                [attr.aria-label]="i18n.t('budget.totalBudgetAria')"
                                [ngModel]="newBudgetTotal()"
                                (ngModelChange)="newBudgetTotal.set(+$event || 0)"
                                (keyup.enter)="saveBudgetTotal()"
                                class="w-24 rounded-lg border border-slate-900/15 bg-white px-2 py-0.5 font-mono text-xs focus:border-[#d95d39] focus:outline-none"
                              />
                              <button
                                type="button"
                                (click)="saveBudgetTotal()"
                                class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#d95d39] hover:bg-[#d95d39]/10"
                                [attr.aria-label]="i18n.t('budget.saveBudgetAria')"
                              >
                                <mat-icon class="h-[18px] w-[18px] text-[18px]">check</mat-icon>
                              </button>
                            </div>
                          } @else {
                            <button
                              type="button"
                              (click)="startEditBudget()"
                              class="group inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 hover:bg-[#f3f0ea]"
                              [attr.aria-label]="i18n.t('budget.editBudgetAria')"
                            >
                              <span class="font-mono text-sm font-medium text-slate-700">
                                {{ i18n.formatCurrency(currentTrip.budget?.total || 0, homeCurrency()) }}
                              </span>
                              <mat-icon class="h-[13px] w-[13px] text-[13px] text-slate-400 opacity-100 transition-opacity group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                                edit
                              </mat-icon>
                            </button>
                          }
                        </div>
                      </div>

                      <div class="h-2 w-full overflow-hidden rounded-full bg-slate-900/8">
                        <div
                          class="h-full rounded-full transition-all duration-500"
                          [style.width.%]="budgetProgress()"
                          [class]="
                            budgetProgress() < 80
                              ? 'bg-emerald-600'
                              : budgetProgress() < 100
                                ? 'bg-amber-500'
                                : 'bg-red-500'
                          "
                        ></div>
                      </div>

                      @if ((currentTrip.budget?.total || 0) > 0) {
                        <div class="mt-2.5 flex justify-end">
                          <span
                            class="inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold"
                            [class]="
                              budgetRemaining() >= 0
                                ? 'bg-emerald-500/12 text-emerald-800'
                                : 'bg-red-500/12 text-red-700'
                            "
                          >
                            @if (budgetRemaining() >= 0) {
                              {{ i18n.t('budget.remaining', {amount: i18n.formatCurrency(budgetRemaining(), homeCurrency())}) }}
                            } @else {
                              {{ i18n.t('budget.overBudget', {amount: i18n.formatCurrency(-budgetRemaining(), homeCurrency())}) }}
                            }
                          </span>
                        </div>
                      }

                      <!-- Cost Analytics Strip -->
                      @if (perDaySpent() !== null || perPersonSpent() !== null) {
                        <div class="mt-3 grid grid-cols-2 gap-2 border-t border-slate-900/6 pt-3">
                          @if (perDaySpent(); as perDay) {
                            <div class="rounded-xl bg-[#f3f0ea]/70 px-3 py-2">
                              <p class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                                {{ i18n.t('budget.perDay') }}
                              </p>
                              <p class="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                                {{ i18n.formatCurrency(perDay, homeCurrency()) }}
                              </p>
                            </div>
                          }
                          @if (perPersonSpent(); as perPerson) {
                            <div class="rounded-xl bg-[#f3f0ea]/70 px-3 py-2">
                              <p class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                                {{ i18n.t('budget.perPerson') }}
                              </p>
                              <p class="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                                {{ i18n.formatCurrency(perPerson, homeCurrency()) }}
                              </p>
                            </div>
                          }
                        </div>
                      }
                    </div>

                    @if (expensesByCategory().length > 0) {
                      <div class="mb-5 flex flex-col items-center justify-center gap-6 rounded-2xl border border-slate-900/8 bg-white/80 p-4 sm:flex-row">
                        <div class="relative h-[160px] w-[160px] shrink-0">
                          <svg
                            width="160"
                            height="160"
                            viewBox="-80 -80 160 160"
                            class="h-full w-full"
                          >
                            @for (slice of pieChartData(); track slice.category) {
                              <path
                                [attr.d]="slice.path"
                                [attr.fill]="slice.color"
                                class="cursor-pointer transition-opacity hover:opacity-80"
                              >
                                <title>
                                  {{ i18n.getExpenseCategoryLabel(slice.category) }}: {{ i18n.formatCurrency(slice.amount, homeCurrency()) }}
                                </title>
                              </path>
                            }
                          </svg>
                          <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span class="font-mono text-lg font-semibold leading-none text-slate-900">
                              {{ (currentTrip.budget?.total || 0) > 0 ? (budgetProgress() | number: '1.0-0') + '%' : i18n.t('budget.totalLabel') }}
                            </span>
                            <span class="mt-1 font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                              {{
                                (currentTrip.budget?.total || 0) > 0
                                  ? i18n.t('budget.spentLabel')
                                  : i18n.formatCurrency(totalSpent(), homeCurrency(), true)
                              }}
                            </span>
                          </div>
                        </div>

                        <div class="flex w-full flex-col gap-2 sm:w-auto">
                          @for (item of expensesByCategory(); track item.category) {
                            <div class="flex items-center justify-between gap-4 text-xs">
                              <div class="flex items-center gap-2">
                                <span
                                  class="h-2.5 w-2.5 shrink-0 rounded-full"
                                  [style.background-color]="item.color"
                                ></span>
                                <span class="font-medium text-slate-700">
                                  {{ i18n.getExpenseCategoryLabel(item.category) }}
                                </span>
                              </div>
                              <span class="font-mono font-semibold text-slate-900">
                                {{ i18n.formatCurrency(item.amount, homeCurrency()) }}
                              </span>
                            </div>
                          }
                        </div>
                      </div>
                    }

                    @if (showAddExpense()) {
                      <div class="mb-4 flex flex-col gap-2 rounded-2xl border border-slate-900/10 bg-white/85 p-3">
                        <div class="flex gap-2">
                          <div class="relative w-28">
                            <span class="pointer-events-none absolute top-1.5 left-2 font-mono text-xs text-slate-500">
                              {{ i18n.getCurrencySymbol(newExpenseCurrency()) }}
                            </span>
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              [attr.aria-label]="i18n.t('budget.expenseAmountAria')"
                              [ngModel]="newExpenseAmount()"
                              (ngModelChange)="newExpenseAmount.set($event === '' || $event === null ? null : +$event)"
                              placeholder="0.00"
                              class="w-full rounded-xl border border-slate-900/15 bg-white py-1.5 pr-2 pl-6 font-mono text-xs focus:border-[#d95d39] focus:outline-none"
                            />
                          </div>
                          <select
                            [attr.aria-label]="i18n.t('budget.expenseCurrencyAria')"
                            [ngModel]="newExpenseCurrency()"
                            (ngModelChange)="onNewExpenseCurrencyChange($event)"
                            class="w-20 shrink-0 rounded-xl border border-slate-900/15 bg-white px-2 py-1.5 font-mono text-xs font-semibold focus:border-[#d95d39] focus:outline-none"
                          >
                            @for (code of supportedCurrencies; track code) {
                              <option [value]="code">{{ code }}</option>
                            }
                          </select>
                          <select
                            [attr.aria-label]="i18n.t('budget.expenseCategoryAria')"
                            [ngModel]="newExpenseCategory()"
                            (ngModelChange)="newExpenseCategory.set($event)"
                            class="min-w-0 flex-1 rounded-xl border border-slate-900/15 bg-white px-2 py-1.5 text-xs font-medium focus:border-[#d95d39] focus:outline-none"
                          >
                            <option value="Transport">{{ i18n.t('expenseCat.Transport') }}</option>
                            <option value="Accommodation">{{ i18n.t('expenseCat.Accommodation') }}</option>
                            <option value="Food">{{ i18n.t('expenseCat.Food') }}</option>
                            <option value="Activities">{{ i18n.t('expenseCat.Activities') }}</option>
                            <option value="Other">{{ i18n.t('expenseCat.Other') }}</option>
                          </select>
                        </div>

                        @if (newExpenseCurrency() !== homeCurrency()) {
                          <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d95d39]/20 bg-[#d95d39]/6 px-2.5 py-2 text-[11px]">
                            <div class="flex items-center gap-1.5">
                              <span class="font-mono text-slate-600">
                                {{ i18n.t('budget.ratePrefix', {from: newExpenseCurrency()}) }}
                              </span>
                              <input
                                type="number"
                                min="0.000001"
                                step="any"
                                [attr.aria-label]="i18n.t('budget.exchangeRateAria')"
                                [ngModel]="newExpenseRate()"
                                (ngModelChange)="onNewExpenseRateManualChange($event)"
                                class="w-24 rounded-lg border border-slate-900/15 bg-white px-2 py-0.5 font-mono text-[11px] focus:border-[#d95d39] focus:outline-none"
                              />
                              <span class="font-mono font-semibold text-slate-700">{{ homeCurrency() }}</span>
                              @if (isLoadingNewRate()) {
                                <mat-icon class="h-[13px] w-[13px] animate-spin text-[13px] text-slate-400">
                                  refresh
                                </mat-icon>
                              } @else if (newRateSource(); as src) {
                                <span
                                  class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold"
                                  [class]="
                                    src === 'live'
                                      ? 'bg-emerald-500/15 text-emerald-800'
                                      : src === 'cache'
                                        ? 'bg-slate-900/8 text-slate-600'
                                        : 'bg-amber-500/15 text-amber-800'
                                  "
                                >
                                  {{ getRateSourceLabel(src) }}
                                </span>
                              }
                            </div>
                            @if (newExpenseConvertedPreview(); as preview) {
                              <span class="font-mono font-semibold text-[#b84323]">
                                {{ i18n.t('budget.convertedPreview', {amount: i18n.formatCurrency(preview, homeCurrency())}) }}
                              </span>
                            }
                          </div>
                        }

                        <input
                          type="text"
                          [attr.aria-label]="i18n.t('budget.expenseDescAria')"
                          [ngModel]="newExpenseDesc()"
                          (ngModelChange)="newExpenseDesc.set($event)"
                          (keyup.enter)="addExpense()"
                          [placeholder]="i18n.t('budget.expenseDescPlaceholder')"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 text-xs focus:border-[#d95d39] focus:outline-none"
                        />
                        <div class="mt-1 flex justify-end gap-2">
                          <button
                            type="button"
                            (click)="closeAddExpense()"
                            class="cursor-pointer px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                          >
                            {{ i18n.t('common.cancel') }}
                          </button>
                          <button
                            type="button"
                            (click)="addExpense()"
                            [disabled]="!canAddExpense()"
                            class="cursor-pointer rounded-xl bg-slate-900 px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#d95d39] disabled:opacity-40"
                          >
                            {{ i18n.t('common.save') }}
                          </button>
                        </div>
                      </div>
                    }

                    <div class="flex flex-col gap-1.5">
                      @for (expense of currentTrip.budget?.expenses; track expense.id) {
                        @if (editingExpenseId() === expense.id) {
                          <div class="flex flex-col gap-2 rounded-xl border border-slate-900/15 bg-white p-2.5 shadow-sm">
                            <div class="flex gap-2">
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                [attr.aria-label]="i18n.t('budget.editAmountAria')"
                                [ngModel]="editExpenseAmount()"
                                (ngModelChange)="editExpenseAmount.set($event === '' || $event === null ? null : +$event)"
                                class="w-24 rounded-lg border border-slate-900/15 px-2 py-1 font-mono text-xs"
                              />
                              <select
                                [attr.aria-label]="i18n.t('budget.expenseCurrencyAria')"
                                [ngModel]="editExpenseCurrency()"
                                (ngModelChange)="onEditExpenseCurrencyChange($event)"
                                class="w-20 shrink-0 rounded-lg border border-slate-900/15 bg-white px-2 py-1 font-mono text-xs font-semibold"
                              >
                                @for (code of supportedCurrencies; track code) {
                                  <option [value]="code">{{ code }}</option>
                                }
                              </select>
                              <select
                                [attr.aria-label]="i18n.t('budget.editCategoryAria')"
                                [ngModel]="editExpenseCategory()"
                                (ngModelChange)="editExpenseCategory.set($event)"
                                class="min-w-0 flex-1 rounded-lg border border-slate-900/15 bg-white px-2 py-1 text-xs"
                              >
                                <option value="Transport">{{ i18n.t('expenseCat.Transport') }}</option>
                                <option value="Accommodation">{{ i18n.t('expenseCat.Accommodation') }}</option>
                                <option value="Food">{{ i18n.t('expenseCat.Food') }}</option>
                                <option value="Activities">{{ i18n.t('expenseCat.Activities') }}</option>
                                <option value="Other">{{ i18n.t('expenseCat.Other') }}</option>
                              </select>
                            </div>

                            @if (editExpenseCurrency() !== homeCurrency()) {
                              <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d95d39]/20 bg-[#d95d39]/6 px-2.5 py-1.5 text-[11px]">
                                <div class="flex items-center gap-1.5">
                                  <span class="font-mono text-slate-600">
                                    {{ i18n.t('budget.ratePrefix', {from: editExpenseCurrency()}) }}
                                  </span>
                                  <input
                                    type="number"
                                    min="0.000001"
                                    step="any"
                                    [attr.aria-label]="i18n.t('budget.exchangeRateAria')"
                                    [ngModel]="editExpenseRate()"
                                    (ngModelChange)="onEditExpenseRateManualChange($event)"
                                    class="w-24 rounded-lg border border-slate-900/15 bg-white px-2 py-0.5 font-mono text-[11px]"
                                  />
                                  <span class="font-mono font-semibold text-slate-700">{{ homeCurrency() }}</span>
                                  @if (isLoadingEditRate()) {
                                    <mat-icon class="h-[13px] w-[13px] animate-spin text-[13px] text-slate-400">
                                      refresh
                                    </mat-icon>
                                  } @else if (editRateSource(); as src) {
                                    <span
                                      class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold"
                                      [class]="
                                        src === 'live'
                                          ? 'bg-emerald-500/15 text-emerald-800'
                                          : src === 'cache'
                                            ? 'bg-slate-900/8 text-slate-600'
                                            : 'bg-amber-500/15 text-amber-800'
                                      "
                                    >
                                      {{ getRateSourceLabel(src) }}
                                    </span>
                                  }
                                </div>
                                @if (editExpenseConvertedPreview(); as preview) {
                                  <span class="font-mono font-semibold text-[#b84323]">
                                    {{ i18n.t('budget.convertedPreview', {amount: i18n.formatCurrency(preview, homeCurrency())}) }}
                                  </span>
                                }
                              </div>
                            }

                            <input
                              type="text"
                              [attr.aria-label]="i18n.t('budget.editDescAria')"
                              [ngModel]="editExpenseDesc()"
                              (ngModelChange)="editExpenseDesc.set($event)"
                              class="w-full rounded-lg border border-slate-900/15 px-2.5 py-1 text-xs"
                            />
                            <div class="flex justify-end gap-2">
                              <button
                                type="button"
                                (click)="cancelEditExpense()"
                                class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                              >
                                {{ i18n.t('common.cancel') }}
                              </button>
                              <button
                                type="button"
                                (click)="saveExpenseEdit(expense.id)"
                                [disabled]="!canSaveExpenseEdit()"
                                class="min-h-9 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                              >
                                {{ i18n.t('common.save') }}
                              </button>
                            </div>
                          </div>
                        } @else {
                          <div class="group flex items-center justify-between rounded-xl border border-transparent bg-white/75 p-2.5 transition-colors hover:border-slate-900/10 hover:bg-white">
                            <div class="flex min-w-0 flex-1 flex-col">
                              <span class="truncate text-sm font-medium text-slate-800">
                                {{ expense.description }}
                              </span>
                              <span class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                                {{ i18n.getExpenseCategoryLabel(expense.category) }} · {{ i18n.formatMonthDay(expense.date) }}
                              </span>
                            </div>
                            <div class="flex shrink-0 items-center gap-1.5">
                              <div class="text-right">
                                <span class="block font-mono text-sm font-semibold text-slate-900">
                                  {{ i18n.formatCurrency(getHomeAmount(expense), homeCurrency()) }}
                                </span>
                                @if (isForeignExpense(expense)) {
                                  <span class="block font-mono text-[9.5px] text-slate-500">
                                    {{ i18n.formatCurrency(expense.amount, expense.currency!) }}
                                    @if (expense.exchangeRate; as r) {
                                      · {{ i18n.t('budget.rateAt', {rate: r}) }}
                                    }
                                  </span>
                                }
                              </div>
                              <div class="flex items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                                <button
                                  type="button"
                                  (click)="startEditExpense(expense)"
                                  class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                                  [attr.aria-label]="i18n.t('common.edit') + ' ' + expense.description"
                                >
                                  <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
                                </button>
                                <button
                                  type="button"
                                  (click)="removeExpense(expense.id)"
                                  class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                                  [attr.aria-label]="i18n.t('dashboard.removeAria', {name: expense.description})"
                                >
                                  <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
                                </button>
                              </div>
                            </div>
                          </div>
                        }
                      } @empty {
                        <p class="py-6 text-center text-xs italic text-slate-500">
                          {{ i18n.t('budget.noExpenses') }}
                        </p>
                      }
                    </div>
                  }

                  @case ('documents') {
                    <div class="mb-4 flex items-center justify-between">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">folder_open</mat-icon>
                        {{ i18n.t('docs.heading') }}
                      </h2>
                      <button
                        type="button"
                        (click)="showAddDocument.set(true)"
                        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                      >
                        {{ i18n.t('docs.addDoc') }}
                      </button>
                    </div>

                    @if (showAddDocument()) {
                      <div class="mb-4 flex flex-col gap-2 rounded-2xl border border-slate-900/10 bg-white/85 p-3">
                        <select
                          [attr.aria-label]="i18n.t('docs.typeAria')"
                          [ngModel]="newDocType()"
                          (ngModelChange)="newDocType.set($event)"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-[#d95d39] focus:outline-none"
                        >
                          <option value="Flight">{{ i18n.t('docType.Flight') }}</option>
                          <option value="Train">{{ i18n.t('docType.Train') }}</option>
                          <option value="Hotel">{{ i18n.t('docType.Hotel') }}</option>
                          <option value="Car Rental">{{ i18n.t('docType.Car Rental') }}</option>
                          <option value="Tour">{{ i18n.t('docType.Tour') }}</option>
                          <option value="Visa">{{ i18n.t('docType.Visa') }}</option>
                          <option value="Insurance">{{ i18n.t('docType.Insurance') }}</option>
                          <option value="Other">{{ i18n.t('docType.Other') }}</option>
                        </select>
                        <input
                          type="text"
                          [attr.aria-label]="i18n.t('docs.titleAria')"
                          [ngModel]="newDocTitle()"
                          (ngModelChange)="newDocTitle.set($event)"
                          [placeholder]="i18n.t('docs.titlePlaceholder')"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 text-xs focus:border-[#d95d39] focus:outline-none"
                        />
                        <input
                          type="text"
                          [attr.aria-label]="i18n.t('docs.refAria')"
                          [ngModel]="newDocRef()"
                          (ngModelChange)="newDocRef.set($event)"
                          [placeholder]="i18n.t('docs.refPlaceholder')"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 font-mono text-xs focus:border-[#d95d39] focus:outline-none"
                        />
                        <input
                          type="url"
                          [attr.aria-label]="i18n.t('docs.urlAria')"
                          [ngModel]="newDocUrl()"
                          (ngModelChange)="newDocUrl.set($event)"
                          [placeholder]="i18n.t('docs.urlPlaceholder')"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 text-xs focus:border-[#d95d39] focus:outline-none"
                        />
                        <input
                          type="text"
                          [attr.aria-label]="i18n.t('docs.notesAria')"
                          [ngModel]="newDocNotes()"
                          (ngModelChange)="newDocNotes.set($event)"
                          (keyup.enter)="addDocument()"
                          [placeholder]="i18n.t('docs.notesPlaceholder')"
                          class="w-full rounded-xl border border-slate-900/15 bg-white px-3 py-1.5 text-xs focus:border-[#d95d39] focus:outline-none"
                        />
                        <!-- Attachment Picker -->
                        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-900/15 bg-[#f6f4ef]/60 px-3 py-2">
                          <input
                            #newDocFileInput
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            class="hidden"
                            (change)="onNewDocFileSelected($event)"
                          />
                          @if (newDocFile(); as file) {
                            <div class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-700">
                              <mat-icon class="h-[15px] w-[15px] shrink-0 text-[15px] text-[#d95d39]">
                                {{ file.type === 'application/pdf' ? 'picture_as_pdf' : 'image' }}
                              </mat-icon>
                              <span class="truncate">{{ file.name }}</span>
                              <span class="shrink-0 font-mono text-[9.5px] text-slate-400">
                                {{ formatMediaSize(file.size) }}
                              </span>
                            </div>
                            <button
                              type="button"
                              (click)="newDocFile.set(null); newDocFileError.set('')"
                              class="cursor-pointer text-[11px] font-medium text-red-600 hover:underline"
                            >
                              {{ i18n.t('docs.removeFile') }}
                            </button>
                          } @else {
                            <button
                              type="button"
                              (click)="newDocFileInput.click()"
                              class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 hover:text-[#d95d39]"
                            >
                              <mat-icon class="h-[16px] w-[16px] text-[16px]">attach_file</mat-icon>
                              <span>{{ i18n.t('docs.attachFile') }}</span>
                            </button>
                            <span class="font-mono text-[9.5px] text-slate-400">
                              {{ i18n.t('docs.attachmentHint') }}
                            </span>
                          }
                        </div>
                        @if (newDocFileError()) {
                          <p class="rounded-lg bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-700">
                            {{ newDocFileError() }}
                          </p>
                        }
                        <div class="mt-1 flex justify-end gap-2">
                          <button
                            type="button"
                            (click)="cancelAddDocument()"
                            class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                          >
                            {{ i18n.t('common.cancel') }}
                          </button>
                          <button
                            type="button"
                            (click)="addDocument()"
                            [disabled]="!newDocTitle().trim() || isSavingDoc()"
                            class="min-h-9 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d95d39] disabled:opacity-40"
                          >
                            {{ i18n.t('common.save') }}
                          </button>
                        </div>
                      </div>
                    }

                    <div class="flex flex-col gap-2.5">
                      @for (doc of currentTrip.documents; track doc.id) {
                        @if (editingDocId() === doc.id) {
                          <div class="flex flex-col gap-2 rounded-2xl border border-slate-900/15 bg-white p-3 shadow-sm">
                            <select
                              [attr.aria-label]="i18n.t('docs.editTypeAria')"
                              [ngModel]="editDocType()"
                              (ngModelChange)="editDocType.set($event)"
                              class="w-full rounded-xl border border-slate-900/15 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="Flight">{{ i18n.t('docType.Flight') }}</option>
                              <option value="Train">{{ i18n.t('docType.Train') }}</option>
                              <option value="Hotel">{{ i18n.t('docType.Hotel') }}</option>
                              <option value="Car Rental">{{ i18n.t('docType.Car Rental') }}</option>
                              <option value="Tour">{{ i18n.t('docType.Tour') }}</option>
                              <option value="Visa">{{ i18n.t('docType.Visa') }}</option>
                              <option value="Insurance">{{ i18n.t('docType.Insurance') }}</option>
                              <option value="Other">{{ i18n.t('docType.Other') }}</option>
                            </select>
                            <input
                              type="text"
                              [attr.aria-label]="i18n.t('docs.editTitleAria')"
                              [ngModel]="editDocTitle()"
                              (ngModelChange)="editDocTitle.set($event)"
                              class="w-full rounded-xl border border-slate-900/15 px-3 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              [attr.aria-label]="i18n.t('docs.editRefAria')"
                              [ngModel]="editDocRef()"
                              (ngModelChange)="editDocRef.set($event)"
                              [placeholder]="i18n.t('docs.editRefPlaceholder')"
                              class="w-full rounded-xl border border-slate-900/15 px-3 py-1.5 font-mono text-xs"
                            />
                            <input
                              type="url"
                              [attr.aria-label]="i18n.t('docs.editUrlAria')"
                              [ngModel]="editDocUrl()"
                              (ngModelChange)="editDocUrl.set($event)"
                              [placeholder]="i18n.t('docs.editUrlPlaceholder')"
                              class="w-full rounded-xl border border-slate-900/15 px-3 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              [attr.aria-label]="i18n.t('docs.editNotesAria')"
                              [ngModel]="editDocNotes()"
                              (ngModelChange)="editDocNotes.set($event)"
                              [placeholder]="i18n.t('docs.editNotesPlaceholder')"
                              class="w-full rounded-xl border border-slate-900/15 px-3 py-1.5 text-xs"
                            />
                            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-900/15 bg-[#f6f4ef]/60 px-3 py-2">
                              <input
                                #editDocFileInput
                                type="file"
                                accept="application/pdf,image/jpeg,image/png,image/webp"
                                class="hidden"
                                (change)="onEditDocFileSelected($event)"
                              />
                              @if (editDocNewFile(); as file) {
                                <div class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-700">
                                  <mat-icon class="h-[15px] w-[15px] shrink-0 text-[15px] text-[#d95d39]">
                                    {{ file.type === 'application/pdf' ? 'picture_as_pdf' : 'image' }}
                                  </mat-icon>
                                  <span class="truncate">{{ file.name }}</span>
                                  <span class="shrink-0 font-mono text-[9.5px] text-slate-400">
                                    {{ formatMediaSize(file.size) }}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  (click)="removeEditDocAttachment()"
                                  class="min-h-9 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/10"
                                >
                                  {{ i18n.t('docs.removeFile') }}
                                </button>
                              } @else if (editDocMediaId()) {
                                <div class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-700">
                                  <mat-icon class="h-[15px] w-[15px] shrink-0 text-[15px] text-teal-700">
                                    {{ editDocMimeType() === 'application/pdf' ? 'picture_as_pdf' : 'image' }}
                                  </mat-icon>
                                  <span class="truncate">{{ editDocFileName() || i18n.t('photos.offlineBadge') }}</span>
                                  @if (editDocSizeBytes(); as sz) {
                                    <span class="shrink-0 font-mono text-[9.5px] text-slate-400">
                                      {{ formatMediaSize(sz) }}
                                    </span>
                                  }
                                </div>
                                <div class="flex items-center gap-1">
                                  <button
                                    type="button"
                                    (click)="editDocFileInput.click()"
                                    class="min-h-9 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-900/5 hover:text-[#d95d39]"
                                  >
                                    {{ i18n.t('docs.replaceFile') }}
                                  </button>
                                  <button
                                    type="button"
                                    (click)="removeEditDocAttachment()"
                                    class="min-h-9 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/10"
                                  >
                                    {{ i18n.t('docs.removeFile') }}
                                  </button>
                                </div>
                              } @else {
                                <button
                                  type="button"
                                  (click)="editDocFileInput.click()"
                                  class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 hover:text-[#d95d39]"
                                >
                                  <mat-icon class="h-[16px] w-[16px] text-[16px]">attach_file</mat-icon>
                                  <span>{{ i18n.t('docs.attachFile') }}</span>
                                </button>
                                <span class="font-mono text-[9.5px] text-slate-400">
                                  {{ i18n.t('docs.attachmentHint') }}
                                </span>
                              }
                            </div>
                            @if (editDocFileError()) {
                              <p class="rounded-lg bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-700">
                                {{ editDocFileError() }}
                              </p>
                            }
                            <div class="flex justify-end gap-2">
                              <button
                                type="button"
                                (click)="cancelEditDocument()"
                                class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-900/5 hover:text-slate-800"
                              >
                                {{ i18n.t('common.cancel') }}
                              </button>
                              <button
                                type="button"
                                (click)="saveDocumentEdit(doc.id)"
                                [disabled]="!editDocTitle().trim() || isSavingDoc()"
                                class="min-h-9 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                              >
                                {{ i18n.t('common.save') }}
                              </button>
                            </div>
                          </div>
                        } @else {
                          <div class="group relative flex items-start gap-3 overflow-hidden rounded-2xl border border-slate-900/10 bg-white/85 p-3.5 shadow-sm transition-colors hover:border-slate-900/20">
                            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ea] text-slate-800">
                              <mat-icon class="h-[20px] w-[20px] text-[20px]">
                                {{ getDocumentIcon(doc.type) }}
                              </mat-icon>
                            </div>
                            <div class="min-w-0 flex-1">
                              <div class="flex items-start justify-between gap-2">
                                <p class="truncate text-sm font-semibold text-slate-900">
                                  {{ doc.title }}
                                </p>
                                <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                                  <button
                                    type="button"
                                    (click)="startEditDocument(doc)"
                                    class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                                    [attr.aria-label]="i18n.t('common.edit') + ' ' + doc.title"
                                  >
                                    <mat-icon class="h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">edit</mat-icon>
                                  </button>
                                  <button
                                    type="button"
                                    (click)="removeDocument(doc.id)"
                                    class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                                    [attr.aria-label]="i18n.t('dashboard.removeAria', {name: doc.title})"
                                  >
                                    <mat-icon class="h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">delete</mat-icon>
                                  </button>
                                </div>
                              </div>
                              <p class="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                                {{ i18n.getDocumentTypeLabel(doc.type) }}
                              </p>
                              @if (doc.notes) {
                                <p class="mt-1 text-xs text-slate-600">{{ doc.notes }}</p>
                              }
                              @if (doc.mediaId) {
                                <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-600/15 bg-teal-500/6 px-2.5 py-1.5">
                                  <div class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-800">
                                    <mat-icon class="h-[15px] w-[15px] shrink-0 text-[15px] text-teal-700">
                                      {{ doc.mimeType === 'application/pdf' ? 'picture_as_pdf' : 'image' }}
                                    </mat-icon>
                                    <span class="truncate">{{ doc.fileName || i18n.t('photos.offlineBadge') }}</span>
                                    @if (doc.sizeBytes; as sz) {
                                      <span class="shrink-0 font-mono text-[9.5px] text-slate-500">
                                        {{ formatMediaSize(sz) }}
                                      </span>
                                    }
                                  </div>
                                  <div class="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      (click)="openDocumentPreview(doc)"
                                      class="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[10.5px] font-semibold text-white transition-colors hover:bg-[#d95d39] lg:min-h-0 lg:px-2.5 lg:py-0.5 lg:text-[10px]"
                                    >
                                      <mat-icon class="h-[12px] w-[12px] text-[12px]">visibility</mat-icon>
                                      <span>{{ i18n.t('docs.previewAttachment') }}</span>
                                    </button>
                                    <button
                                      type="button"
                                      (click)="downloadDocumentAttachment(doc)"
                                      class="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-slate-900/12 bg-white px-3 py-1.5 text-[10.5px] font-semibold text-slate-700 transition-colors hover:border-slate-900/30 hover:text-slate-950 lg:min-h-0 lg:px-2 lg:py-0.5 lg:text-[10px]"
                                    >
                                      <mat-icon class="h-[12px] w-[12px] text-[12px]">download</mat-icon>
                                      <span>{{ i18n.t('docs.downloadAttachment') }}</span>
                                    </button>
                                  </div>
                                </div>
                              }
                              @if (doc.referenceNumber || doc.url) {
                                <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-slate-900/15 pt-2">
                                  @if (doc.referenceNumber) {
                                    <div class="flex items-center gap-2">
                                      <span class="font-mono text-xs font-semibold tracking-wide text-slate-800">
                                        {{ doc.referenceNumber }}
                                      </span>
                                      <button
                                        type="button"
                                        (click)="copyReference(doc.id, doc.referenceNumber)"
                                        class="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-slate-900/10 bg-[#f3f0ea] px-3 py-1.5 text-[10.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-900 hover:text-white lg:min-h-0 lg:px-2 lg:py-0.5 lg:text-[10px]"
                                        [attr.aria-label]="i18n.t('common.copy') + ' ' + doc.referenceNumber"
                                      >
                                        <mat-icon class="h-[12px] w-[12px] text-[12px]">
                                          {{ copiedDocId() === doc.id ? 'check' : 'content_copy' }}
                                        </mat-icon>
                                        <span>{{ copiedDocId() === doc.id ? i18n.t('common.copied') : i18n.t('common.copy') }}</span>
                                      </button>
                                    </div>
                                  }
                                  @if (doc.url) {
                                    <a
                                      [href]="doc.url"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      class="inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#d95d39] hover:bg-[#d95d39]/10 hover:underline lg:min-h-0 lg:px-0 lg:py-0"
                                    >
                                      <span>{{ i18n.t('common.open') }}</span>
                                      <mat-icon class="h-[12px] w-[12px] text-[12px]">open_in_new</mat-icon>
                                    </a>
                                  }
                                </div>
                              }
                            </div>
                          </div>
                        }
                      } @empty {
                        <p class="py-8 text-center text-xs italic text-slate-500">
                          {{ i18n.t('docs.noDocuments') }}
                        </p>
                      }
                    </div>
                  }

                  @case ('links') {
                    <div class="mb-4 flex items-center justify-between">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">link</mat-icon>
                        {{ i18n.t('links.heading') }}
                      </h2>
                      <button
                        type="button"
                        (click)="showAddLinkModal.set(true)"
                        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                      >
                        {{ i18n.t('links.addLink') }}
                      </button>
                    </div>
                    <div class="flex flex-col gap-2">
                      @for (link of currentTrip.links; track link.id) {
                        <div class="group flex items-center justify-between gap-2 rounded-2xl border border-slate-900/8 bg-white/80 p-3 transition-all hover:border-slate-900/18 hover:bg-white">
                          <a
                            [href]="link.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="flex min-w-0 flex-1 items-center gap-2.5 text-sm font-medium text-slate-800 hover:text-[#d95d39]"
                          >
                            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ea] text-slate-600">
                              <mat-icon class="h-[16px] w-[16px] text-[16px]">open_in_new</mat-icon>
                            </span>
                            <div class="min-w-0">
                              <p class="truncate text-sm font-semibold">{{ link.title }}</p>
                              <p class="truncate font-mono text-[10px] text-slate-400">
                                {{ link.url }}
                              </p>
                            </div>
                          </a>
                          <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                            <button
                              type="button"
                              (click)="editLink(link.id)"
                              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
                              [attr.aria-label]="i18n.t('common.edit') + ' ' + link.title"
                            >
                              <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
                            </button>
                            <button
                              type="button"
                              (click)="removeLink(link.id)"
                              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
                              [attr.aria-label]="i18n.t('dashboard.removeAria', {name: link.title})"
                            >
                              <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
                            </button>
                          </div>
                        </div>
                      } @empty {
                        <p class="py-8 text-center text-xs italic text-slate-500">
                          {{ i18n.t('links.noLinks') }}
                        </p>
                      }
                    </div>
                  }

                  @case ('photos') {
                    <div class="mb-4 flex items-center justify-between">
                      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
                        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">photo_library</mat-icon>
                        {{ i18n.t('photos.heading') }}
                      </h2>
                      <button
                        type="button"
                        (click)="showAddPhotoModal.set(true)"
                        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
                      >
                        {{ i18n.t('photos.addPhoto') }}
                      </button>
                    </div>

                    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      @for (photo of currentTrip.photos; track photo.id) {
                        <div class="group relative aspect-square overflow-hidden rounded-2xl border border-slate-900/8 bg-slate-100 shadow-sm">
                          <button
                            type="button"
                            (click)="previewPhoto.set(photo)"
                            class="block h-full w-full cursor-pointer border-0 bg-transparent p-0"
                            [attr.aria-label]="
                              i18n.t('details.previewPhotoAria', {
                                caption: photo.caption || i18n.t('details.tripPhotoAlt'),
                              })
                            "
                          >
                            @if (getPhotoSrc(photo); as src) {
                              <img
                                [src]="src"
                                [alt]="photo.caption || i18n.t('details.tripPhotoAlt')"
                                class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                referrerpolicy="no-referrer"
                              />
                            } @else {
                              <div class="flex h-full w-full items-center justify-center bg-[#f3f0ea] text-slate-400">
                                <mat-icon class="animate-spin text-xl">refresh</mat-icon>
                              </div>
                            }
                          </button>
                          @if (photo.mediaId) {
                            <span class="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-0.5 rounded-full bg-slate-900/75 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-white backdrop-blur">
                              <mat-icon class="h-[10px] w-[10px] text-[10px]">offline_pin</mat-icon>
                              <span>{{ i18n.t('photos.offlineBadge') }}</span>
                            </span>
                          }
                          @if (photo.caption) {
                            <div class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent p-2.5 opacity-100 transition-opacity group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                              <p class="truncate text-xs font-medium text-white">
                                {{ photo.caption }}
                              </p>
                            </div>
                          }
                          <div class="absolute top-2 right-2 flex gap-1.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                            <button
                              type="button"
                              (click)="editPhoto(photo.id)"
                              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-sm backdrop-blur hover:bg-white active:scale-95 lg:h-8 lg:w-8"
                              [attr.aria-label]="i18n.t('photos.editPhotoAria')"
                            >
                              <mat-icon class="block h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">edit</mat-icon>
                            </button>
                            <button
                              type="button"
                              (click)="removePhoto(photo.id)"
                              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/90 text-red-600 shadow-sm backdrop-blur hover:bg-white active:scale-95 lg:h-8 lg:w-8"
                              [attr.aria-label]="i18n.t('photos.removePhotoAria')"
                            >
                              <mat-icon class="block h-[15px] w-[15px] text-[15px] lg:h-[14px] lg:w-[14px] lg:text-[14px]">delete</mat-icon>
                            </button>
                          </div>
                        </div>
                      } @empty {
                        <div class="col-span-full rounded-2xl border border-dashed border-slate-900/15 bg-white/50 py-10 text-center text-slate-500">
                          <mat-icon class="mb-2 text-3xl opacity-50">add_a_photo</mat-icon>
                          <p class="text-xs">{{ i18n.t('photos.noPhotos') }}</p>
                        </div>
                      }
                    </div>
                  }
                }
              </div>
            </section>
          } @else {
            <!-- Collapsed Quick-Tab Dock -->
            <nav
              [attr.aria-label]="i18n.t('details.quickTabsAria')"
              class="hud-glass hud-enter hud-scrollbar-none pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full px-1.5 py-1 sm:gap-1 sm:px-2.5 sm:py-1.5"
            >
              @for (tab of tabDefinitions; track tab.id) {
                <button
                  type="button"
                  (click)="openTab(tab.id)"
                  class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/8 hover:text-[#d95d39] active:scale-95 lg:h-8 lg:w-8"
                  [title]="i18n.t('details.openTab', {label: i18n.t(tab.labelKey)})"
                  [attr.aria-label]="i18n.t('details.openTab', {label: i18n.t(tab.labelKey)})"
                >
                  <mat-icon class="h-[19px] w-[19px] text-[19px] lg:h-[18px] lg:w-[18px] lg:text-[18px]">{{ tab.icon }}</mat-icon>
                </button>
              }

              <div class="mx-1 h-5 w-px shrink-0 bg-slate-900/10"></div>

              <app-header-actions />

              <button
                type="button"
                (click)="isTabsExpanded.set(true)"
                class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-900 text-[#fcfbf8] transition-colors hover:bg-[#d95d39] active:scale-95 lg:h-8 lg:w-8"
                [title]="i18n.t('details.expandPanelTitle')"
                [attr.aria-label]="i18n.t('details.expandPanelAria')"
              >
                <mat-icon class="block h-[18px] w-[18px] text-[18px]">open_in_full</mat-icon>
              </button>
            </nav>
          }
        </div>
      </div>

      <!-- Printable / PDF Trip Dossier (visible only in @media print) -->
      <app-trip-print-sheet
        [trip]="currentTrip"
        [parsedNotesHtml]="parsedNotes()"
      />

      <!-- Photo Lightbox -->
      @if (previewPhoto(); as photo) {
        <div
          class="no-print fixed inset-0 z-[110] flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.t('details.photoPreviewAria')"
        >
          <button
            type="button"
            [attr.aria-label]="i18n.t('details.closePhotoPreviewAria')"
            (click)="previewPhoto.set(null)"
            class="fixed inset-0 cursor-default border-0 bg-slate-950/75 backdrop-blur-md"
          ></button>
          <div class="hud-enter relative z-10 flex max-h-[90dvh] max-w-4xl flex-col overflow-hidden rounded-[24px] border border-white/20 bg-slate-950/60 shadow-2xl">
            @if (getPhotoSrc(photo); as src) {
              <img
                [src]="src"
                [alt]="photo.caption || i18n.t('details.tripPhotoAlt')"
                class="max-h-[80dvh] w-auto object-contain"
                referrerpolicy="no-referrer"
              />
            }
            <div class="flex items-center justify-between gap-4 bg-slate-950/80 px-5 py-3 text-white">
              <p class="truncate text-sm font-medium">
                {{ photo.caption || currentTrip.name }}
              </p>
              <button
                type="button"
                (click)="previewPhoto.set(null)"
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                [attr.aria-label]="i18n.t('details.closePreviewAria')"
              >
                <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Document Attachment Preview Lightbox -->
      @if (previewDoc(); as doc) {
        <div
          class="no-print fixed inset-0 z-[115] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.t('docs.previewModalAria')"
        >
          <button
            type="button"
            [attr.aria-label]="i18n.t('details.closePreviewAria')"
            (click)="closeDocumentPreview()"
            class="fixed inset-0 cursor-default border-0 bg-slate-950/75 backdrop-blur-md"
          ></button>
          <div class="hud-enter relative z-10 flex h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-white/15 bg-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
            <div class="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/80 px-5 py-3 text-white">
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold">{{ doc.title }}</p>
                <p class="truncate font-mono text-[10px] text-slate-400">
                  {{ doc.fileName || i18n.getDocumentTypeLabel(doc.type) }}
                  @if (doc.sizeBytes; as sz) {
                    · {{ formatMediaSize(sz) }}
                  }
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                @if (previewDocBlobUrl(); as rawBlobUrl) {
                  <a
                    [href]="rawBlobUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="hidden items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:inline-flex"
                  >
                    <mat-icon class="h-[14px] w-[14px] text-[14px]">open_in_new</mat-icon>
                    <span>{{ i18n.t('docs.openInNewTab') }}</span>
                  </a>
                  <button
                    type="button"
                    (click)="downloadDocumentAttachment(doc)"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#d95d39] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#b84323]"
                  >
                    <mat-icon class="h-[14px] w-[14px] text-[14px]">download</mat-icon>
                    <span>{{ i18n.t('docs.downloadAttachment') }}</span>
                  </button>
                }
                <button
                  type="button"
                  (click)="closeDocumentPreview()"
                  class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                  [attr.aria-label]="i18n.t('details.closePreviewAria')"
                >
                  <mat-icon class="h-[18px] w-[18px] text-[18px]">close</mat-icon>
                </button>
              </div>
            </div>

            <div class="flex flex-1 items-center justify-center overflow-auto bg-slate-900 p-2 dark:bg-slate-900 dark:text-white">
              @if (isLoadingDocPreview()) {
                <mat-icon class="animate-spin text-3xl text-slate-400">refresh</mat-icon>
              } @else if (previewDocBlobUrl(); as rawBlobUrl) {
                @if (doc.mimeType?.startsWith('image/')) {
                  <img
                    [src]="rawBlobUrl"
                    [alt]="doc.title"
                    class="max-h-full max-w-full rounded-lg object-contain"
                  />
                } @else if (previewDocSafeUrl(); as safeUrl) {
                  <iframe
                    [src]="safeUrl"
                    [title]="doc.fileName || doc.title"
                    class="h-full w-full rounded-lg border-0 bg-white"
                  ></iframe>
                }
              } @else {
                <p class="px-6 text-center text-sm text-slate-300">
                  {{ i18n.t('docs.attachmentUnavailable') }}
                </p>
              }
            </div>
          </div>
        </div>
      }

      @if (showAddLocationModal()) {
        <app-location-form-modal
          class="no-print"
          [tripId]="currentTrip.id"
          [locationId]="editingLocationId()"
          [currentOrder]="currentTrip.locations.length"
          [initialLat]="selectedCoordinates()?.lat ?? null"
          [initialLng]="selectedCoordinates()?.lng ?? null"
          (closeModal)="closeLocationModal()"
        ></app-location-form-modal>
      }

      @if (showAddLinkModal()) {
        <app-link-form-modal
          class="no-print"
          [tripId]="currentTrip.id"
          [linkId]="editingLinkId()"
          (closeModal)="closeLinkModal()"
        ></app-link-form-modal>
      }

      @if (showAddPhotoModal()) {
        <app-photo-form-modal
          class="no-print"
          [tripId]="currentTrip.id"
          [photoId]="editingPhotoId()"
          (closeModal)="closePhotoModal()"
        ></app-photo-form-modal>
      }

      @if (showEditNotesModal()) {
        <app-notes-form-modal
          class="no-print"
          [tripId]="currentTrip.id"
          (closeModal)="showEditNotesModal.set(false)"
        ></app-notes-form-modal>
      }

      @if (showEditTripModal()) {
        <app-trip-form-modal
          class="no-print"
          [tripId]="currentTrip.id"
          (closeModal)="showEditTripModal.set(false)"
        ></app-trip-form-modal>
      }
    } @else {
      <div class="flex min-h-screen items-center justify-center bg-[#f6f4ef] p-6">
        <div class="hud-glass-elevated hud-enter w-full max-w-sm rounded-[24px] p-8 text-center">
          <mat-icon class="mb-3 h-10 w-10 text-[40px] text-slate-300">
            explore_off
          </mat-icon>
          <h1 class="font-serif text-xl font-semibold text-slate-900">
            {{ i18n.t('details.tripNotFound') }}
          </h1>
          <p class="mt-2 text-sm text-slate-500">
            {{ i18n.t('details.tripNotFoundDesc') }}
          </p>
          <a
            routerLink="/"
            class="mt-6 inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
          >
            <mat-icon class="h-[18px] w-[18px] text-[18px]">arrow_back</mat-icon>
            {{ i18n.t('details.backToAtlasButton') }}
          </a>
        </div>
      </div>
    }
  `,
})
export class TripDetailsComponent implements OnDestroy {
  private readonly tripService = inject(TripService);
  protected readonly mediaStorage = inject(MediaStorageService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly geocodingService = inject(GeocodingService);
  private readonly routingService = inject(RoutingService);
  private readonly weatherService = inject(WeatherService);
  private readonly currencyService = inject(CurrencyService);
  readonly i18n = inject(I18nService);
  readonly units = inject(UnitsService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly supportedCurrencies = SUPPORTED_CURRENCIES;
  private newRateSub: Subscription | null = null;
  private editRateSub: Subscription | null = null;

  readonly id = input<string>();

  protected readonly tabDefinitions: {
    id: DetailTab;
    labelKey: TranslationKey;
    icon: string;
  }[] = [
    {id: 'itinerary', labelKey: 'details.tabItinerary', icon: 'event_note'},
    {id: 'packing', labelKey: 'details.tabPacking', icon: 'luggage'},
    {id: 'budget', labelKey: 'details.tabBudget', icon: 'account_balance_wallet'},
    {id: 'documents', labelKey: 'details.tabDocs', icon: 'folder_open'},
    {id: 'links', labelKey: 'details.tabLinks', icon: 'link'},
    {id: 'photos', labelKey: 'details.tabPhotos', icon: 'photo_library'},
  ];

  protected readonly packingPresetIds: Exclude<PackingPresetId, 'none'>[] = [
    'city',
    'beach',
    'international',
  ];

  // Weather & leg metrics state
  readonly weatherMode = signal<'seasonal' | 'live'>('live');
  readonly weatherForecast = signal<DailyWeather[]>([]);
  readonly isLoadingWeather = signal(false);
  readonly seasonalWeather = signal<SeasonalWeatherSummary | null>(null);
  readonly isLoadingSeasonal = signal(false);
  readonly selectedWeatherLocationId = signal<string | null>(null);
  private lastWeatherTripKey = '';
  readonly legMetrics = signal<
    Record<string, {distanceKm: number; durationMinutes?: number}>
  >({});

  // Panel / rail / lightbox state
  readonly activeTab = signal<DetailTab>('itinerary');
  readonly isTabsExpanded = signal(false);
  readonly isDossierCollapsed = signal(false);
  readonly confirmDeleteTrip = signal(false);
  readonly previewPhoto = signal<TripPhoto | null>(null);
  readonly copiedDocId = signal<string | null>(null);
  readonly focusedStopCoordinate = signal<FocusedCoordinate | null>(null);
  private stopFocusSeq = 0;
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly viewportWidth = signal(
    this.isBrowser ? window.innerWidth : 1280,
  );

  // Itinerary state
  readonly showActivityPinsOnMap = signal(true);
  readonly activeItineraryDayId = signal<string | null>(null);
  readonly showAddItineraryDay = signal(false);
  readonly newItineraryDate = signal('');
  readonly itineraryError = signal('');
  readonly showAddActivityForDay = signal<string | null>(null);
  readonly newActivityTitle = signal('');
  readonly newActivityTime = signal('');
  readonly newActivityDesc = signal('');
  readonly newActivityLocationId = signal('');
  readonly newActivityPlaceName = signal('');
  readonly newActivityLat = signal<number | null>(null);
  readonly newActivityLng = signal<number | null>(null);
  protected readonly newVenueQuery = signal('');
  protected readonly newVenueResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingNewVenue = signal(false);

  readonly editingActivityKey = signal<string | null>(null);
  readonly editActivityTitle = signal('');
  readonly editActivityTime = signal('');
  readonly editActivityDesc = signal('');
  readonly editActivityLocationId = signal('');
  readonly editActivityPlaceName = signal('');
  readonly editActivityLat = signal<number | null>(null);
  readonly editActivityLng = signal<number | null>(null);
  protected readonly editVenueQuery = signal('');
  protected readonly editVenueResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingEditVenue = signal(false);

  private readonly newVenueSearch$ = new Subject<string>();
  private readonly editVenueSearch$ = new Subject<string>();

  // Packing state
  readonly newPackingItemName = signal('');
  readonly newPackingItemCategory = signal('Essentials');
  readonly packingFilter = signal<'all' | 'unpacked' | 'packed'>('all');
  readonly showPackingPresets = signal(false);
  readonly editingPackingId = signal<string | null>(null);
  readonly editPackingName = signal('');
  readonly editPackingCategory = signal('Essentials');

  // Budget state
  readonly showEditBudget = signal(false);
  readonly newBudgetTotal = signal(0);
  readonly showAddExpense = signal(false);
  readonly newExpenseAmount = signal<number | null>(null);
  readonly newExpenseCurrency = signal<string>(DEFAULT_CURRENCY);
  readonly newExpenseRate = signal<number | null>(null);
  readonly newRateSource = signal<ExchangeRateResult['source'] | null>(null);
  readonly isLoadingNewRate = signal(false);
  readonly newExpenseCategory = signal<ExpenseCategory>('Other');
  readonly newExpenseDesc = signal('');
  readonly editingExpenseId = signal<string | null>(null);
  readonly editExpenseAmount = signal<number | null>(null);
  readonly editExpenseCurrency = signal<string>(DEFAULT_CURRENCY);
  readonly editExpenseRate = signal<number | null>(null);
  readonly editRateSource = signal<ExchangeRateResult['source'] | null>(null);
  readonly isLoadingEditRate = signal(false);
  readonly editExpenseCategory = signal<ExpenseCategory>('Other');
  readonly editExpenseDesc = signal('');

  // Document state
  readonly showAddDocument = signal(false);
  readonly newDocType = signal<DocumentType>('Flight');
  readonly newDocTitle = signal('');
  readonly newDocRef = signal('');
  readonly newDocUrl = signal('');
  readonly newDocNotes = signal('');
  readonly newDocFile = signal<File | null>(null);
  readonly newDocFileError = signal('');
  readonly isSavingDoc = signal(false);
  readonly editingDocId = signal<string | null>(null);
  readonly editDocType = signal<DocumentType>('Flight');
  readonly editDocTitle = signal('');
  readonly editDocRef = signal('');
  readonly editDocUrl = signal('');
  readonly editDocNotes = signal('');
  readonly editDocMediaId = signal<string | undefined>(undefined);
  readonly editDocFileName = signal<string | undefined>(undefined);
  readonly editDocMimeType = signal<string | undefined>(undefined);
  readonly editDocSizeBytes = signal<number | undefined>(undefined);
  readonly editDocNewFile = signal<File | null>(null);
  readonly editDocFileError = signal('');
  readonly previewDoc = signal<TripDocument | null>(null);
  readonly previewDocBlobUrl = signal<string | null>(null);
  readonly previewDocSafeUrl = signal<SafeResourceUrl | null>(null);
  readonly isLoadingDocPreview = signal(false);

  // Modal states
  readonly showAddLocationModal = signal(false);
  readonly showAddLinkModal = signal(false);
  readonly showAddPhotoModal = signal(false);
  readonly showEditNotesModal = signal(false);
  readonly showEditTripModal = signal(false);
  readonly selectedCoordinates = signal<{lat: number; lng: number} | null>(null);
  readonly editingLocationId = signal<string | null>(null);
  readonly editingLinkId = signal<string | null>(null);
  readonly editingPhotoId = signal<string | null>(null);

  readonly trip = computed(() => {
    const tripId = this.id();
    return tripId ? this.tripService.getTrip(tripId) : undefined;
  });

  readonly mapTrips = computed<Trip[]>(() => {
    const current = this.trip();
    return current ? [current] : [];
  });

  readonly sortedLocations = computed(() => {
    const locs = this.trip()?.locations ?? [];
    return [...locs].sort((a, b) => a.order - b.order);
  });

  readonly routeDistanceLabel = computed(() => {
    const locs = this.sortedLocations();
    if (locs.length < 2) return null;
    const km = calculateRouteDistanceKm(locs);
    return km > 0 ? this.i18n.formatDistance(km) : null;
  });

  readonly missingItineraryDayCount = computed(() => {
    const current = this.trip();
    if (!current) return 0;
    const allDates = generateDateRangeStrings(
      current.startDate,
      current.endDate,
    );
    if (allDates.length === 0) return 0;
    const existing = new Set((current.itinerary ?? []).map(d => d.date));
    return allDates.filter(d => !existing.has(d)).length;
  });

  readonly geocodedActivityCount = computed(() => {
    let count = 0;
    for (const day of this.trip()?.itinerary ?? []) {
      for (const act of day.activities) {
        if (
          typeof act.lat === 'number' &&
          Number.isFinite(act.lat) &&
          typeof act.lng === 'number' &&
          Number.isFinite(act.lng)
        ) {
          count += 1;
        }
      }
    }
    return count;
  });

  readonly seasonalArchiveRange = computed(() =>
    resolveSeasonalArchiveRange(this.trip()?.startDate, this.trip()?.endDate),
  );

  readonly activeWeatherLocation = computed(() => {
    const locs = this.sortedLocations();
    if (locs.length === 0) return null;
    const selectedId = this.selectedWeatherLocationId();
    return locs.find(loc => loc.id === selectedId) ?? locs[0];
  });

  private readonly weatherTarget = computed(
    () => {
      const loc = this.activeWeatherLocation();
      return loc ? {lat: loc.lat, lng: loc.lng} : null;
    },
    {equal: (a, b) => a?.lat === b?.lat && a?.lng === b?.lng},
  );

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    const width = this.viewportWidth();
    if (width < 1024) {
      return {topLeft: [48, 84], bottomRight: [48, 92]};
    }
    const leftPadding = this.isDossierCollapsed() ? 60 : 428;
    const rightPadding = this.isTabsExpanded()
      ? Math.min(510, width - 440) + 72
      : 60;
    const bottomPadding = this.isTabsExpanded() ? 132 : 140;
    return {
      topLeft: [leftPadding, 76],
      bottomRight: [rightPadding, bottomPadding],
    };
  });

  readonly highlightedStopIds = computed<string[]>(() => {
    const activeDayId = this.activeItineraryDayId();
    const current = this.trip();
    if (!activeDayId || !current || this.activeTab() !== 'itinerary') {
      return [];
    }
    const day = (current.itinerary ?? []).find(d => d.id === activeDayId);
    if (!day) return [];

    const ids = new Set<string>();
    for (const act of day.activities) {
      if (act.locationId) ids.add(act.locationId);
    }
    const dayDate = parseLocalDate(day.date);
    if (dayDate) {
      for (const loc of current.locations) {
        if (
          loc.arrivalDate &&
          isDateInTripRange(dayDate, loc.arrivalDate, loc.departureDate)
        ) {
          ids.add(loc.id);
        }
      }
    }
    return [...ids];
  });

  readonly dateRangeLabel = computed(() => {
    const current = this.trip();
    return current
      ? this.i18n.formatTripDateRange(current.startDate, current.endDate)
      : '';
  });

  readonly durationLabel = computed(() => {
    const current = this.trip();
    const days = current
      ? calculateTripDurationDays(current.startDate, current.endDate)
      : null;
    return days !== null ? String(days) : '-';
  });

  readonly parsedNotes = computed(() => {
    const notes = this.trip()?.notes;
    if (!notes) return '';
    const html = marked.parse(notes, {async: false}) as string;
    return this.isBrowser ? DOMPurify.sanitize(html) : html;
  });

  readonly totalPackingCount = computed(
    () => this.trip()?.packingList?.length ?? 0,
  );

  readonly packedCount = computed(
    () => this.trip()?.packingList?.filter(item => item.packed).length ?? 0,
  );

  readonly packingProgress = computed(() => {
    const total = this.totalPackingCount();
    if (total === 0) return 0;
    return Math.round((this.packedCount() / total) * 100);
  });

  readonly filteredPackingItems = computed(() => {
    const items = this.trip()?.packingList ?? [];
    const filter = this.packingFilter();
    if (filter === 'packed') return items.filter(i => i.packed);
    if (filter === 'unpacked') return items.filter(i => !i.packed);
    return items;
  });

  readonly homeCurrency = computed(
    () => this.trip()?.budget?.currency || DEFAULT_CURRENCY,
  );

  readonly travelersCount = computed(() =>
    Math.min(99, Math.max(1, Math.trunc(this.trip()?.budget?.travelers ?? 1))),
  );

  readonly totalSpent = computed(() => {
    const home = this.homeCurrency();
    return (
      this.trip()?.budget?.expenses.reduce(
        (sum, e) => sum + getExpenseHomeAmount(e, home),
        0,
      ) ?? 0
    );
  });

  readonly budgetRemaining = computed(
    () => (this.trip()?.budget?.total ?? 0) - this.totalSpent(),
  );

  readonly budgetProgress = computed(() => {
    const total = this.trip()?.budget?.total ?? 0;
    if (total <= 0) return 0;
    return Math.min(100, (this.totalSpent() / total) * 100);
  });

  readonly perDaySpent = computed<number | null>(() => {
    const spent = this.totalSpent();
    const current = this.trip();
    if (!current || spent <= 0) return null;
    const days = calculateTripDurationDays(current.startDate, current.endDate);
    return days && days > 0 ? spent / days : null;
  });

  readonly perPersonSpent = computed<number | null>(() => {
    const travelers = this.travelersCount();
    const spent = this.totalSpent();
    if (travelers <= 1 || spent <= 0) return null;
    return spent / travelers;
  });

  readonly newExpenseConvertedPreview = computed<number | null>(() => {
    const amount = this.newExpenseAmount();
    const rate = this.newExpenseRate();
    if (
      amount === null ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      rate === null ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      return null;
    }
    return amount * rate;
  });

  readonly editExpenseConvertedPreview = computed<number | null>(() => {
    const amount = this.editExpenseAmount();
    const rate = this.editExpenseRate();
    if (
      amount === null ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      rate === null ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      return null;
    }
    return amount * rate;
  });

  readonly canAddExpense = computed(() => {
    const amount = this.newExpenseAmount();
    const isForeign = this.newExpenseCurrency() !== this.homeCurrency();
    const rate = this.newExpenseRate();
    const rateOk =
      !isForeign || (rate !== null && Number.isFinite(rate) && rate > 0);
    return (
      amount !== null &&
      Number.isFinite(amount) &&
      amount > 0 &&
      rateOk &&
      this.newExpenseDesc().trim().length > 0
    );
  });

  readonly canSaveExpenseEdit = computed(() => {
    const amount = this.editExpenseAmount();
    const isForeign = this.editExpenseCurrency() !== this.homeCurrency();
    const rate = this.editExpenseRate();
    const rateOk =
      !isForeign || (rate !== null && Number.isFinite(rate) && rate > 0);
    return (
      amount !== null &&
      Number.isFinite(amount) &&
      amount > 0 &&
      rateOk &&
      this.editExpenseDesc().trim().length > 0
    );
  });

  readonly expensesByCategory = computed<ExpenseDatum[]>(() => {
    const home = this.homeCurrency();
    const expenses = this.trip()?.budget?.expenses ?? [];
    const grouped = expenses.reduce<Record<string, number>>((acc, curr) => {
      acc[curr.category] =
        (acc[curr.category] ?? 0) + getExpenseHomeAmount(curr, home);
      return acc;
    }, {});

    const colors: Record<string, string> = {
      Transport: '#2563eb',
      Accommodation: '#7c3aed',
      Food: '#d95d39',
      Activities: '#0d9488',
      Other: '#64748b',
    };

    return Object.entries(grouped)
      .map(([category, amount]) => ({
        category: category as ExpenseCategory,
        amount,
        color: colors[category] ?? colors['Other'],
      }))
      .filter(item => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  });

  readonly pieChartData = computed(() => {
    const data = this.expensesByCategory();
    if (data.length === 0) return [];

    const pieGen = pie<ExpenseDatum>()
      .value(d => d.amount)
      .sort(null);
    const arcGen = arc<PieArcDatum<ExpenseDatum>>()
      .innerRadius(50)
      .outerRadius(76);

    return pieGen(data).map(d => ({
      path: arcGen(d) ?? '',
      color: d.data.color,
      category: d.data.category,
      amount: d.data.amount,
    }));
  });

  constructor() {
    this.newVenueSearch$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        tap(q => this.isSearchingNewVenue.set(q.trim().length >= 2)),
        switchMap(q => {
          const loc = this.getLinkedLocation(this.newActivityLocationId());
          return this.geocodingService.searchVenues(
            q,
            loc ? {lat: loc.lat, lng: loc.lng} : undefined,
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.newVenueResults.set(results);
        this.isSearchingNewVenue.set(false);
      });

    this.editVenueSearch$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        tap(q => this.isSearchingEditVenue.set(q.trim().length >= 2)),
        switchMap(q => {
          const loc = this.getLinkedLocation(this.editActivityLocationId());
          return this.geocodingService.searchVenues(
            q,
            loc ? {lat: loc.lat, lng: loc.lng} : undefined,
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.editVenueResults.set(results);
        this.isSearchingEditVenue.set(false);
      });

    effect(() => {
      const current = this.trip();
      if (!current) return;
      const tripKey = `${current.id}:${current.startDate ?? ''}:${current.endDate ?? ''}`;
      if (tripKey === this.lastWeatherTripKey) return;
      this.lastWeatherTripKey = tripKey;
      this.weatherMode.set(
        shouldDefaultToSeasonalWeather(current.startDate, current.endDate)
          ? 'seasonal'
          : 'live',
      );
    });

    effect(onCleanup => {
      const target = this.weatherTarget();
      const mode = this.weatherMode();
      const archiveRange = this.seasonalArchiveRange();

      if (!target || !this.isBrowser) {
        this.weatherForecast.set([]);
        this.isLoadingWeather.set(false);
        this.seasonalWeather.set(null);
        this.isLoadingSeasonal.set(false);
        return;
      }

      if (mode === 'seasonal' && archiveRange) {
        this.isLoadingSeasonal.set(true);
        const sub = this.weatherService
          .getSeasonalWeather(
            target.lat,
            target.lng,
            archiveRange.startDate,
            archiveRange.endDate,
          )
          .subscribe({
            next: summary => {
              this.seasonalWeather.set(summary);
              this.isLoadingSeasonal.set(false);
            },
            error: () => {
              this.seasonalWeather.set(null);
              this.isLoadingSeasonal.set(false);
            },
          });
        onCleanup(() => sub.unsubscribe());
        return;
      }

      this.isLoadingWeather.set(true);
      const sub = this.weatherService
        .get7DayForecast(target.lat, target.lng)
        .subscribe({
          next: forecast => {
            this.weatherForecast.set(forecast);
            this.isLoadingWeather.set(false);
          },
          error: () => {
            this.weatherForecast.set([]);
            this.isLoadingWeather.set(false);
          },
        });

      onCleanup(() => sub.unsubscribe());
    });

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

    effect(() => {
      const current = this.trip();
      if (!current || !this.isBrowser) return;
      for (const photo of current.photos) {
        if (photo.mediaId) {
          void this.mediaStorage.ensureObjectUrl(photo.mediaId);
        }
      }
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

  ngOnDestroy(): void {
    if (this.copyResetTimer) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
    this.newRateSub?.unsubscribe();
    this.editRateSub?.unsubscribe();
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.viewportWidth.set(window.innerWidth);
    }
  }

  protected onEscapeKey(): void {
    if (this.previewDoc()) {
      this.closeDocumentPreview();
      return;
    }
    if (this.previewPhoto()) {
      this.previewPhoto.set(null);
    }
  }

  protected getPhotoSrc(photo: TripPhoto): string {
    if (photo.mediaId) {
      return this.mediaStorage.objectUrls()[photo.mediaId] ?? '';
    }
    return photo.url ?? '';
  }

  protected formatMediaSize(bytes: number): string {
    return formatByteSize(bytes);
  }

  protected exportCalendarIcs(trip: Trip): void {
    const count = countTripCalendarEvents(trip);
    if (count === 0) {
      this.tripService.showToast(this.i18n.t('toast.noCalendarEvents'));
      return;
    }

    const ics = buildTripIcs(trip);
    if (this.isBrowser) {
      const blob = new Blob([ics], {type: 'text/calendar;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildIcsFilename(trip.name);
      link.click();
      URL.revokeObjectURL(url);
    }

    this.tripService.showToast(
      this.i18n.t('toast.exportedIcs', {
        count,
        unit:
          count === 1
            ? this.i18n.t('toast.eventUnitOne')
            : this.i18n.t('toast.eventUnitMany'),
      }),
    );
  }

  protected printTripDossier(): void {
    if (this.isBrowser && typeof window !== 'undefined') {
      window.print();
    }
  }

  protected openTab(tab: DetailTab): void {
    this.activeTab.set(tab);
    this.isTabsExpanded.set(true);
  }

  protected getTabBadge(tab: DetailTab): string | null {
    const current = this.trip();
    if (!current) return null;
    switch (tab) {
      case 'itinerary': {
        const count = current.itinerary?.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'packing': {
        const total = current.packingList?.length ?? 0;
        return total > 0 ? `${this.packedCount()}/${total}` : null;
      }
      case 'budget': {
        const count = current.budget?.expenses.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'documents': {
        const count = current.documents?.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'links':
        return current.links.length > 0 ? String(current.links.length) : null;
      case 'photos':
        return current.photos.length > 0 ? String(current.photos.length) : null;
    }
  }

  protected duplicateCurrentTrip(): void {
    const current = this.trip();
    if (!current) return;
    const copy = this.tripService.duplicateTrip(current.id);
    if (copy) {
      void this.router.navigate(['/trip', copy.id]);
    }
  }

  protected focusStopOnMap(loc: Location): void {
    this.focusCoordinateOnMap(loc.lat, loc.lng, STOP_FOCUS_ZOOM);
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

  protected getDocumentIcon(type: DocumentType): string {
    switch (type) {
      case 'Flight':
        return 'flight';
      case 'Train':
        return 'train';
      case 'Hotel':
        return 'hotel';
      case 'Car Rental':
        return 'directions_car';
      case 'Tour':
        return 'tour';
      case 'Visa':
        return 'badge';
      case 'Insurance':
        return 'verified_user';
      case 'Other':
      default:
        return 'description';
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
    if (range) return range;
    return '';
  }

  protected toggleActiveItineraryDay(dayId: string): void {
    this.activeItineraryDayId.update(current =>
      current === dayId ? null : dayId,
    );
  }

  protected dropActivity(
    event: CdkDragDrop<string>,
    targetDayId: string,
  ): void {
    const current = this.trip();
    if (!current) return;
    const sourceDayId = event.previousContainer.data;
    if (
      sourceDayId === targetDayId &&
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.tripService.reorderItineraryActivities(
      current.id,
      sourceDayId,
      targetDayId,
      event.previousIndex,
      event.currentIndex,
    );
  }

  protected getLinkedLocation(locationId?: string): Location | undefined {
    if (!locationId) return undefined;
    return this.sortedLocations().find(loc => loc.id === locationId);
  }

  protected getHomeAmount(expense: Expense): number {
    return getExpenseHomeAmount(expense, this.homeCurrency());
  }

  protected isForeignExpense(expense: Expense): boolean {
    return (
      Boolean(expense.currency) &&
      expense.currency!.toUpperCase() !== this.homeCurrency().toUpperCase()
    );
  }

  protected getRateSourceLabel(source: ExchangeRateResult['source']): string {
    switch (source) {
      case 'live':
        return this.i18n.t('budget.rateSourceLive');
      case 'cache':
        return this.i18n.t('budget.rateSourceCache');
      case 'fallback':
      default:
        return this.i18n.t('budget.rateSourceFallback');
    }
  }

  protected copyReference(docId: string, ref: string): void {
    if (!this.isBrowser || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(ref)
      .then(() => {
        this.copiedDocId.set(docId);
        if (this.copyResetTimer) {
          clearTimeout(this.copyResetTimer);
        }
        this.copyResetTimer = setTimeout(() => {
          this.copiedDocId.set(null);
        }, 1500);
      })
      .catch(() => {
        // Ignore clipboard permission errors
      });
  }

  // --- Itinerary ---
  protected generateMissingDays(): void {
    const current = this.trip();
    if (current) {
      this.tripService.generateItineraryDaysFromDates(current.id);
    }
  }

  protected toggleAddItineraryDay(): void {
    this.itineraryError.set('');
    this.showAddItineraryDay.update(v => !v);
  }

  protected closeAddItineraryDay(): void {
    this.showAddItineraryDay.set(false);
    this.itineraryError.set('');
  }

  protected onItineraryDateChange(value: string): void {
    this.newItineraryDate.set(value);
    this.itineraryError.set('');
  }

  protected addItineraryDay(): void {
    const current = this.trip();
    const date = this.newItineraryDate().trim();
    if (!current || !date) {
      this.itineraryError.set(this.i18n.t('itinerary.chooseDateError'));
      return;
    }

    const added = this.tripService.addItineraryDay(current.id, date);
    if (!added) {
      this.itineraryError.set(this.i18n.t('itinerary.duplicateDateError'));
      return;
    }

    this.newItineraryDate.set('');
    this.itineraryError.set('');
    this.showAddItineraryDay.set(false);
  }

  protected removeItineraryDay(dayId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removeItineraryDay(current.id, dayId);
    }
  }

  protected focusCoordinateOnMap(
    lat: number,
    lng: number,
    zoom = VENUE_FOCUS_ZOOM,
  ): void {
    if (this.viewportWidth() < 1024) {
      this.isDossierCollapsed.set(true);
      this.isTabsExpanded.set(false);
    }
    this.stopFocusSeq += 1;
    this.focusedStopCoordinate.set({lat, lng, zoom, seq: this.stopFocusSeq});
  }

  protected onNewVenueQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.newVenueQuery.set(value);
    if (value.trim().length < 2) {
      this.newVenueResults.set([]);
      this.isSearchingNewVenue.set(false);
    }
    this.newVenueSearch$.next(value);
  }

  protected selectNewActivityVenue(result: GeocodingResult): void {
    this.newActivityPlaceName.set(result.displayName);
    this.newActivityLat.set(result.lat);
    this.newActivityLng.set(result.lng);
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.isSearchingNewVenue.set(false);
  }

  protected clearNewActivityVenue(): void {
    this.newActivityPlaceName.set('');
    this.newActivityLat.set(null);
    this.newActivityLng.set(null);
  }

  protected onEditVenueQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.editVenueQuery.set(value);
    if (value.trim().length < 2) {
      this.editVenueResults.set([]);
      this.isSearchingEditVenue.set(false);
    }
    this.editVenueSearch$.next(value);
  }

  protected selectEditActivityVenue(result: GeocodingResult): void {
    this.editActivityPlaceName.set(result.displayName);
    this.editActivityLat.set(result.lat);
    this.editActivityLng.set(result.lng);
    this.editVenueQuery.set('');
    this.editVenueResults.set([]);
    this.isSearchingEditVenue.set(false);
  }

  protected clearEditActivityVenue(): void {
    this.editActivityPlaceName.set('');
    this.editActivityLat.set(null);
    this.editActivityLng.set(null);
  }

  protected openAddActivity(dayId: string): void {
    this.editingActivityKey.set(null);
    this.newActivityTitle.set('');
    this.newActivityTime.set('');
    this.newActivityDesc.set('');
    this.newActivityLocationId.set('');
    this.clearNewActivityVenue();
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.showAddActivityForDay.set(dayId);
  }

  protected addActivity(dayId: string): void {
    const current = this.trip();
    const title = this.newActivityTitle().trim();
    if (!current || !title) return;

    const lat = this.newActivityLat();
    const lng = this.newActivityLng();
    this.tripService.addItineraryActivity(current.id, dayId, {
      title,
      time: this.newActivityTime().trim() || undefined,
      description: this.newActivityDesc().trim() || undefined,
      locationId: this.newActivityLocationId().trim() || undefined,
      placeName:
        lat !== null && lng !== null
          ? this.newActivityPlaceName().trim() || undefined
          : undefined,
      lat: lat !== null && lng !== null ? lat : undefined,
      lng: lat !== null && lng !== null ? lng : undefined,
    });
    this.newActivityTitle.set('');
    this.newActivityTime.set('');
    this.newActivityDesc.set('');
    this.newActivityLocationId.set('');
    this.clearNewActivityVenue();
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.showAddActivityForDay.set(null);
  }

  protected startEditActivity(
    dayId: string,
    activity: ItineraryActivity,
  ): void {
    this.showAddActivityForDay.set(null);
    this.editActivityTitle.set(activity.title);
    this.editActivityTime.set(activity.time ?? '');
    this.editActivityDesc.set(activity.description ?? '');
    this.editActivityLocationId.set(activity.locationId ?? '');
    this.editActivityPlaceName.set(activity.placeName ?? '');
    this.editActivityLat.set(activity.lat ?? null);
    this.editActivityLng.set(activity.lng ?? null);
    this.editVenueQuery.set('');
    this.editVenueResults.set([]);
    this.editingActivityKey.set(`${dayId}:${activity.id}`);
  }

  protected saveActivityEdit(dayId: string, activityId: string): void {
    const current = this.trip();
    if (!current || !this.editActivityTitle().trim()) return;
    const lat = this.editActivityLat();
    const lng = this.editActivityLng();
    this.tripService.updateItineraryActivity(current.id, dayId, activityId, {
      title: this.editActivityTitle(),
      time: this.editActivityTime(),
      description: this.editActivityDesc(),
      locationId: this.editActivityLocationId(),
      placeName:
        lat !== null && lng !== null
          ? this.editActivityPlaceName().trim() || undefined
          : undefined,
      lat: lat !== null && lng !== null ? lat : undefined,
      lng: lat !== null && lng !== null ? lng : undefined,
    });
    this.editingActivityKey.set(null);
  }

  protected removeActivity(dayId: string, activityId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removeItineraryActivity(current.id, dayId, activityId);
    }
  }

  // --- Packing ---
  protected addPackingItem(): void {
    const current = this.trip();
    const name = this.newPackingItemName().trim();
    if (!current || !name) return;

    this.tripService.addPackingItem(current.id, {
      name,
      category: this.newPackingItemCategory(),
      packed: false,
    });
    this.newPackingItemName.set('');
  }

  protected applyPackingPreset(
    presetId: Exclude<PackingPresetId, 'none'>,
  ): void {
    const current = this.trip();
    if (!current) return;
    const added = this.tripService.addPackingItemsBulk(
      current.id,
      this.i18n.getPackingPresetItems(presetId),
    );
    this.showPackingPresets.set(false);
    this.tripService.showToast(
      added > 0
        ? this.i18n.t('packing.addedPresetItems', {
            count: added,
            label: this.i18n.getPackingPresetLabel(presetId),
          })
        : this.i18n.t('packing.presetAlreadyAdded'),
    );
  }

  protected startEditPacking(item: PackingItem): void {
    this.editPackingName.set(item.name);
    this.editPackingCategory.set(item.category);
    this.editingPackingId.set(item.id);
  }

  protected savePackingEdit(itemId: string): void {
    const current = this.trip();
    if (!current || !this.editPackingName().trim()) return;
    this.tripService.updatePackingItem(current.id, itemId, {
      name: this.editPackingName(),
      category: this.editPackingCategory(),
    });
    this.editingPackingId.set(null);
  }

  protected togglePackingItem(itemId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.togglePackingItem(current.id, itemId);
    }
  }

  protected resetPackingList(): void {
    const current = this.trip();
    if (current) {
      this.tripService.resetPackingList(current.id);
    }
  }

  protected clearPackedItems(): void {
    const current = this.trip();
    if (current) {
      this.tripService.clearPackedItems(current.id);
    }
  }

  protected removePackingItem(itemId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removePackingItem(current.id, itemId);
    }
  }

  // --- Budget ---
  protected onTripCurrencyChange(currency: string): void {
    const current = this.trip();
    if (!current) return;
    this.tripService.updateTripBudgetSettings(current.id, {currency});
    if (this.showAddExpense()) {
      this.onNewExpenseCurrencyChange(this.newExpenseCurrency());
    }
  }

  protected stepTravelers(delta: number): void {
    const current = this.trip();
    if (!current) return;
    this.tripService.updateTripBudgetSettings(current.id, {
      travelers: this.travelersCount() + delta,
    });
  }

  protected openAddExpense(): void {
    this.editingExpenseId.set(null);
    this.newRateSub?.unsubscribe();
    this.newExpenseAmount.set(null);
    this.newExpenseDesc.set('');
    this.newExpenseCurrency.set(this.homeCurrency());
    this.newExpenseRate.set(null);
    this.newRateSource.set(null);
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(true);
  }

  protected closeAddExpense(): void {
    this.newRateSub?.unsubscribe();
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(false);
  }

  protected onNewExpenseCurrencyChange(currency: string): void {
    this.newRateSub?.unsubscribe();
    this.newExpenseCurrency.set(currency);
    const home = this.homeCurrency();
    if (currency === home) {
      this.newExpenseRate.set(null);
      this.newRateSource.set(null);
      this.isLoadingNewRate.set(false);
      return;
    }

    this.isLoadingNewRate.set(true);
    this.newRateSource.set(null);
    this.newRateSub = this.currencyService.getRate(currency, home).subscribe(res => {
      this.newExpenseRate.set(res.rate);
      this.newRateSource.set(res.source);
      this.isLoadingNewRate.set(false);
    });
  }

  protected onNewExpenseRateManualChange(value: string | number | null): void {
    const num = value === '' || value === null ? null : Number(value);
    this.newExpenseRate.set(num !== null && Number.isFinite(num) ? num : null);
    this.newRateSource.set(null);
  }

  protected onEditExpenseCurrencyChange(currency: string): void {
    this.editRateSub?.unsubscribe();
    this.editExpenseCurrency.set(currency);
    const home = this.homeCurrency();
    if (currency === home) {
      this.editExpenseRate.set(null);
      this.editRateSource.set(null);
      this.isLoadingEditRate.set(false);
      return;
    }

    this.isLoadingEditRate.set(true);
    this.editRateSource.set(null);
    this.editRateSub = this.currencyService.getRate(currency, home).subscribe(res => {
      this.editExpenseRate.set(res.rate);
      this.editRateSource.set(res.source);
      this.isLoadingEditRate.set(false);
    });
  }

  protected onEditExpenseRateManualChange(value: string | number | null): void {
    const num = value === '' || value === null ? null : Number(value);
    this.editExpenseRate.set(num !== null && Number.isFinite(num) ? num : null);
    this.editRateSource.set(null);
  }

  protected cancelEditExpense(): void {
    this.editRateSub?.unsubscribe();
    this.isLoadingEditRate.set(false);
    this.editingExpenseId.set(null);
  }

  protected saveBudgetTotal(): void {
    const current = this.trip();
    if (!current) return;
    this.tripService.updateTripBudgetTotal(
      current.id,
      Math.max(0, Number(this.newBudgetTotal()) || 0),
    );
    this.showEditBudget.set(false);
  }

  protected startEditBudget(): void {
    this.newBudgetTotal.set(this.trip()?.budget?.total ?? 0);
    this.showEditBudget.set(true);
  }

  protected addExpense(): void {
    const current = this.trip();
    if (!current || !this.canAddExpense()) return;

    const currency = this.newExpenseCurrency();
    const isForeign = currency !== this.homeCurrency();

    this.tripService.addTripExpense(current.id, {
      amount: this.newExpenseAmount()!,
      category: this.newExpenseCategory(),
      description: this.newExpenseDesc().trim(),
      date: new Date().toISOString(),
      currency: isForeign ? currency : undefined,
      exchangeRate: isForeign ? this.newExpenseRate() ?? undefined : undefined,
    });
    this.newRateSub?.unsubscribe();
    this.newExpenseAmount.set(null);
    this.newExpenseDesc.set('');
    this.newExpenseCurrency.set(this.homeCurrency());
    this.newExpenseRate.set(null);
    this.newRateSource.set(null);
    this.isLoadingNewRate.set(false);
    this.showAddExpense.set(false);
  }

  protected startEditExpense(expense: Expense): void {
    this.closeAddExpense();
    this.editRateSub?.unsubscribe();
    const home = this.homeCurrency();
    const expCurr = expense.currency?.trim().toUpperCase() || home;
    this.editExpenseAmount.set(expense.amount);
    this.editExpenseCategory.set(expense.category);
    this.editExpenseDesc.set(expense.description);
    this.editExpenseCurrency.set(expCurr);
    this.editExpenseRate.set(
      expCurr !== home ? expense.exchangeRate ?? null : null,
    );
    this.editRateSource.set(null);
    this.isLoadingEditRate.set(false);
    this.editingExpenseId.set(expense.id);
    if (expCurr !== home && !expense.exchangeRate) {
      this.onEditExpenseCurrencyChange(expCurr);
    }
  }

  protected saveExpenseEdit(expenseId: string): void {
    const current = this.trip();
    if (!current || !this.canSaveExpenseEdit()) return;
    const currency = this.editExpenseCurrency();
    const isForeign = currency !== this.homeCurrency();
    this.tripService.updateTripExpense(current.id, expenseId, {
      amount: this.editExpenseAmount()!,
      category: this.editExpenseCategory(),
      description: this.editExpenseDesc(),
      currency,
      exchangeRate: isForeign ? this.editExpenseRate() ?? undefined : undefined,
    });
    this.editRateSub?.unsubscribe();
    this.editingExpenseId.set(null);
  }

  protected removeExpense(expenseId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removeTripExpense(current.id, expenseId);
    }
  }

  // --- Documents ---
  protected onNewDocFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.newDocFileError.set('');
    const err = this.mediaStorage.validateDocumentFile(file);
    if (err === 'invalidType') {
      this.newDocFileError.set(this.i18n.t('docs.invalidAttachmentType'));
      return;
    }
    if (err === 'tooLarge') {
      this.newDocFileError.set(this.i18n.t('docs.attachmentTooLarge'));
      return;
    }
    this.newDocFile.set(file);
  }

  protected onEditDocFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.editDocFileError.set('');
    const err = this.mediaStorage.validateDocumentFile(file);
    if (err === 'invalidType') {
      this.editDocFileError.set(this.i18n.t('docs.invalidAttachmentType'));
      return;
    }
    if (err === 'tooLarge') {
      this.editDocFileError.set(this.i18n.t('docs.attachmentTooLarge'));
      return;
    }
    this.editDocNewFile.set(file);
  }

  protected removeEditDocAttachment(): void {
    this.editDocNewFile.set(null);
    this.editDocMediaId.set(undefined);
    this.editDocFileName.set(undefined);
    this.editDocMimeType.set(undefined);
    this.editDocSizeBytes.set(undefined);
    this.editDocFileError.set('');
  }

  protected cancelAddDocument(): void {
    this.newDocFile.set(null);
    this.newDocFileError.set('');
    this.showAddDocument.set(false);
  }

  protected cancelEditDocument(): void {
    this.editDocNewFile.set(null);
    this.editDocFileError.set('');
    this.editingDocId.set(null);
  }

  protected async addDocument(): Promise<void> {
    const current = this.trip();
    const title = this.newDocTitle().trim();
    if (!current || !title || this.isSavingDoc()) return;

    this.isSavingDoc.set(true);
    try {
      let mediaMeta:
        | {mediaId: string; fileName: string; mimeType: string; sizeBytes: number}
        | undefined;
      const pendingFile = this.newDocFile();
      if (pendingFile) {
        mediaMeta = await this.mediaStorage.saveDocumentFile(pendingFile);
      }
      this.tripService.addTripDocument(current.id, {
        title,
        type: this.newDocType(),
        referenceNumber: this.newDocRef().trim() || undefined,
        url: this.newDocUrl().trim() || undefined,
        notes: this.newDocNotes().trim() || undefined,
        mediaId: mediaMeta?.mediaId,
        fileName: mediaMeta?.fileName,
        mimeType: mediaMeta?.mimeType,
        sizeBytes: mediaMeta?.sizeBytes,
      });
      this.newDocTitle.set('');
      this.newDocRef.set('');
      this.newDocUrl.set('');
      this.newDocNotes.set('');
      this.newDocFile.set(null);
      this.newDocFileError.set('');
      this.showAddDocument.set(false);
    } finally {
      this.isSavingDoc.set(false);
    }
  }

  protected startEditDocument(doc: TripDocument): void {
    this.cancelAddDocument();
    this.editDocType.set(doc.type);
    this.editDocTitle.set(doc.title);
    this.editDocRef.set(doc.referenceNumber ?? '');
    this.editDocUrl.set(doc.url ?? '');
    this.editDocNotes.set(doc.notes ?? '');
    this.editDocMediaId.set(doc.mediaId);
    this.editDocFileName.set(doc.fileName);
    this.editDocMimeType.set(doc.mimeType);
    this.editDocSizeBytes.set(doc.sizeBytes);
    this.editDocNewFile.set(null);
    this.editDocFileError.set('');
    this.editingDocId.set(doc.id);
  }

  protected async saveDocumentEdit(docId: string): Promise<void> {
    const current = this.trip();
    if (!current || !this.editDocTitle().trim() || this.isSavingDoc()) return;

    this.isSavingDoc.set(true);
    try {
      let mediaId = this.editDocMediaId();
      let fileName = this.editDocFileName();
      let mimeType = this.editDocMimeType();
      let sizeBytes = this.editDocSizeBytes();

      const pendingFile = this.editDocNewFile();
      if (pendingFile) {
        const saved = await this.mediaStorage.saveDocumentFile(pendingFile);
        mediaId = saved.mediaId;
        fileName = saved.fileName;
        mimeType = saved.mimeType;
        sizeBytes = saved.sizeBytes;
      }

      this.tripService.updateTripDocument(current.id, docId, {
        type: this.editDocType(),
        title: this.editDocTitle(),
        referenceNumber: this.editDocRef(),
        url: this.editDocUrl(),
        notes: this.editDocNotes(),
        mediaId,
        fileName,
        mimeType,
        sizeBytes,
      });
      this.editDocNewFile.set(null);
      this.editDocFileError.set('');
      this.editingDocId.set(null);
    } finally {
      this.isSavingDoc.set(false);
    }
  }

  protected async openDocumentPreview(doc: TripDocument): Promise<void> {
    if (!doc.mediaId) return;
    this.previewDoc.set(doc);
    this.previewDocBlobUrl.set(null);
    this.previewDocSafeUrl.set(null);
    this.isLoadingDocPreview.set(true);
    try {
      const blobUrl = await this.mediaStorage.ensureObjectUrl(doc.mediaId);
      if (blobUrl && blobUrl.startsWith('blob:')) {
        this.previewDocBlobUrl.set(blobUrl);
        this.previewDocSafeUrl.set(
          this.sanitizer.bypassSecurityTrustResourceUrl(blobUrl),
        );
      }
    } finally {
      this.isLoadingDocPreview.set(false);
    }
  }

  protected closeDocumentPreview(): void {
    this.previewDoc.set(null);
    this.previewDocBlobUrl.set(null);
    this.previewDocSafeUrl.set(null);
    this.isLoadingDocPreview.set(false);
  }

  protected async downloadDocumentAttachment(doc: TripDocument): Promise<void> {
    if (!doc.mediaId) return;
    const blobUrl = await this.mediaStorage.ensureObjectUrl(doc.mediaId);
    if (!blobUrl || !blobUrl.startsWith('blob:')) return;
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = doc.fileName || `${doc.title}`;
    link.click();
  }

  protected removeDocument(docId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removeTripDocument(current.id, docId);
    }
  }

  // --- Locations / Links / Photos ---
  protected editLocation(locationId: string): void {
    this.editingLocationId.set(locationId);
    this.showAddLocationModal.set(true);
  }

  protected closeLocationModal(): void {
    this.showAddLocationModal.set(false);
    this.selectedCoordinates.set(null);
    this.editingLocationId.set(null);
  }

  protected editLink(linkId: string): void {
    this.editingLinkId.set(linkId);
    this.showAddLinkModal.set(true);
  }

  protected closeLinkModal(): void {
    this.showAddLinkModal.set(false);
    this.editingLinkId.set(null);
  }

  protected editPhoto(photoId: string): void {
    this.editingPhotoId.set(photoId);
    this.showAddPhotoModal.set(true);
  }

  protected closePhotoModal(): void {
    this.showAddPhotoModal.set(false);
    this.editingPhotoId.set(null);
  }

  protected removeLocation(locationId: string): void {
    const tripId = this.id();
    if (tripId) {
      this.tripService.removeLocation(tripId, locationId);
    }
  }

  protected dropLocation(event: CdkDragDrop<unknown[]>): void {
    const tripId = this.id();
    if (tripId && event.previousIndex !== event.currentIndex) {
      this.tripService.reorderLocations(
        tripId,
        event.previousIndex,
        event.currentIndex,
      );
    }
  }

  protected removeLink(linkId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.updateTrip({
        ...current,
        links: current.links.filter(l => l.id !== linkId),
      });
    }
  }

  protected removePhoto(photoId: string): void {
    const current = this.trip();
    if (current) {
      this.tripService.removeTripPhoto(current.id, photoId);
    }
  }

  protected onMapClick(coords: {lat: number; lng: number}): void {
    this.selectedCoordinates.set(coords);
    this.showAddLocationModal.set(true);
  }

  protected deleteTrip(): void {
    const tripId = this.id();
    if (tripId) {
      this.tripService.deleteTrip(tripId);
      void this.router.navigate(['/']);
    }
  }
}
