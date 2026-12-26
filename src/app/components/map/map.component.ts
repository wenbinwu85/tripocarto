import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router} from '@angular/router';
import type * as MapLibreGL from 'maplibre-gl';
import type {Subscription} from 'rxjs';
import {BucketList, Location, Trip} from '../../models/trip.model';
import {I18nService} from '../../services/i18n.service';
import {RoutingService} from '../../services/routing.service';
import {ThemeService} from '../../services/theme.service';
import {UnitsService} from '../../services/units.service';
import {WeatherService} from '../../services/weather.service';
import {
  buildActivityConnectorGeoJson,
  collectTripActivityPins,
} from '../../utils/activity-map.utils';
import {
  buildGeodesicCoordinates,
  haversineDistanceKm,
} from '../../utils/geo.utils';
import {
  ZH_MAP_LABEL_EXPRESSION,
  expressionReferencesName,
  resolveBeforeOverlayLayerId,
} from '../../utils/map-style.utils';
import {escapeHtml, sanitizeHexColor} from '../../utils/sanitize.utils';
import {TranslationKey} from '../../i18n/en';

export type BasemapStyle =
  | 'bright'
  | 'liberty'
  | 'positron'
  | 'dark'
  | 'satellite';

export interface MapFitPadding {
  topLeft: [number, number];
  bottomRight: [number, number];
}

export interface FocusedCoordinate {
  lat: number;
  lng: number;
  seq: number;
  zoom?: number;
}

interface RouteLineFeature {
  type: 'Feature';
  properties: {
    tripId: string;
    color: string;
    styleKind: 'solid' | 'planned' | 'flight';
    focused: boolean;
    dimmed: boolean;
  };
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

interface RouteFeatureCollection {
  type: 'FeatureCollection';
  features: RouteLineFeature[];
}

const MAP_STYLE_STORAGE_KEY = 'tripocarto_map_style_v1';
const ROUTES_SOURCE_ID = 'tripocarto-trip-routes';
const ROUTES_SOLID_LAYER_ID = 'tripocarto-routes-solid';
const ROUTES_PLANNED_LAYER_ID = 'tripocarto-routes-planned';
const ROUTES_FLIGHT_LAYER_ID = 'tripocarto-routes-flight';
const ACTIVITY_CONNECTORS_SOURCE_ID = 'tripocarto-activity-connectors';
const ACTIVITY_SPOKES_LAYER_ID = 'tripocarto-activity-spokes';
const ACTIVITY_CHAIN_LAYER_ID = 'tripocarto-activity-chain';
const COUNTRIES_SOURCE_ID = 'tripocarto-countries-source';
const COUNTRIES_FILL_LAYER_ID = 'tripocarto-countries-fill';
const COUNTRIES_OUTLINE_LAYER_ID = 'tripocarto-countries-outline';
const MAPLIBRE_CSS_LINK_ID = 'maplibre-gl-css';
const MAX_UNCACHED_LEGS_PER_SYNC = 6;
const GEODESIC_THRESHOLD_KM = 200;
export const DEFAULT_STOP_FOCUS_ZOOM = 13;

const ESRI_ATTRIBUTION =
  'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, USGS, &copy; OpenStreetMap contributors';

const BASEMAP_OPTIONS: {id: BasemapStyle; labelKey: TranslationKey}[] = [
  {id: 'bright', labelKey: 'map.styleBright'},
  {id: 'liberty', labelKey: 'map.styleLiberty'},
  {id: 'positron', labelKey: 'map.stylePositron'},
  {id: 'dark', labelKey: 'map.styleDark'},
  {id: 'satellite', labelKey: 'map.styleSatellite'},
];

const SATELLITE_STYLE: MapLibreGL.StyleSpecification = {
  version: 8,
  sources: {
    'esri-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: ESRI_ATTRIBUTION,
    },
    'esri-labels': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
    },
  },
  layers: [
    {
      id: 'esri-imagery-layer',
      type: 'raster',
      source: 'esri-imagery',
    },
    {
      id: 'esri-labels-layer',
      type: 'raster',
      source: 'esri-labels',
    },
  ],
};

function isBasemapStyle(value: string | null): value is BasemapStyle {
  return (
    value === 'bright' ||
    value === 'liberty' ||
    value === 'positron' ||
    value === 'dark' ||
    value === 'satellite'
  );
}

