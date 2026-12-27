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
import {BucketList, Trip} from '../../../core/models/trip.model';
import {I18nService} from '../../../core/services/i18n.service';
import {RoutingService} from '../../../core/services/routing.service';
import {ThemeService} from '../../../core/services/theme.service';
import {UnitsService} from '../../../core/services/units.service';
import {WeatherService} from '../../../core/services/weather.service';
import {
  buildActivityConnectorGeoJson,
  buildActivitySegmentKey,
  collectTripActivityPins,
  collectTripHotelPins,
} from '../../../core/utils/activity-map.utils';
import {
  buildGeodesicCoordinates,
  haversineDistanceKm,
} from '../../../core/utils/geo.utils';
import {sanitizeHexColor} from '../../../core/utils/sanitize.utils';
import {
  deriveTripSchedule,
  findNearestStop,
} from '../../../core/utils/trip-schedule.utils';
import {
  applyMapLabelLanguageOnMap,
  hideCountryOverlay,
  renderCountryOverlayOnMap,
  syncActivityConnectorLayersOnMap,
  syncRouteLayersOnMap,
} from './map-layers';
import {
  buildActivityPopupHtml,
  buildBucketPopupHtml,
  buildForecastWeatherHtml,
  buildHotelPopupHtml,
  buildLoadingWeatherHtml,
  buildTripPopupHtml,
  buildUnavailableWeatherHtml,
} from './map-popups';
import {
  type ActivityMarkerSelectEvent,
  BASEMAP_OPTIONS,
  type BasemapStyle,
  type BucketItemPromoteEvent,
  type BucketItemRef,
  type BucketPopupOptions,
  DAY_PATH_DRIVE_MAX_KM,
  DAY_PATH_WALK_MAX_KM,
  DEFAULT_STOP_FOCUS_ZOOM,
  type DraftPin,
  type FocusedCoordinate,
  GEODESIC_THRESHOLD_KM,
  MAPLIBRE_CSS_LINK_ID,
  MAP_STYLE_STORAGE_KEY,
  MAX_UNCACHED_LEGS_PER_SYNC,
  type MapFitPadding,
  type RouteFeatureCollection,
  type RouteLineFeature,
  buildCameraStopsSignature,
  buildLocationsSignature,
  clampMapPadding,
  formatCoord,
  getBasemapStyleSpec,
  isBasemapStyle,
} from './map.types';

const DISTINCT_POINT_KM = 0.05;

export {
  DEFAULT_STOP_FOCUS_ZOOM,
  type ActivityMarkerSelectEvent,
  type BasemapStyle,
  type BucketItemPromoteEvent,
  type BucketItemRef,
  type DraftPin,
  type FocusedCoordinate,
  type MapFitPadding,
};

@Component({
  selector: 'app-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  templateUrl: './map.component.html',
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
  readonly wishlistCountryCodes = input<string[]>([]);
  readonly showActivityPins = input<boolean>(false);
  readonly activeItineraryDayId = input<string | null>(null);
  readonly inTripDetailMode = input<boolean>(false);
  readonly draftPin = input<DraftPin | null>(null);
  readonly pinTargetingMode = input<boolean>(false);
  readonly highlightedBucketItemKey = input<string | null>(null);

  readonly mapClick = output<{lat: number; lng: number}>();
  readonly stopMarkerSelect = output<string>();
  readonly stopAddActivity = output<string>();
  readonly activityMarkerSelect = output<ActivityMarkerSelectEvent>();
  readonly bucketItemSelect = output<BucketItemRef>();
  readonly bucketItemToggleVisited = output<BucketItemRef>();
  readonly bucketItemPromote = output<BucketItemPromoteEvent>();
  readonly centerChange = output<{lat: number; lng: number}>();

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
    pinEl?: HTMLDivElement;
    tripId: string | null;
    locationId: string | null;
    bucketKey: string | null;
    isBucketList: boolean;
    lngLat: [number, number];
  }[] = [];

  private hotelMarkers: MapLibreGL.Marker[] = [];

  private activityMarkers: {
    marker: MapLibreGL.Marker;
    pinEl: HTMLDivElement;
    containerKind: 'day' | 'ideas';
    dayId: string | null;
    orderInDay: number | null;
    lngLat: [number, number];
  }[] = [];

  private draftMarker: MapLibreGL.Marker | null = null;

  private lastTripsRef: Trip[] | null = null;
  private lastBucketListsRef: BucketList[] | null = null;
  private lastCoordinateSeq: number | null = null;
  private lastActiveDayId: string | null = null;
  private lastShowActivityPins = false;
  private lastInTripDetailMode = false;
  private lastLocale = this.i18n.locale();
  private lastTempUnit = this.units.temperatureUnit();
  private hasInitializedFocus = false;
  private lastFocusedTripId: string | null = null;
  private lastFitPadding: MapFitPadding | null = null;
  private lastLocationsSignature = '';
  private lastCameraStopsSignature = '';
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
      const inDetail = this.inTripDetailMode();

      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }

      const dataChanged =
        this.lastTripsRef !== currentTrips ||
        this.lastBucketListsRef !== currentBucketLists;
      const showPinsChanged = this.lastShowActivityPins !== showPins;
      const inDetailChanged = this.lastInTripDetailMode !== inDetail;
      const focusIdChanged =
        !this.hasInitializedFocus || this.lastFocusedTripId !== focusId;
      const paddingChanged =
        !this.lastFitPadding ||
        this.lastFitPadding.topLeft[0] !== padding.topLeft[0] ||
        this.lastFitPadding.topLeft[1] !== padding.topLeft[1] ||
        this.lastFitPadding.bottomRight[0] !== padding.bottomRight[0] ||
        this.lastFitPadding.bottomRight[1] !== padding.bottomRight[1];

      if (
        dataChanged ||
        showPinsChanged ||
        inDetailChanged ||
        (focusIdChanged && (showPins || inDetail))
      ) {
        this.renderMarkers(currentTrips, currentBucketLists);
        this.lastTripsRef = currentTrips;
        this.lastBucketListsRef = currentBucketLists;
        this.lastShowActivityPins = showPins;
        this.lastInTripDetailMode = inDetail;
      }

      const locationsSignature = dataChanged
        ? buildLocationsSignature(currentTrips, currentBucketLists)
        : this.lastLocationsSignature;
      const locationsChanged =
        !this.hasInitializedFocus ||
        locationsSignature !== this.lastLocationsSignature;
      const cameraStopsSignature = dataChanged
        ? buildCameraStopsSignature(
            currentTrips,
            currentTrips.length === 0 && !inDetail ? currentBucketLists : [],
          )
        : this.lastCameraStopsSignature;
      const cameraStopsChanged =
        !this.hasInitializedFocus ||
        cameraStopsSignature !== this.lastCameraStopsSignature;
      const firstRun = !this.hasInitializedFocus;

      this.lastFocusedTripId = focusId;
      this.lastFitPadding = padding;
      this.lastLocationsSignature = locationsSignature;
      this.lastCameraStopsSignature = cameraStopsSignature;
      this.hasInitializedFocus = true;

      if (focusIdChanged || (cameraStopsChanged && !firstRun)) {
        this.isCoordinateFocused = false;
        this.lastFocusedCoord = null;
      }

      const shouldSyncLayers =
        locationsChanged ||
        dataChanged ||
        showPinsChanged ||
        inDetailChanged ||
        focusIdChanged;

      if (this.activeItineraryDayId() || this.isCoordinateFocused) {
        if (shouldSyncLayers) {
          this.syncRouteLayers();
          this.syncActivityConnectorLayers();
          this.applyMarkerFocusStyles(focusId);
          this.applyActivityMarkerStyles();
        }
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
        cameraStopsChanged ||
        paddingChanged
      ) {
        this.updateFocus(focusId, padding);
      } else if (shouldSyncLayers) {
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
      this.wishlistCountryCodes();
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
      this.highlightedBucketItemKey();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      this.applyBucketMarkerHighlights();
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

    effect(() => {
      const ready = this.mapReady();
      const pin = this.draftPin();
      if (!ready || !this.map || !isPlatformBrowser(this.platformId)) {
        return;
      }
      this.syncDraftMarker(pin);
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
    this.draftMarker?.remove();
    this.draftMarker = null;
    this.map?.remove();
    this.map = null;
  }

  dismissStyleMenu(): boolean {
    if (!this.isStyleMenuOpen()) return false;
    this.isStyleMenuOpen.set(false);
    return true;
  }

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (this.dismissStyleMenu()) {
      event.preventDefault();
    }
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
    this.map?.setStyle(getBasemapStyleSpec(style));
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
      style: getBasemapStyleSpec(this.basemapStyle()),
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

    const syncLayers = () => {
      this.applyMapLabelLanguage();
      this.syncRouteLayers(true);
      this.syncActivityConnectorLayers(true);
      void this.syncCountryOverlay(true);
    };
    map.on('style.load', syncLayers);
    map.on('load', syncLayers);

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
    const handleMoveEnd = () => {
      const center = map.getCenter();
      const coords = {lat: center.lat, lng: center.lng};
      this.centerCoords.set(coords);
      this.centerChange.emit(coords);
    };
    const syncZoom = () => {
      this.currentZoom.set(map.getZoom());
    };
    map.on('move', syncCenter);
    map.on('moveend', handleMoveEnd);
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
      if (trip.stops.length < 2) continue;

      const isFocused = focusId === trip.id;
      const isDimmed = focusId !== null && !isFocused;
      const color = sanitizeHexColor(trip.color);
      const legByPair = new Map<string, Trip['legs'][number]>();
      for (const leg of trip.legs) {
        legByPair.set(`${leg.fromStopId}->${leg.toStopId}`, leg);
      }

      for (let i = 1; i < trip.stops.length; i++) {
        const from = trip.stops[i - 1];
        const to = trip.stops[i];
        const leg = legByPair.get(`${from.id}->${to.id}`);
        const mode = leg?.mode;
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
          geometry: {type: 'LineString', coordinates},
        });
      }
    }

    return {type: 'FeatureCollection', features};
  }

  private syncRouteLayers(forceStyleReady = false): void {
    if (!this.map) return;
    syncRouteLayersOnMap(
      this.map,
      this.buildRouteGeoJson(this.trips(), this.focusedTripId()),
      forceStyleReady,
    );
  }

  private applyMapLabelLanguage(): void {
    if (!this.map) return;
    applyMapLabelLanguageOnMap(
      this.map,
      this.basemapStyle(),
      this.i18n.isZh(),
      this.originalLabelExpressions,
    );
  }

  private loadCountriesGeoJson(): Promise<Record<string, unknown> | null> {
    if (this.countriesGeoJson) return Promise.resolve(this.countriesGeoJson);
    if (this.countriesFetchPromise) return this.countriesFetchPromise;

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

    if (!this.showCountryOverlay()) {
      hideCountryOverlay(map);
      return;
    }

    const data = await this.loadCountriesGeoJson();
    if (!data || this.destroyed || !this.showCountryOverlay() || !this.map) {
      return;
    }
    renderCountryOverlayOnMap(
      this.map,
      data,
      this.visitedCountryCodes(),
      this.plannedCountryCodes(),
      this.wishlistCountryCodes(),
      this.isDarkBasemap(),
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

  private buildActiveDaySegmentGeometries(
    trip: Trip,
    activeDayId: string,
  ): Map<string, [number, number][]> {
    const segmentGeometries = new Map<string, [number, number][]>();
    const activePins = collectTripActivityPins(trip).filter(
      pin => pin.containerKind === 'day' && pin.dayId === activeDayId,
    );
    if (activePins.length === 0) return segmentGeometries;

    const first = activePins[0];
    const waypoints: {lat: number; lng: number}[] = [];
    const startAnchor = first.spokeAnchor ?? first.anchorCoord;
    if (
      startAnchor &&
      haversineDistanceKm(startAnchor, first.activity.place) > DISTINCT_POINT_KM
    ) {
      waypoints.push({lat: startAnchor.lat, lng: startAnchor.lng});
    }
    for (const pin of activePins) {
      const prev = waypoints.at(-1);
      if (
        !prev ||
        haversineDistanceKm(prev, pin.activity.place) > DISTINCT_POINT_KM
      ) {
        waypoints.push({
          lat: pin.activity.place.lat,
          lng: pin.activity.place.lng,
        });
      }
    }

    let scheduledUncachedLegs = 0;
    for (let i = 1; i < waypoints.length; i++) {
      const from = waypoints[i - 1];
      const to = waypoints[i];
      const distKm = haversineDistanceKm(from, to);
      if (
        !Number.isFinite(distKm) ||
        distKm <= DISTINCT_POINT_KM ||
        distKm > DAY_PATH_DRIVE_MAX_KM
      ) {
        continue;
      }

      const mode: 'walk' | 'drive' =
        distKm <= DAY_PATH_WALK_MAX_KM ? 'walk' : 'drive';
      const segKey = buildActivitySegmentKey(from, to);
      const cached = this.routingService.getCachedLegRoute(from, to, mode);
      if (cached) {
        segmentGeometries.set(segKey, cached.coordinates);
        continue;
      }

      const reqKey = `day:${mode}:${segKey}`;
      if (
        scheduledUncachedLegs < MAX_UNCACHED_LEGS_PER_SYNC &&
        !this.pendingRouteKeys.has(reqKey)
      ) {
        scheduledUncachedLegs += 1;
        this.pendingRouteKeys.add(reqKey);
        const sub = this.routingService.getLegRoute(from, to, mode).subscribe({
          next: route => {
            this.pendingRouteKeys.delete(reqKey);
            this.routeSubscriptions.delete(sub);
            if (route && !this.destroyed) {
              this.syncActivityConnectorLayers();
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

    return segmentGeometries;
  }

  private syncActivityConnectorLayers(forceStyleReady = false): void {
    if (!this.map) return;
    const focusId = this.focusedTripId();
    const focusedTrip =
      this.showActivityPins() && focusId
        ? this.trips().find(t => t.id === focusId)
        : undefined;
    const activeDayId = this.activeItineraryDayId();
    const segmentGeometries =
      focusedTrip && activeDayId
        ? this.buildActiveDaySegmentGeometries(focusedTrip, activeDayId)
        : undefined;
    const data = focusedTrip
      ? buildActivityConnectorGeoJson(
          focusedTrip,
          activeDayId,
          segmentGeometries,
        )
      : {type: 'FeatureCollection' as const, features: []};
    syncActivityConnectorLayersOnMap(
      this.map,
      data,
      this.isDarkBasemap(),
      forceStyleReady,
    );
  }

  private applyActivityMarkerStyles(): void {
    const activeDayId = this.activeItineraryDayId();
    for (const entry of this.activityMarkers) {
      const isActive =
        activeDayId !== null &&
        entry.containerKind === 'day' &&
        entry.dayId === activeDayId;
      const isDimmed = activeDayId !== null && !isActive;
      entry.pinEl.classList.toggle('tripocarto-activity-pin--active', isActive);
      entry.pinEl.classList.toggle('tripocarto-activity-pin--dimmed', isDimmed);
      entry.pinEl.textContent =
        isActive && entry.orderInDay !== null ? String(entry.orderInDay) : '';
    }
  }

  private fitToActiveDay(dayId: string): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    for (const entry of this.activityMarkers) {
      if (entry.containerKind === 'day' && entry.dayId === dayId) {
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
    for (const marker of this.hotelMarkers) {
      marker.remove();
    }
    this.hotelMarkers = [];
    for (const entry of this.activityMarkers) {
      entry.marker.remove();
    }
    this.activityMarkers = [];
  }

  private syncDraftMarker(pin: DraftPin | null): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    if (!pin || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) {
      this.draftMarker?.remove();
      this.draftMarker = null;
      return;
    }

    const lngLat: [number, number] = [pin.lng, pin.lat];
    if (this.draftMarker) {
      this.draftMarker.setLngLat(lngLat);
      const el = this.draftMarker.getElement?.();
      if (el) {
        el.title = pin.label ?? '';
        el.setAttribute('aria-label', pin.label ?? '');
      }
      return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'tripocarto-draft-wrapper';
    if (pin.label) {
      wrapper.title = pin.label;
      wrapper.setAttribute('aria-label', pin.label);
    }

    const dot = document.createElement('div');
    dot.className = 'tripocarto-draft-pin';
    wrapper.appendChild(dot);

    this.draftMarker = new maplibregl.Marker({element: wrapper})
      .setLngLat(lngLat)
      .addTo(map);
  }

  private bindTripPopupActions(
    popup: MapLibreGL.Popup,
    tripId: string,
    stopId: string,
  ): void {
    const root = popup.getElement?.();
    if (!root) return;

    const link = root.querySelector(
      '.js-view-trip-link',
    ) as HTMLAnchorElement | null;
    if (link) {
      link.onclick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        popup.remove();
        void this.router.navigate(['/trip', tripId]);
      };
    }

    const focusBtn = root.querySelector(
      '.js-focus-stop-in-rail',
    ) as HTMLButtonElement | null;
    if (focusBtn) {
      focusBtn.onclick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        popup.remove();
        this.stopMarkerSelect.emit(stopId);
      };
    }

    const addBtn = root.querySelector(
      '.js-add-stop-activity',
    ) as HTMLButtonElement | null;
    if (addBtn) {
      addBtn.onclick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        popup.remove();
        this.stopAddActivity.emit(stopId);
      };
    }
  }

  private bindActivityPopupAction(
    popup: MapLibreGL.Popup,
    payload: ActivityMarkerSelectEvent,
  ): void {
    const btn = popup
      .getElement?.()
      ?.querySelector('.js-jump-to-activity') as HTMLButtonElement | null | undefined;
    if (!btn) return;
    btn.onclick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      popup.remove();
      this.activityMarkerSelect.emit(payload);
    };
  }

  private bindBucketPopupActions(
    popup: MapLibreGL.Popup,
    context: {listId: string; itemId: string; nearestStopId?: string},
  ): void {
    const root = popup.getElement?.();
    if (!root) return;

    const ref: BucketItemRef = {
      listId: context.listId,
      itemId: context.itemId,
    };

    const bind = (selector: string, handler: () => void) => {
      const btn = root.querySelector(selector) as HTMLButtonElement | null;
      if (!btn) return;
      btn.onclick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        popup.remove();
        handler();
      };
    };

    bind('.js-bucket-toggle-visited', () => {
      this.bucketItemToggleVisited.emit(ref);
    });
    bind('.js-bucket-view-in-list', () => {
      this.bucketItemSelect.emit(ref);
    });
    bind('.js-bucket-promote', () => {
      this.bucketItemPromote.emit({...ref, action: 'new-trip'});
    });
    bind('.js-bucket-add-stop', () => {
      this.bucketItemPromote.emit({...ref, action: 'add-stop'});
    });
    bind('.js-bucket-add-idea', () => {
      if (!context.nearestStopId) return;
      this.bucketItemPromote.emit({
        ...ref,
        action: 'add-idea',
        stopId: context.nearestStopId,
      });
    });
  }

  private renderMarkers(trips: Trip[], bucketLists: BucketList[]): void {
    const map = this.map;
    const maplibregl = this.maplibregl;
    if (!map || !maplibregl) return;

    this.clearWeatherSubscriptions();
    this.clearMarkers();

    const loadingWeatherHtml = buildLoadingWeatherHtml(this.i18n);
    const unavailableWeatherHtml = buildUnavailableWeatherHtml(this.i18n);
    const inDetail = this.inTripDetailMode();

    for (const trip of trips) {
      if (trip.stops.length === 0) continue;
      const tripColor = sanitizeHexColor(trip.color);
      const schedule = deriveTripSchedule(trip);

      for (const stopSchedule of schedule.stops) {
        const stop = stopSchedule.stop;
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-marker-wrapper';
        wrapper.title = `${stop.name} (${trip.name})`;
        wrapper.setAttribute('aria-label', `${stop.name} (${trip.name})`);

        const dot = document.createElement('div');
        dot.className = inDetail
          ? 'tripocarto-marker-dot tripocarto-marker-dot--numbered'
          : 'tripocarto-marker-dot';
        dot.style.backgroundColor = tripColor;
        if (inDetail) {
          dot.textContent = String(stopSchedule.stopIndex + 1);
        }
        wrapper.appendChild(dot);

        const tempUnit = this.units.temperatureUnit();
        const cacheKey = `${this.i18n.locale()}:${tempUnit}:${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
        const initialWeatherHtml =
          this.weatherHtmlCache.get(cacheKey) ?? loadingWeatherHtml;

        const popup = new maplibregl.Popup({
          offset: 14,
          maxWidth: '275px',
        }).setHTML(
          buildTripPopupHtml(
            trip,
            stopSchedule,
            initialWeatherHtml,
            this.i18n,
            inDetail,
          ),
        );

        popup.on('open', () => {
          const cached = this.weatherHtmlCache.get(cacheKey);
          if (cached) {
            popup.setHTML(
              buildTripPopupHtml(
                trip,
                stopSchedule,
                cached,
                this.i18n,
                inDetail,
              ),
            );
            this.bindTripPopupActions(popup, trip.id, stop.id);
            return;
          }

          this.bindTripPopupActions(popup, trip.id, stop.id);
          if (this.inFlightWeather.has(cacheKey)) return;

          this.inFlightWeather.add(cacheKey);
          const sub = this.weatherService
            .get7DayForecast(stop.lat, stop.lng)
            .subscribe({
              next: forecast => {
                this.inFlightWeather.delete(cacheKey);
                this.weatherSubscriptions.delete(sub);
                const weatherHtml =
                  forecast && forecast.length > 0
                    ? buildForecastWeatherHtml(
                        forecast,
                        tempUnit,
                        this.i18n,
                        this.units,
                      )
                    : unavailableWeatherHtml;
                this.weatherHtmlCache.set(cacheKey, weatherHtml);
                if (!this.destroyed) {
                  popup.setHTML(
                    buildTripPopupHtml(
                      trip,
                      stopSchedule,
                      weatherHtml,
                      this.i18n,
                      inDetail,
                    ),
                  );
                  if (popup.isOpen()) {
                    this.bindTripPopupActions(popup, trip.id, stop.id);
                  }
                }
              },
              error: () => {
                this.inFlightWeather.delete(cacheKey);
                this.weatherSubscriptions.delete(sub);
                this.weatherHtmlCache.set(cacheKey, unavailableWeatherHtml);
                if (!this.destroyed) {
                  popup.setHTML(
                    buildTripPopupHtml(
                      trip,
                      stopSchedule,
                      unavailableWeatherHtml,
                      this.i18n,
                      inDetail,
                    ),
                  );
                  if (popup.isOpen()) {
                    this.bindTripPopupActions(popup, trip.id, stop.id);
                  }
                }
              },
            });

          this.weatherSubscriptions.add(sub);
        });

        const lngLat: [number, number] = [stop.lng, stop.lat];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.markers.push({
          marker,
          dot,
          tripId: trip.id,
          locationId: stop.id,
          bucketKey: null,
          isBucketList: false,
          lngLat,
        });
      }
    }

    const focusId = this.focusedTripId();
    const focusedTrip = focusId
      ? trips.find(t => t.id === focusId)
      : undefined;

    for (const list of bucketLists) {
      const listColor = sanitizeHexColor(list.color, '#d97706');
      for (const item of list.items) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-bucket-wrapper';
        wrapper.title = `${item.name} (${list.name})`;
        wrapper.setAttribute('aria-label', `${item.name} (${list.name})`);

        const pinEl = document.createElement('div');
        pinEl.className = item.visited
          ? 'tripocarto-bucket-pin tripocarto-bucket-pin--visited'
          : 'tripocarto-bucket-pin';
        pinEl.style.setProperty('--bucket-color', listColor);

        const starIcon = document.createElement('span');
        starIcon.className = 'material-icons tripocarto-bucket-star';
        starIcon.setAttribute('aria-hidden', 'true');
        starIcon.textContent = 'star';
        pinEl.appendChild(starIcon);

        if (item.visited) {
          const checkBadge = document.createElement('span');
          checkBadge.className = 'material-icons tripocarto-bucket-check';
          checkBadge.setAttribute('aria-hidden', 'true');
          checkBadge.textContent = 'check';
          pinEl.appendChild(checkBadge);
        }

        wrapper.appendChild(pinEl);

        const linkedTripName = item.linkedTripId
          ? trips.find(t => t.id === item.linkedTripId)?.name
          : undefined;
        const nearestStop =
          inDetail && focusedTrip && focusedTrip.stops.length > 0
            ? (findNearestStop(item, focusedTrip.stops, 80) ??
              focusedTrip.stops[0])
            : undefined;
        const popupOptions: BucketPopupOptions = {
          inTripDetailMode: inDetail,
          linkedTripName,
          nearestStopId: nearestStop?.id,
          nearestStopName: nearestStop?.name,
        };

        const popup = new maplibregl.Popup({
          offset: 14,
          maxWidth: '275px',
        }).setHTML(buildBucketPopupHtml(list, item, this.i18n, popupOptions));

        popup.on('open', () => {
          this.bindBucketPopupActions(popup, {
            listId: list.id,
            itemId: item.id,
            nearestStopId: nearestStop?.id,
          });
        });

        const lngLat: [number, number] = [item.lng, item.lat];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.markers.push({
          marker,
          dot: pinEl,
          pinEl,
          tripId: null,
          locationId: null,
          bucketKey: `${list.id}:${item.id}`,
          isBucketList: true,
          lngLat,
        });
      }
    }
    this.applyBucketMarkerHighlights();

    if (focusedTrip && (this.showActivityPins() || inDetail)) {
      const hotelLabel = this.i18n.t('map.hotelBadge');
      for (const hotelPin of collectTripHotelPins(focusedTrip)) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-hotel-wrapper';
        const ariaLabel = `${hotelPin.stay.name} (${hotelLabel})`;
        wrapper.title = ariaLabel;
        wrapper.setAttribute('aria-label', ariaLabel);

        const pinEl = document.createElement('div');
        pinEl.className = 'tripocarto-hotel-pin';
        const icon = document.createElement('span');
        icon.className = 'material-icons';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = 'hotel';
        pinEl.appendChild(icon);
        wrapper.appendChild(pinEl);

        const popup = new maplibregl.Popup({
          offset: 14,
          maxWidth: '260px',
        }).setHTML(buildHotelPopupHtml(hotelPin.stop, this.i18n));

        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat([hotelPin.stay.lng, hotelPin.stay.lat])
          .setPopup(popup)
          .addTo(map);

        this.hotelMarkers.push(marker);
      }
    }

    if (focusedTrip && this.showActivityPins()) {
      for (const pin of collectTripActivityPins(focusedTrip)) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tripocarto-activity-wrapper';
        wrapper.title = pin.activity.title;
        const badgeText =
          pin.containerKind === 'ideas'
            ? this.i18n.t('map.ideaBadge')
            : this.i18n.t('map.activityDayBadge', {day: pin.dayNumber ?? 1});
        wrapper.setAttribute(
          'aria-label',
          `${pin.activity.title} (${badgeText})`,
        );

        const pinEl = document.createElement('div');
        pinEl.className =
          pin.containerKind === 'ideas'
            ? `tripocarto-activity-pin tripocarto-activity-pin--${pin.category} tripocarto-idea-pin`
            : `tripocarto-activity-pin tripocarto-activity-pin--${pin.category}`;
        wrapper.appendChild(pinEl);

        const popup = new maplibregl.Popup({
          offset: 12,
          maxWidth: '265px',
        }).setHTML(buildActivityPopupHtml(pin, this.i18n));

        popup.on('open', () => {
          this.bindActivityPopupAction(popup, {
            containerKind: pin.containerKind,
            containerId: pin.containerId,
            activityId: pin.activityId,
          });
        });

        const lngLat: [number, number] = [
          pin.activity.place.lng,
          pin.activity.place.lat,
        ];
        const marker = new maplibregl.Marker({element: wrapper})
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        this.activityMarkers.push({
          marker,
          pinEl,
          containerKind: pin.containerKind,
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
    return clampMapPadding(padding, container.clientWidth, container.clientHeight);
  }

  private applyBucketMarkerHighlights(): void {
    const highlightedKey = this.highlightedBucketItemKey();
    for (const entry of this.markers) {
      if (!entry.isBucketList) continue;
      const el = entry.pinEl ?? entry.dot;
      el.classList.toggle(
        'tripocarto-bucket-pin--highlighted',
        highlightedKey !== null && entry.bucketKey === highlightedKey,
      );
    }
  }

  private applyMarkerFocusStyles(focusId: string | null): void {
    const highlightedIds = new Set(this.highlightedLocationIds());
    const hasHighlights = highlightedIds.size > 0;
    const highlightedBucketKey = this.highlightedBucketItemKey();

    for (const entry of this.markers) {
      if (entry.isBucketList) {
        const el = entry.pinEl ?? entry.dot;
        el.classList.toggle(
          'tripocarto-bucket-pin--highlighted',
          highlightedBucketKey !== null &&
            entry.bucketKey === highlightedBucketKey,
        );
        continue;
      }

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