function formatCoord(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lng).toFixed(2)}°${lngDir}`;
}

@Component({
  selector: 'app-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'isStyleMenuOpen.set(false)',
  },
  template: `
    <div
      class="relative h-full w-full overflow-hidden"
      [class.tripocarto-map--dark]="isDarkBasemap()"
    >
      <div #mapContainer class="h-full w-full"></div>

      <!-- Bottom-Center Cartographic Telemetry Pill -->
      <div
        data-map-controls
        class="hud-glass pointer-events-none fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-3 rounded-full px-3.5 py-1.5 text-[11px] text-slate-700 sm:flex"
        aria-hidden="true"
      >
        @if (showCountryOverlay()) {
          <span class="flex items-center gap-2.5 font-medium text-slate-700">
            <span class="flex items-center gap-1">
              <span class="h-2 w-2 rounded-full bg-teal-600"></span>
              <span>{{ i18n.t('map.legendVisited', {count: visitedCountryCodes().length}) }}</span>
            </span>
            <span class="flex items-center gap-1">
              <span class="h-2 w-2 rounded-full bg-[#d95d39]"></span>
              <span>{{ i18n.t('map.legendPlanned', {count: plannedCountryCodes().length}) }}</span>
            </span>
          </span>
          <span class="h-3.5 w-px bg-slate-900/15"></span>
        }
        @if (hintText()) {
          <span class="flex items-center gap-1.5 font-medium text-slate-800">
            <span class="material-icons text-[14px] leading-none text-[#d95d39]">
              touch_app
            </span>
            <span>{{ hintText() }}</span>
          </span>
          <span class="h-3.5 w-px bg-slate-900/15"></span>
        }
        <span class="font-mono text-[10.5px] tracking-tight tabular-nums text-slate-600">
          {{ telemetryLabel() }}
        </span>
      </div>

      <!-- Unified Bottom-Right Glass Control Dock -->
      <div
        data-map-controls
        class="pointer-events-auto fixed right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-end gap-2 sm:right-4 sm:bottom-8 sm:flex-row sm:items-center"
      >
        <!-- Mobile Compact Style Switcher -->
        <div class="relative sm:hidden" data-style-menu>
          @if (isStyleMenuOpen()) {
            <div
              class="hud-glass-elevated hud-enter absolute right-full bottom-0 mr-2 flex min-w-[132px] flex-col gap-0.5 rounded-2xl p-1.5"
              role="group"
              [attr.aria-label]="i18n.t('map.styleGroupAria')"
            >
              @for (option of basemapOptions; track option.id) {
                <button
                  type="button"
                  (click)="setBasemap(option.id)"
                  class="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-xl px-3.5 text-left text-xs font-semibold transition-colors active:scale-95"
                  [class]="
                    basemapStyle() === option.id
                      ? 'bg-slate-900 text-[#fcfbf8] shadow-sm'
                      : 'text-slate-700 hover:bg-slate-900/5 hover:text-slate-950'
                  "
                >
                  <span>{{ i18n.t(option.labelKey) }}</span>
                </button>
              }
            </div>
          }
          <button
            type="button"
            (click)="isStyleMenuOpen.update(v => !v)"
            class="hud-glass flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl text-slate-700 transition-colors hover:text-slate-950 active:scale-95"
            [title]="i18n.t('map.styleGroupAria')"
            [attr.aria-label]="i18n.t('map.styleGroupAria')"
            [attr.aria-expanded]="isStyleMenuOpen()"
          >
            <span class="material-icons text-[20px] leading-none">layers</span>
          </button>
        </div>

        <!-- Tablet/Desktop Horizontal Style Switcher Pill -->
        <div
          class="hud-glass hidden items-center gap-0.5 rounded-full p-1 sm:flex"
          role="group"
          [attr.aria-label]="i18n.t('map.styleGroupAria')"
        >
          @for (option of basemapOptions; track option.id) {
            <button
              type="button"
              (click)="setBasemap(option.id)"
              class="min-h-8 cursor-pointer rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors"
              [class]="
                basemapStyle() === option.id
                  ? 'bg-slate-900 text-[#fcfbf8] shadow-sm'
                  : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900'
              "
            >
              {{ i18n.t(option.labelKey) }}
            </button>
          }
        </div>

        <!-- Zoom & Reframe Glass Pill -->
        <div
          class="hud-glass flex flex-col items-center overflow-hidden rounded-2xl p-0.5"
          role="group"
          [attr.aria-label]="i18n.t('map.zoomGroupAria')"
        >
          <button
            type="button"
            (click)="zoomIn()"
            class="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-slate-950 active:scale-95 sm:h-9 sm:w-9"
            [title]="i18n.t('map.zoomIn')"
            [attr.aria-label]="i18n.t('map.zoomIn')"
          >
            <span class="material-icons text-[20px] leading-none sm:text-[17px]">add</span>
          </button>
          <div class="h-px w-5 bg-slate-900/10 sm:w-4"></div>
          <button
            type="button"
            (click)="zoomOut()"
            class="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-slate-950 active:scale-95 sm:h-9 sm:w-9"
            [title]="i18n.t('map.zoomOut')"
            [attr.aria-label]="i18n.t('map.zoomOut')"
          >
            <span class="material-icons text-[20px] leading-none sm:text-[17px]">remove</span>
          </button>
          <div class="h-px w-5 bg-slate-900/10 sm:w-4"></div>
          <button
            type="button"
            (click)="recenterView()"
            class="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-[#d95d39] active:scale-95 sm:h-9 sm:w-9"
            [title]="i18n.t('map.fitAllRoutes')"
            [attr.aria-label]="i18n.t('map.fitAllRoutes')"
          >
            <span class="material-icons text-[19px] leading-none sm:text-[16px]">
              center_focus_strong
            </span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
    `,
  ],
})
export class MapComponent implements OnInit, OnDestroy {
  readonly mapContainer =
    viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  readonly trips = input<Trip[]>([]);
  readonly bucketLists = input<BucketList[]>([]);
  readonly focusedTripId = input<string | null>(null);
  readonly fitPadding = input<MapFitPadding>({
    topLeft: [50, 50],
    bottomRight: [50, 50],
  });
  readonly focusedCoordinate = input<FocusedCoordinate | null>(null);
  readonly highlightedLocationIds = input<string[]>([]);
  readonly hintText = input<string | null>(null);
  readonly showCountryOverlay = input<boolean>(false);
  readonly visitedCountryCodes = input<string[]>([]);
  readonly plannedCountryCodes = input<string[]>([]);
  readonly showActivityPins = input<boolean>(false);
  readonly activeItineraryDayId = input<string | null>(null);

  readonly mapClick = output<{lat: number; lng: number}>();

  private readonly platformId = inject(PLATFORM_ID);
  private readonly routingService = inject(RoutingService);
  private readonly themeService = inject(ThemeService);
  private readonly units = inject(UnitsService);
  private readonly weatherService = inject(WeatherService);
  private readonly router = inject(Router);
  readonly i18n = inject(I18nService);

  private lastLightStyle: 'bright' | 'liberty' | 'positron' = 'bright';
  private lastThemeDark: boolean | null = null;

  protected readonly basemapOptions = BASEMAP_OPTIONS;
  protected readonly isStyleMenuOpen = signal(false);
  protected readonly basemapStyle = signal<BasemapStyle>(
    this.loadInitialStyle(),
  );
  protected readonly isDarkBasemap = computed(
    () =>
      this.basemapStyle() === 'dark' || this.basemapStyle() === 'satellite',
  );

  private readonly pointerCoords = signal<{lat: number; lng: number} | null>(
    null,
  );
  private readonly centerCoords = signal<{lat: number; lng: number}>({
    lat: 20,
    lng: 0,
  });
  private readonly currentZoom = signal(1.8);

  protected readonly telemetryLabel = computed(() => {
    const coords = this.pointerCoords() ?? this.centerCoords();
    return `${formatCoord(coords.lat, coords.lng)} · Z${this.currentZoom().toFixed(1)}`;
  });

  private readonly mapReady = signal(false);
  private maplibregl: typeof MapLibreGL | null = null;
  private map: MapLibreGL.Map | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private readonly weatherSubscriptions = new Set<Subscription>();
  private readonly inFlightWeather = new Set<string>();
  private readonly weatherHtmlCache = new Map<string, string>();
  private readonly routeSubscriptions = new Set<Subscription>();
  private readonly pendingRouteKeys = new Set<string>();
  private readonly originalLabelExpressions = new Map<string, unknown>();
  private countriesGeoJson: Record<string, unknown> | null = null;
  private countriesFetchPromise: Promise<Record<string, unknown> | null> | null =
    null;

  private markers: {
    marker: MapLibreGL.Marker;
    dot: HTMLDivElement;
    tripId: string | null;
    locationId: string | null;
    isBucketList: boolean;
    lngLat: [number, number];
  }[] = [];

  private activityMarkers: {
    marker: MapLibreGL.Marker;
    pinEl: HTMLDivElement;
    dayId: string;
    orderInDay: number;
    lngLat: [number, number];
  }[] = [];

  private lastTripsRef: Trip[] | null = null;
  private lastBucketListsRef: BucketList[] | null = null;
  private lastCoordinateSeq: number | null = null;
  private lastActiveDayId: string | null = null;
  private lastShowActivityPins = false;
  private lastLocale = this.i18n.locale();
  private lastTempUnit = this.units.temperatureUnit();
  private hasInitializedFocus = false;
  private lastFocusedTripId: string | null = null;
  private lastFitPadding: MapFitPadding | null = null;
  private lastLocationsSignature = '';
  private isCoordinateFocused = false;
  private lastFocusedCoord: {
    lat: number;
    lng: number;
    targetZoom: number;
  } | null = null;

  constructor() {
    effect(() => {
      const isDark = this.themeService.isDark();
      if (this.lastThemeDark === null) {
        this.lastThemeDark = isDark;
        return;
      }
      if (isDark === this.lastThemeDark) return;
      this.lastThemeDark = isDark;

      const current = this.basemapStyle();
      if (
        isDark &&
        (current === 'bright' ||
          current === 'liberty' ||
          current === 'positron')
      ) {
        this.lastLightStyle = current;
        this.setBasemap('dark');
      } else if (!isDark && current === 'dark') {
        this.setBasemap(this.lastLightStyle);
      }
    });

    effect(() => {
      const ready = this.mapReady();
      const currentTrips = this.trips();
      const currentBucketLists = this.bucketLists();
      const focusId = this.focusedTripId();
      const padding = this.fitPadding();
      const showPins = this.showActivityPins();

      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }

      const dataChanged =
        this.lastTripsRef !== currentTrips ||
        this.lastBucketListsRef !== currentBucketLists;
      const showPinsChanged = this.lastShowActivityPins !== showPins;
      const focusIdChanged =
        !this.hasInitializedFocus || this.lastFocusedTripId !== focusId;
      const paddingChanged =
        !this.lastFitPadding ||
        this.lastFitPadding.topLeft[0] !== padding.topLeft[0] ||
        this.lastFitPadding.topLeft[1] !== padding.topLeft[1] ||
        this.lastFitPadding.bottomRight[0] !== padding.bottomRight[0] ||
        this.lastFitPadding.bottomRight[1] !== padding.bottomRight[1];

      if (dataChanged || showPinsChanged) {
        this.renderMarkers(currentTrips, currentBucketLists);
        this.lastTripsRef = currentTrips;
        this.lastBucketListsRef = currentBucketLists;
        this.lastShowActivityPins = showPins;
      }

      const locationsSignature = dataChanged
        ? this.buildLocationsSignature(currentTrips, currentBucketLists)
        : this.lastLocationsSignature;
      const locationsChanged =
        !this.hasInitializedFocus ||
        locationsSignature !== this.lastLocationsSignature;
      const firstRun = !this.hasInitializedFocus;

      this.lastFocusedTripId = focusId;
      this.lastFitPadding = padding;
      this.lastLocationsSignature = locationsSignature;
      this.hasInitializedFocus = true;

      if (focusIdChanged || (locationsChanged && !firstRun)) {
        this.isCoordinateFocused = false;
        this.lastFocusedCoord = null;
      }

      if (this.activeItineraryDayId() || this.isCoordinateFocused) {
        this.syncRouteLayers();
        this.syncActivityConnectorLayers();
        this.applyMarkerFocusStyles(focusId);
        this.applyActivityMarkerStyles();
        if (this.isCoordinateFocused && paddingChanged) {
          if (this.lastFocusedCoord) {
            this.map.easeTo({
              center: [this.lastFocusedCoord.lng, this.lastFocusedCoord.lat],
              zoom: Math.max(
                this.map.getZoom(),
                this.lastFocusedCoord.targetZoom,
              ),
              padding: this.clampPadding(padding),
              duration: 300,
            });
          } else {
            this.map.easeTo({
              padding: this.clampPadding(padding),
              duration: 300,
            });
          }
        }
      } else if (
        firstRun ||
        focusIdChanged ||
        locationsChanged ||
        paddingChanged
      ) {
        this.updateFocus(focusId, padding);
      } else {
        this.syncRouteLayers();
        this.syncActivityConnectorLayers();
        this.applyMarkerFocusStyles(focusId);
        this.applyActivityMarkerStyles();
      }
    });

    effect(() => {
      const ready = this.mapReady();
      const dayId = this.activeItineraryDayId();
      this.showActivityPins();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      this.syncActivityConnectorLayers();
      this.applyActivityMarkerStyles();
      if (dayId !== this.lastActiveDayId) {
        const hadPrev = this.lastActiveDayId !== null;
        this.lastActiveDayId = dayId;
        this.isCoordinateFocused = false;
        this.lastFocusedCoord = null;
        if (dayId) {
          this.fitToActiveDay(dayId);
        } else if (hadPrev) {
          this.updateFocus(this.focusedTripId(), this.fitPadding());
        }
      }
    });

    effect(() => {
      const ready = this.mapReady();
      const activeLocale = this.i18n.locale();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      if (activeLocale === this.lastLocale) return;
      this.lastLocale = activeLocale;
      this.weatherHtmlCache.clear();
      this.applyMapLabelLanguage();
      this.renderMarkers(this.trips(), this.bucketLists());
      this.applyMarkerFocusStyles(this.focusedTripId());
    });

    effect(() => {
      const ready = this.mapReady();
      const unit = this.units.temperatureUnit();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      if (unit === this.lastTempUnit) return;
      this.lastTempUnit = unit;
      this.weatherHtmlCache.clear();
      this.renderMarkers(this.trips(), this.bucketLists());
      this.applyMarkerFocusStyles(this.focusedTripId());
    });

    effect(() => {
      const ready = this.mapReady();
      this.showCountryOverlay();
      this.visitedCountryCodes();
      this.plannedCountryCodes();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      void this.syncCountryOverlay();
    });

    effect(() => {
      const ready = this.mapReady();
      this.highlightedLocationIds();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      this.applyMarkerFocusStyles(this.focusedTripId());
    });

    effect(() => {
      const ready = this.mapReady();
      const coord = this.focusedCoordinate();
      if (!ready || !this.map || !coord || coord.seq === this.lastCoordinateSeq) {
        return;
      }
      this.lastCoordinateSeq = coord.seq;
      const targetZoom = coord.zoom ?? DEFAULT_STOP_FOCUS_ZOOM;
      this.isCoordinateFocused = true;
      this.lastFocusedCoord = {
        lat: coord.lat,
        lng: coord.lng,
        targetZoom,
      };
      this.map.flyTo({
        center: [coord.lng, coord.lat],
        zoom: Math.max(this.map.getZoom(), targetZoom),
        duration: 700,
        padding: this.clampPadding(this.fitPadding()),
      });
    });
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      void this.initMap();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.clearWeatherSubscriptions();
    this.clearRouteSubscriptions();
    this.clearMarkers();
    this.map?.remove();
    this.map = null;
  }

  protected onDocumentClick(event: Event): void {
    if (!this.isStyleMenuOpen()) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('[data-style-menu]')) {
      this.isStyleMenuOpen.set(false);
    }
  }

  protected setBasemap(style: BasemapStyle): void {
    this.isStyleMenuOpen.set(false);
    if (this.basemapStyle() === style) return;
    if (style === 'bright' || style === 'liberty' || style === 'positron') {
      this.lastLightStyle = style;
    }
    this.basemapStyle.set(style);
    try {
      localStorage.setItem(MAP_STYLE_STORAGE_KEY, style);
    } catch {
      // Ignore storage errors in private mode or quota limits
    }
    this.originalLabelExpressions.clear();
    this.map?.setStyle(this.getStyleSpec(style));
  }

  protected zoomIn(): void {
    this.lastFocusedCoord = null;
    this.map?.zoomIn({duration: 240});
  }

  protected zoomOut(): void {
    this.lastFocusedCoord = null;
    this.map?.zoomOut({duration: 240});
  }

  protected recenterView(): void {
    this.isCoordinateFocused = false;
    this.lastFocusedCoord = null;
    this.updateFocus(this.focusedTripId(), this.fitPadding());
  }

  private loadInitialStyle(): BasemapStyle {
    if (!isPlatformBrowser(this.platformId)) {
      return 'bright';
    }
    try {
      const saved = localStorage.getItem(MAP_STYLE_STORAGE_KEY);
      if (isBasemapStyle(saved)) {
        if (
          saved === 'bright' ||
          saved === 'liberty' ||
          saved === 'positron'
        ) {
          this.lastLightStyle = saved;
        }
        return saved;
      }
      return this.themeService.isDark() ? 'dark' : 'bright';
    } catch {
      return this.themeService.isDark() ? 'dark' : 'bright';
    }
  }

  private ensureMapLibreStyles(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return Promise.resolve();
    if (document.getElementById(MAPLIBRE_CSS_LINK_ID)) {
      return Promise.resolve();
    }

    return new Promise<void>(resolve => {
      const link = document.createElement('link');
      link.id = MAPLIBRE_CSS_LINK_ID;
      link.rel = 'stylesheet';
      link.href = new URL('maplibre-gl.css', document.baseURI).href;

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve();
      };

      const timeoutId = setTimeout(finish, 3000);
      link.addEventListener('load', finish, {once: true});
      link.addEventListener('error', finish, {once: true});
      document.head.prepend(link);
    });
  }

  private getStyleSpec(
    style: BasemapStyle,
  ): string | MapLibreGL.StyleSpecification {
    switch (style) {
      case 'liberty':
        return 'https://tiles.openfreemap.org/styles/liberty';
      case 'positron':
        return 'https://tiles.openfreemap.org/styles/positron';
      case 'dark':
        return 'https://tiles.openfreemap.org/styles/dark';
      case 'satellite':
        return SATELLITE_STYLE;
      case 'bright':
      default:
        return 'https://tiles.openfreemap.org/styles/bright';
    }
  }

  private async initMap(): Promise<void> {
    const [maplibregl] = await Promise.all([
      import('maplibre-gl'),
      this.ensureMapLibreStyles(),
    ]);
    if (this.destroyed) return;

    this.maplibregl = maplibregl;
    maplibregl.setWorkerUrl(
      new URL('maplibre-gl-worker.mjs', document.baseURI).href,
    );

    const container = this.mapContainer().nativeElement;
    const map = new maplibregl.Map({
      container,
      style: this.getStyleSpec(this.basemapStyle()),
      center: [0, 20],
      zoom: 1.8,
      minZoom: 1,
      maxZoom: 22,
      pixelRatio: Math.max(window.devicePixelRatio || 1, 2),
      renderWorldCopies: true,
      dragRotate: false,
      pitchWithRotate: false,
      localIdeographFontFamily:
        "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
    });

    map.touchZoomRotate.disableRotation();

    map.on('style.load', () => {
      this.applyMapLabelLanguage();
      this.syncRouteLayers(true);
      this.syncActivityConnectorLayers(true);
      void this.syncCountryOverlay(true);
    });

    map.on('load', () => {
      this.applyMapLabelLanguage();
      this.syncRouteLayers(true);
      this.syncActivityConnectorLayers(true);
      void this.syncCountryOverlay(true);
    });

    map.on('mousemove', (e: MapLibreGL.MapMouseEvent) => {
      this.pointerCoords.set({lat: e.lngLat.lat, lng: e.lngLat.lng});
    });

    map.on('mouseout', () => {
      this.pointerCoords.set(null);
    });

    map.on('movestart', (e: MapLibreGL.MapMovementEvent) => {
      if (e.originalEvent) {
        this.lastFocusedCoord = null;
      }
    });

    const syncCenter = () => {
      const center = map.getCenter();
      this.centerCoords.set({lat: center.lat, lng: center.lng});
    };
    const syncZoom = () => {
      this.currentZoom.set(map.getZoom());
    };

    map.on('move', syncCenter);
    map.on('moveend', syncCenter);
    map.on('zoom', syncZoom);
    map.on('zoomend', syncZoom);

    map.on('click', (e: MapLibreGL.MapMouseEvent) => {
      const target = e.originalEvent.target as HTMLElement | null;
      if (
        target?.closest(
          '.maplibregl-marker, .maplibregl-popup, .maplibregl-ctrl, [data-map-controls]',
        )
      ) {
        return;
      }
      this.mapClick.emit({lat: e.lngLat.lat, lng: e.lngLat.lng});
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.map?.resize();
      });
      this.resizeObserver.observe(container);
    }

    this.map = map;
    this.mapReady.set(true);
  }

  private buildRouteGeoJson(
    trips: Trip[],
    focusId: string | null,
  ): RouteFeatureCollection {
    const features: RouteLineFeature[] = [];
    let scheduledUncachedLegs = 0;

    for (const trip of trips) {
      if (trip.locations.length < 2) continue;

      const sortedLocations = [...trip.locations].sort(
        (a, b) => a.order - b.order,
      );
      const isFocused = focusId === trip.id;
      const isDimmed = focusId !== null && !isFocused;
      const color = sanitizeHexColor(trip.color);

      for (let i = 1; i < sortedLocations.length; i++) {
        const from = sortedLocations[i - 1];
        const to = sortedLocations[i];
        const mode = to.transportMode;
        let coordinates: [number, number][];
        let styleKind: 'solid' | 'planned' | 'flight';

        if (mode === 'flight') {
          coordinates = buildGeodesicCoordinates(from, to);
          styleKind = 'flight';
        } else if (mode === 'drive' || mode === 'walk') {
          const cached = this.routingService.getCachedLegRoute(from, to, mode);
          if (cached) {
            coordinates = cached.coordinates;
          } else {
            coordinates =
              haversineDistanceKm(from, to) > GEODESIC_THRESHOLD_KM
                ? buildGeodesicCoordinates(from, to)
                : [
                    [from.lng, from.lat],
                    [to.lng, to.lat],
                  ];
            const reqKey = `${mode}:${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
            if (
              scheduledUncachedLegs < MAX_UNCACHED_LEGS_PER_SYNC &&
              !this.pendingRouteKeys.has(reqKey)
            ) {
              scheduledUncachedLegs += 1;
              this.pendingRouteKeys.add(reqKey);
              const sub = this.routingService
                .getLegRoute(from, to, mode)
                .subscribe({
                  next: route => {
                    this.pendingRouteKeys.delete(reqKey);
                    this.routeSubscriptions.delete(sub);
                    if (route && !this.destroyed) {
                      this.syncRouteLayers();
                    }
                  },
                  error: () => {
                    this.pendingRouteKeys.delete(reqKey);
                    this.routeSubscriptions.delete(sub);
                  },
                });
              this.routeSubscriptions.add(sub);
            }
          }
          styleKind = trip.status === 'planned' ? 'planned' : 'solid';
        } else {
          coordinates =
            haversineDistanceKm(from, to) > GEODESIC_THRESHOLD_KM
              ? buildGeodesicCoordinates(from, to)
              : [
                  [from.lng, from.lat],
                  [to.lng, to.lat],
                ];
          styleKind = trip.status === 'planned' ? 'planned' : 'solid';
        }

        features.push({
          type: 'Feature',
          properties: {
            tripId: trip.id,
            color,
            styleKind,
            focused: isFocused,
            dimmed: isDimmed,
          },
          geometry: {
            type: 'LineString',
            coordinates,
          },
        });
      }
    }

    return {
      type: 'FeatureCollection',
      features,
    };
  }

  private syncRouteLayers(forceStyleReady = false): void {
    const map = this.map;
    if (!map) return;
    if (!forceStyleReady && !map.isStyleLoaded()) return;

    const data = this.buildRouteGeoJson(this.trips(), this.focusedTripId());
    const existingSource = map.getSource(ROUTES_SOURCE_ID) as
      | MapLibreGL.GeoJSONSource
      | undefined;

    if (existingSource) {
      existingSource.setData(data);
      return;
    }

    if (!map.getStyle()) return;

    map.addSource(ROUTES_SOURCE_ID, {
      type: 'geojson',
      data,
    });

    map.addLayer({
      id: ROUTES_SOLID_LAYER_ID,
      type: 'line',
      source: ROUTES_SOURCE_ID,
      filter: ['==', ['get', 'styleKind'], 'solid'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'focused'], 4, 2.5],
        'line-opacity': ['case', ['get', 'dimmed'], 0.25, 0.95],
      },
    });

    map.addLayer({
      id: ROUTES_PLANNED_LAYER_ID,
      type: 'line',
      source: ROUTES_SOURCE_ID,
      filter: ['==', ['get', 'styleKind'], 'planned'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'focused'], 4, 2.5],
        'line-opacity': ['case', ['get', 'dimmed'], 0.25, 0.95],
        'line-dasharray': [2, 2],
      },
    });

    map.addLayer({
      id: ROUTES_FLIGHT_LAYER_ID,
      type: 'line',
      source: ROUTES_SOURCE_ID,
      filter: ['==', ['get', 'styleKind'], 'flight'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'focused'], 3.5, 2.2],
        'line-opacity': ['case', ['get', 'dimmed'], 0.25, 0.95],
        'line-dasharray': [4, 2.5],
      },
    });
  }

  private applyMapLabelLanguage(): void {
    const map = this.map;
    if (!map || this.basemapStyle() === 'satellite') return;

    const style = map.getStyle();
    if (!style?.layers) return;

    const useZh = this.i18n.isZh();
    for (const layer of style.layers) {
      if (layer.type !== 'symbol' || !map.getLayer(layer.id)) continue;
      if (!this.originalLabelExpressions.has(layer.id)) {
        const expr =
          map.getLayoutProperty(layer.id, 'text-field') ??
          layer.layout?.['text-field'];
        if (expressionReferencesName(expr)) {
          this.originalLabelExpressions.set(layer.id, expr);
        }
      }
      if (!this.originalLabelExpressions.has(layer.id)) continue;

      const nextExpr = useZh
        ? [...ZH_MAP_LABEL_EXPRESSION]
        : this.originalLabelExpressions.get(layer.id);
      map.setLayoutProperty(
        layer.id,
        'text-field',
        nextExpr as MapLibreGL.ExpressionSpecification,
      );
    }
  }

  private loadCountriesGeoJson(): Promise<Record<string, unknown> | null> {
    if (this.countriesGeoJson) {
      return Promise.resolve(this.countriesGeoJson);
    }
    if (this.countriesFetchPromise) {
      return this.countriesFetchPromise;
    }

    const url = new URL('world-countries.geojson', document.baseURI).href;
    this.countriesFetchPromise = fetch(url)
      .then(res => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          this.countriesGeoJson = data as Record<string, unknown>;
          return this.countriesGeoJson;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        this.countriesFetchPromise = null;
      });
    return this.countriesFetchPromise;
  }

  private async syncCountryOverlay(forceStyleReady = false): Promise<void> {
    const map = this.map;
    if (!map || this.destroyed) return;
    if (!forceStyleReady && !map.isStyleLoaded()) return;

    const visible = this.showCountryOverlay();
    if (!visible) {
      if (map.getLayer(COUNTRIES_FILL_LAYER_ID)) {
        map.setLayoutProperty(COUNTRIES_FILL_LAYER_ID, 'visibility', 'none');
      }
      if (map.getLayer(COUNTRIES_OUTLINE_LAYER_ID)) {
        map.setLayoutProperty(COUNTRIES_OUTLINE_LAYER_ID, 'visibility', 'none');
      }
      return;
    }

    const data = await this.loadCountriesGeoJson();
    if (!data || this.destroyed || !this.showCountryOverlay()) return;
    if (!this.map || !this.map.getStyle()) return;

    const style = this.map.getStyle();
    if (!this.map.getSource(COUNTRIES_SOURCE_ID)) {
      this.map.addSource(COUNTRIES_SOURCE_ID, {
        type: 'geojson',
        data: data as unknown as MapLibreGL.GeoJSONSourceSpecification['data'],
      });
    }

    const beforeLayerId = resolveBeforeOverlayLayerId(
      style.layers,
      ROUTES_SOLID_LAYER_ID,
    );

    if (!this.map.getLayer(COUNTRIES_FILL_LAYER_ID)) {
      this.map.addLayer(
        {
          id: COUNTRIES_FILL_LAYER_ID,
          type: 'fill',
          source: COUNTRIES_SOURCE_ID,
          layout: {visibility: 'none'},
          paint: {
            'fill-color': '#0d9488',
            'fill-opacity': 0.24,
          },
        },
        beforeLayerId,
      );
    }

    if (!this.map.getLayer(COUNTRIES_OUTLINE_LAYER_ID)) {
      this.map.addLayer(
        {
          id: COUNTRIES_OUTLINE_LAYER_ID,
          type: 'line',
          source: COUNTRIES_SOURCE_ID,
          layout: {visibility: 'none'},
          paint: {
            'line-color': '#0f766e',
            'line-width': 1,
            'line-opacity': 0.55,
          },
        },
        beforeLayerId,
      );
    }

    const visited = this.visitedCountryCodes();
    const planned = this.plannedCountryCodes();
    const allCodes = [...visited, ...planned];

    if (allCodes.length === 0) {
      this.map.setLayoutProperty(COUNTRIES_FILL_LAYER_ID, 'visibility', 'none');
      this.map.setLayoutProperty(
        COUNTRIES_OUTLINE_LAYER_ID,
        'visibility',
        'none',
      );
      return;
    }

    const filterExpr = [
      'in',
      ['get', 'iso_a2'],
      ['literal', allCodes],
    ] as MapLibreGL.FilterSpecification;

    this.map.setFilter(COUNTRIES_FILL_LAYER_ID, filterExpr);
    this.map.setFilter(COUNTRIES_OUTLINE_LAYER_ID, filterExpr);

    const isDark = this.isDarkBasemap();
    const visitedFill = isDark ? '#14b8a6' : '#0d9488';
    const visitedOutline = isDark ? '#2dd4bf' : '#0f766e';
    const visitedOpacity = isDark ? 0.3 : 0.24;
    const plannedFill = isDark ? '#e06a46' : '#d95d39';
    const plannedOutline = isDark ? '#f28564' : '#b84323';
    const plannedOpacity = isDark ? 0.26 : 0.2;

    if (visited.length === 0) {
      this.map.setPaintProperty(
        COUNTRIES_FILL_LAYER_ID,
        'fill-color',
        plannedFill,
      );
      this.map.setPaintProperty(
        COUNTRIES_FILL_LAYER_ID,
        'fill-opacity',
        plannedOpacity,
      );
      this.map.setPaintProperty(
        COUNTRIES_OUTLINE_LAYER_ID,
        'line-color',
        plannedOutline,
      );
    } else {
      const isVisitedExpr = ['in', ['get', 'iso_a2'], ['literal', visited]];
      this.map.setPaintProperty(COUNTRIES_FILL_LAYER_ID, 'fill-color', [
        'case',
        isVisitedExpr,
        visitedFill,
        plannedFill,
      ] as unknown as MapLibreGL.ExpressionSpecification);
      this.map.setPaintProperty(COUNTRIES_FILL_LAYER_ID, 'fill-opacity', [
        'case',
        isVisitedExpr,
        visitedOpacity,
        plannedOpacity,
      ] as unknown as MapLibreGL.ExpressionSpecification);
      this.map.setPaintProperty(COUNTRIES_OUTLINE_LAYER_ID, 'line-color', [
        'case',
        isVisitedExpr,
        visitedOutline,
        plannedOutline,
      ] as unknown as MapLibreGL.ExpressionSpecification);
    }

    this.map.setLayoutProperty(COUNTRIES_FILL_LAYER_ID, 'visibility', 'visible');
    this.map.setLayoutProperty(
      COUNTRIES_OUTLINE_LAYER_ID,
      'visibility',
      'visible',
    );
  }

  private clearRouteSubscriptions(): void {
    for (const sub of this.routeSubscriptions) {
      sub.unsubscribe();
    }
    this.routeSubscriptions.clear();
    this.pendingRouteKeys.clear();
  }

  private clearWeatherSubscriptions(): void {
    for (const sub of this.weatherSubscriptions) {
      sub.unsubscribe();
    }
    this.weatherSubscriptions.clear();
    this.inFlightWeather.clear();
  }

  private syncActivityConnectorLayers(forceStyleReady = false): void {
    const map = this.map;
    if (!map) return;

    const focusId = this.focusedTripId();
    const focusedTrip =
      this.showActivityPins() && focusId
        ? this.trips().find(t => t.id === focusId)
        : undefined;
    const data = focusedTrip
      ? buildActivityConnectorGeoJson(focusedTrip, this.activeItineraryDayId())
      : {type: 'FeatureCollection' as const, features: []};

    const chainColor = this.isDarkBasemap() ? '#f8fafc' : '#0f172a';
    const existingSource = map.getSource(ACTIVITY_CONNECTORS_SOURCE_ID) as
      | MapLibreGL.GeoJSONSource
      | undefined;

    if (existingSource) {
      existingSource.setData(data);
      if (map.getLayer(ACTIVITY_CHAIN_LAYER_ID)) {
        map.setPaintProperty(ACTIVITY_CHAIN_LAYER_ID, 'line-color', chainColor);
      }
      return;
    }

    if (!forceStyleReady && !map.isStyleLoaded()) return;
    if (!map.getStyle()) return;

    map.addSource(ACTIVITY_CONNECTORS_SOURCE_ID, {
      type: 'geojson',
      data,
    });

    const beforeRoutes = map.getLayer(ROUTES_SOLID_LAYER_ID)
      ? ROUTES_SOLID_LAYER_ID
      : undefined;

    map.addLayer(
      {
        id: ACTIVITY_SPOKES_LAYER_ID,
        type: 'line',
        source: ACTIVITY_CONNECTORS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'spoke'],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 1.75,
          'line-dasharray': [1.5, 2.5],
          'line-opacity': ['case', ['get', 'dimmed'], 0.16, 0.72],
        },
      },
      beforeRoutes,
    );

    map.addLayer({
      id: ACTIVITY_CHAIN_LAYER_ID,
      type: 'line',
      source: ACTIVITY_CONNECTORS_SOURCE_ID,
      filter: ['==', ['get', 'kind'], 'day-chain'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': chainColor,
        'line-width': 2.75,
        'line-opacity': 0.9,
      },
    });
  }

  private applyActivityMarkerStyles(): void {
    const activeDayId = this.activeItineraryDayId();
    for (const entry of this.activityMarkers) {
      const isActive = activeDayId !== null && entry.dayId === activeDayId;
      const isDimmed = activeDayId !== null && entry.dayId !== activeDayId;
      entry.pinEl.classList.toggle('tripocarto-activity-pin--active', isActive);
      entry.pinEl.classList.toggle('tripocarto-activity-pin--dimmed', isDimmed);
      entry.pinEl.textContent = isActive ? String(entry.orderInDay) : '';
    }
  }

  private fitToActiveDay(dayId: string): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    for (const entry of this.activityMarkers) {
      if (entry.dayId === dayId) {
        bounds.extend(entry.lngLat);
        count += 1;
      }
    }

    const highlightedIds = new Set(this.highlightedLocationIds());
    if (highlightedIds.size > 0) {
      for (const entry of this.markers) {
        if (entry.locationId && highlightedIds.has(entry.locationId)) {
          bounds.extend(entry.lngLat);
          count += 1;
        }
      }
    }

    if (count === 0) return;

    map.fitBounds(bounds, {
      padding: this.clampPadding(this.fitPadding()),
      absolutePadding: true,
      maxZoom: 13,
      duration: 650,
    });
  }

  private clearMarkers(): void {
    for (const entry of this.markers) {
      entry.marker.remove();
    }
    this.markers = [];
    for (const entry of this.activityMarkers) {
      entry.marker.remove();
    }
    this.activityMarkers = [];
  }

  private buildTripPopupHtml(
    trip: Trip,
    loc: Location,
    weatherHtml: string,
  ): string {
    const safeColor = sanitizeHexColor(trip.color);
    const safeTripName = escapeHtml(trip.name);
    const safeDescription = trip.description ? escapeHtml(trip.description) : '';
    const safeLocName = escapeHtml(loc.name);
    const safeTripId = encodeURIComponent(trip.id);
    const statusLabel = escapeHtml(this.i18n.getStatusLabel(trip.status));
    const viewTripLabel = escapeHtml(this.i18n.t('map.viewTrip'));
    const statusClasses =
      trip.status === 'past'
        ? 'bg-slate-900/6 text-slate-600'
        : 'bg-[#d95d39]/12 text-[#b84323]';

    return `
      <div class="p-3.5 min-w-[200px] max-w-[250px]">
        <div class="flex items-center gap-2 mb-1.5 pr-4">
          <span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${safeColor}"></span>
          <h3 class="font-serif font-semibold text-slate-900 text-sm truncate" title="${safeTripName}">${safeTripName}</h3>
        </div>
        ${safeDescription ? `<p class="text-xs text-slate-500 line-clamp-2 mb-2 leading-relaxed">${safeDescription}</p>` : ''}
        <p class="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
          <span class="material-icons text-[#d95d39]" style="font-size: 13px;">place</span> ${safeLocName}
        </p>
        ${weatherHtml}
        <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-900/8">
          <span class="font-mono text-[9px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full ${statusClasses}">${statusLabel}</span>
          <a href="trip/${safeTripId}" class="js-view-trip-link -mr-1 inline-flex min-h-9 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-900 transition-colors hover:text-[#d95d39]">
            ${viewTripLabel} <span class="material-icons" style="font-size: 14px;">arrow_forward</span>
          </a>
        </div>
      </div>
    `;
  }

  private bindTripLinkNavigation(
    popup: MapLibreGL.Popup,
    tripId: string,
  ): void {
    const popupEl = popup.getElement();
    const link = popupEl?.querySelector('.js-view-trip-link') as
      | HTMLAnchorElement
      | null
      | undefined;
    if (!link) return;
    link.onclick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      popup.remove();
      void this.router.navigate(['/trip', tripId]);
    };
  }

  private renderMarkers(trips: Trip[], bucketLists: BucketList[]): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    this.clearWeatherSubscriptions();
    this.clearMarkers();

    const loadingWeatherLabel = escapeHtml(this.i18n.t('map.loadingWeather'));
    const weatherUnavailableLabel = escapeHtml(
      this.i18n.t('map.weatherUnavailable'),
    );
    const forecastLabel = escapeHtml(this.i18n.t('map.forecast'));
    const loadingWeatherHtml = `
      <div class="mt-2 pt-2 border-t border-slate-900/8 min-h-[48px] flex items-center justify-center">
        <span class="text-xs text-slate-400 flex items-center gap-1">
          <span class="material-icons animate-spin" style="font-size: 14px;">refresh</span> ${loadingWeatherLabel}
        </span>
      </div>
    `;
    const unavailableWeatherHtml =
      `<div class="mt-2 pt-2 border-t border-slate-900/8"><p class="text-xs text-slate-500 italic">${weatherUnavailableLabel}</p></div>`;

    for (const trip of trips) {
      if (trip.locations.length === 0) continue;

      const tripColor = sanitizeHexColor(trip.color);
      const sortedLocations = [...trip.locations].sort(
        (a, b) => a.order - b.order,
      );

      for (const loc of sortedLocations) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-marker-wrapper';
        wrapper.title = `${loc.name} (${trip.name})`;
        wrapper.setAttribute('aria-label', `${loc.name} (${trip.name})`);

        const dot = document.createElement('div');
        dot.className = 'tripocarto-marker-dot';
        dot.style.backgroundColor = tripColor;
        wrapper.appendChild(dot);

        const tempUnit = this.units.temperatureUnit();
        const cacheKey = `${this.i18n.locale()}:${tempUnit}:${loc.lat.toFixed(4)},${loc.lng.toFixed(4)}`;
        const initialWeatherHtml =
          this.weatherHtmlCache.get(cacheKey) ?? loadingWeatherHtml;

        const popup = new maplibregl.Popup({
          offset: 14,
          maxWidth: '260px',
        }).setHTML(this.buildTripPopupHtml(trip, loc, initialWeatherHtml));

        popup.on('open', () => {
          const cached = this.weatherHtmlCache.get(cacheKey);
          if (cached) {
            popup.setHTML(this.buildTripPopupHtml(trip, loc, cached));
            this.bindTripLinkNavigation(popup, trip.id);
            return;
          }

          this.bindTripLinkNavigation(popup, trip.id);
          if (this.inFlightWeather.has(cacheKey)) return;

          this.inFlightWeather.add(cacheKey);
          const sub = this.weatherService
            .get7DayForecast(loc.lat, loc.lng)
            .subscribe({
              next: forecast => {
                this.inFlightWeather.delete(cacheKey);
                this.weatherSubscriptions.delete(sub);
                let weatherHtml = unavailableWeatherHtml;
                if (forecast && forecast.length > 0) {
                  const daysHtml = forecast
                    .slice(0, 3)
                    .map(day => {
                      const label = escapeHtml(
                        this.i18n.formatWeekdayShort(day.date),
                      );
                      const icon = escapeHtml(day.icon);
                      const desc = escapeHtml(
                        this.i18n.getWeatherDescription(day.weatherCode),
                      );
                      return `
                        <div class="flex flex-col items-center justify-center min-w-[46px] p-1.5 rounded-lg bg-[#f3f0ea]/80 border border-slate-900/6">
                          <span class="font-mono text-[9.5px] font-medium text-slate-500 mb-0.5">${label}</span>
                          <span class="material-icons text-slate-700 mb-0.5" style="font-size: 14px;" title="${desc}">${icon}</span>
                          <div class="flex gap-1 font-mono text-[10px]">
                            <span class="font-semibold text-slate-900">${this.units.formatTemp(day.maxTemp)}</span>
                            <span class="text-slate-400">${this.units.formatTemp(day.minTemp)}</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('');

                  weatherHtml = `
                    <div class="mt-2 pt-2 border-t border-slate-900/8 w-full">
                      <p class="font-mono text-[9.5px] uppercase tracking-wider font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                        <span class="material-icons" style="font-size: 12px;">cloud</span> ${forecastLabel} (&deg;${tempUnit.toUpperCase()})
                      </p>
                      <div class="flex gap-1.5">
                        ${daysHtml}
                      </div>
                    </div>
                  `;
                }

                this.weatherHtmlCache.set(cacheKey, weatherHtml);
                if (!this.destroyed) {
                  popup.setHTML(this.buildTripPopupHtml(trip, loc, weatherHtml));
                  if (popup.isOpen()) {
                    this.bindTripLinkNavigation(popup, trip.id);
                  }
                }
              },
              error: () => {
                this.inFlightWeather.delete(cacheKey);
                this.weatherSubscriptions.delete(sub);
                this.weatherHtmlCache.set(cacheKey, unavailableWeatherHtml);
                if (!this.destroyed) {
                  popup.setHTML(
                    this.buildTripPopupHtml(trip, loc, unavailableWeatherHtml),
                  );
                  if (popup.isOpen()) {
                    this.bindTripLinkNavigation(popup, trip.id);
                  }
                }
              },
            });

          this.weatherSubscriptions.add(sub);
        });

        const lngLat: [number, number] = [loc.lng, loc.lat];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.markers.push({
          marker,
          dot,
          tripId: trip.id,
          locationId: loc.id,
          isBucketList: false,
          lngLat,
        });
      }
    }

    const wikiHost = this.i18n.isZh()
      ? 'zh.wikipedia.org'
      : 'en.wikipedia.org';
    const wikiLabel = escapeHtml(this.i18n.t('map.wikipedia'));

    for (const list of bucketLists) {
      const listColor = sanitizeHexColor(list.color, '#d95d39');
      const safeListName = escapeHtml(list.name);

      for (const item of list.items) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-marker-wrapper';
        wrapper.title = `${item.name} (${list.name})`;
        wrapper.setAttribute('aria-label', `${item.name} (${list.name})`);

        const dot = document.createElement('div');
        dot.className = 'tripocarto-marker-dot';
        dot.style.backgroundColor = listColor;
        wrapper.appendChild(dot);

        const safeItemName = escapeHtml(item.name);
        const wikiUrl = `https://${wikiHost}/wiki/Special:Search?search=${encodeURIComponent(item.name)}`;
        const popupContent = `
          <div class="p-3.5 min-w-[180px] max-w-[235px]">
            <div class="flex items-center gap-2 mb-2 pr-4">
              <span class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${listColor}"></span>
              <h3 class="font-serif font-semibold text-slate-900 text-sm truncate" title="${safeItemName}">${safeItemName}</h3>
            </div>
            <span class="inline-block px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase rounded-full tracking-wider mb-2" style="background-color: ${listColor}22; color: ${listColor}">${safeListName}</span>
            <div class="mt-2 pt-2 border-t border-slate-900/8">
              <a href="${wikiUrl}" target="_blank" rel="noopener noreferrer" class="text-xs text-slate-800 hover:text-[#d95d39] flex items-center gap-1 font-medium transition-colors">
                <span class="material-icons" style="font-size: 14px;">travel_explore</span> ${wikiLabel}
              </a>
            </div>
          </div>
        `;

        const popup = new maplibregl.Popup({
          offset: 14,
          maxWidth: '250px',
        }).setHTML(popupContent);

        const lngLat: [number, number] = [item.lng, item.lat];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.markers.push({
          marker,
          dot,
          tripId: null,
          locationId: null,
          isBucketList: true,
          lngLat,
        });
      }
    }

    // Secondary itinerary activity venue pins (focused trip only)
    const focusId = this.focusedTripId();
    const focusedTrip =
      this.showActivityPins() && focusId
        ? trips.find(t => t.id === focusId)
        : undefined;
    if (focusedTrip) {
      for (const pin of collectTripActivityPins(focusedTrip)) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-activity-wrapper';
        wrapper.title = pin.activity.title;
        wrapper.setAttribute(
          'aria-label',
          `${pin.activity.title} (${this.i18n.t('map.activityDayBadge', {day: pin.dayIndex})})`,
        );

        const pinEl = document.createElement('div');
        pinEl.className = 'tripocarto-activity-pin';
        pinEl.style.borderColor = pin.color;
        wrapper.appendChild(pinEl);

        const dayBadge = escapeHtml(
          this.i18n.t('map.activityDayBadge', {day: pin.dayIndex}),
        );
        const dayDateLabel = escapeHtml(this.i18n.formatMonthDay(pin.dayDate));
        const timePill = pin.activity.time
          ? `<span class="rounded bg-slate-900/8 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">${escapeHtml(pin.activity.time)}</span>`
          : '';
        const safeTitle = escapeHtml(pin.activity.title);
        const safePlace = pin.activity.placeName
          ? `<p class="text-[11px] font-medium text-slate-700 mt-1 flex items-center gap-1"><span class="material-icons text-[#d95d39]" style="font-size: 12px;">place</span><span>${escapeHtml(pin.activity.placeName)}</span></p>`
          : '';
        const safeDesc = pin.activity.description
          ? `<p class="text-[11px] text-slate-500 mt-1 leading-relaxed">${escapeHtml(pin.activity.description)}</p>`
          : '';
        const parentBadge = pin.parentStop
          ? `<div class="mt-2 pt-1.5 border-t border-slate-900/8 font-mono text-[9.5px] text-slate-500">${escapeHtml(pin.parentStop.name)}</div>`
          : '';

        const popupHtml = `
          <div class="p-3 min-w-[190px] max-w-[250px]">
            <div class="flex items-center gap-1.5 mb-1 pr-4">
              <span class="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white" style="background-color: ${pin.color}">${dayBadge}</span>
              <span class="font-mono text-[9.5px] text-slate-500">${dayDateLabel}</span>
              ${timePill}
            </div>
            <h3 class="font-serif font-semibold text-slate-900 text-xs leading-snug">${safeTitle}</h3>
            ${safePlace}
            ${safeDesc}
            ${parentBadge}
          </div>
        `;

        const popup = new maplibregl.Popup({
          offset: 12,
          maxWidth: '260px',
        }).setHTML(popupHtml);

        const lngLat: [number, number] = [pin.activity.lng, pin.activity.lat];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.activityMarkers.push({
          marker,
          pinEl,
          dayId: pin.dayId,
          orderInDay: pin.orderInDay,
          lngLat,
        });
      }
      this.applyActivityMarkerStyles();
    }
  }

  private clampPadding(padding: MapFitPadding): MapLibreGL.PaddingOptions {
    const container = this.mapContainer().nativeElement;
    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 800;

    const maxHorizontal = Math.max(40, width - 160);
    const maxVertical = Math.max(40, height - 160);

    let left = Math.max(20, padding.topLeft[0]);
    let right = Math.max(20, padding.bottomRight[0]);
    if (left + right > maxHorizontal) {
      const scale = maxHorizontal / (left + right);
      left = Math.round(left * scale);
      right = Math.round(right * scale);
    }

    let top = Math.max(20, padding.topLeft[1]);
    let bottom = Math.max(20, padding.bottomRight[1]);
    if (top + bottom > maxVertical) {
      const scale = maxVertical / (top + bottom);
      top = Math.round(top * scale);
      bottom = Math.round(bottom * scale);
    }

    return {top, bottom, left, right};
  }

  private applyMarkerFocusStyles(focusId: string | null): void {
    const highlightedIds = new Set(this.highlightedLocationIds());
    const hasHighlights = highlightedIds.size > 0;

    for (const entry of this.markers) {
      const isFocused = focusId === entry.tripId;
      const isHighlighted =
        entry.locationId !== null && highlightedIds.has(entry.locationId);
      const isDimmed =
        (focusId !== null && !isFocused) ||
        (hasHighlights && isFocused && !isHighlighted);

      entry.dot.style.opacity = '';
      entry.dot.style.transform = '';
      entry.dot.classList.toggle('tripocarto-marker-dot--focused', isFocused);
      entry.dot.classList.toggle(
        'tripocarto-marker-dot--highlighted',
        isHighlighted,
      );
      entry.dot.classList.toggle('tripocarto-marker-dot--dimmed', isDimmed);
    }
  }

  private buildLocationsSignature(
    trips: Trip[],
    bucketLists: BucketList[],
  ): string {
    const tripPart = trips
      .map(
        trip =>
          `${trip.id}:` +
          trip.locations
            .map(loc => `${loc.id}@${loc.lat},${loc.lng}#${loc.order}`)
            .join(';'),
      )
      .join('|');
    const bucketPart = bucketLists
      .map(
        list =>
          `${list.id}:` +
          list.items
            .map(item => `${item.id}@${item.lat},${item.lng}`)
            .join(';'),
      )
      .join('|');
    return `${tripPart}||${bucketPart}`;
  }

  private updateFocus(focusId: string | null, padding: MapFitPadding): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    this.syncRouteLayers();
    this.syncActivityConnectorLayers();
    this.applyMarkerFocusStyles(focusId);
    this.applyActivityMarkerStyles();

    const allBounds = new maplibregl.LngLatBounds();
    const focusedBounds = new maplibregl.LngLatBounds();
    let hasAll = false;
    let hasFocused = false;

    for (const entry of this.markers) {
      const isFocused = focusId === entry.tripId;
      allBounds.extend(entry.lngLat);
      hasAll = true;
      if (isFocused) {
        focusedBounds.extend(entry.lngLat);
        hasFocused = true;
      }
    }

    if (hasFocused || hasAll) {
      const bounds = focusId && hasFocused ? focusedBounds : allBounds;
      map.fitBounds(bounds, {
        padding: this.clampPadding(padding),
        absolutePadding: true,
        maxZoom: focusId ? 10 : 6,
        duration: 600,
      });
    } else {
      map.easeTo({
        center: [0, 20],
        zoom: 1.8,
        padding: this.clampPadding(padding),
        duration: 600,
      });
    }
  }
}
