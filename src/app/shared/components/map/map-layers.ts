import type * as MapLibreGL from 'maplibre-gl';
import {ActivityConnectorFeatureCollection} from '../../../core/utils/activity-map.utils';
import {
  ZH_MAP_LABEL_EXPRESSION,
  expressionReferencesName,
  resolveBeforeOverlayLayerId,
} from '../../../core/utils/map-style.utils';
import {
  ACTIVITY_CHAIN_CASING_LAYER_ID,
  ACTIVITY_CHAIN_LAYER_ID,
  ACTIVITY_CONNECTORS_SOURCE_ID,
  ACTIVITY_SPOKES_LAYER_ID,
  BasemapStyle,
  COUNTRIES_FILL_LAYER_ID,
  COUNTRIES_OUTLINE_LAYER_ID,
  COUNTRIES_SOURCE_ID,
  ROUTES_FLIGHT_LAYER_ID,
  ROUTES_PLANNED_LAYER_ID,
  ROUTES_SOLID_LAYER_ID,
  ROUTES_SOURCE_ID,
  RouteFeatureCollection,
} from './map.types';

export function syncRouteLayersOnMap(
  map: MapLibreGL.Map,
  data: RouteFeatureCollection,
  forceStyleReady = false,
): void {
  if (!forceStyleReady && !map.isStyleLoaded()) return;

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
    layout: {'line-cap': 'round', 'line-join': 'round'},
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
    layout: {'line-cap': 'round', 'line-join': 'round'},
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
    layout: {'line-cap': 'round', 'line-join': 'round'},
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['case', ['get', 'focused'], 3.5, 2.2],
      'line-opacity': ['case', ['get', 'dimmed'], 0.25, 0.95],
      'line-dasharray': [4, 2.5],
    },
  });
}

export function syncActivityConnectorLayersOnMap(
  map: MapLibreGL.Map,
  data: ActivityConnectorFeatureCollection,
  isDarkBasemap: boolean,
  forceStyleReady = false,
): void {
  const chainColor = isDarkBasemap ? '#f8fafc' : '#0f172a';
  const chainCasingColor = isDarkBasemap
    ? 'rgba(15, 23, 42, 0.85)'
    : 'rgba(255, 255, 255, 0.9)';
  const existingSource = map.getSource(ACTIVITY_CONNECTORS_SOURCE_ID) as
    | MapLibreGL.GeoJSONSource
    | undefined;

  if (existingSource) {
    existingSource.setData(data);
    if (map.getLayer(ACTIVITY_CHAIN_CASING_LAYER_ID)) {
      map.setPaintProperty(
        ACTIVITY_CHAIN_CASING_LAYER_ID,
        'line-color',
        chainCasingColor,
      );
    }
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
      layout: {'line-cap': 'round', 'line-join': 'round'},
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
    id: ACTIVITY_CHAIN_CASING_LAYER_ID,
    type: 'line',
    source: ACTIVITY_CONNECTORS_SOURCE_ID,
    filter: ['==', ['get', 'kind'], 'day-chain'],
    layout: {'line-cap': 'round', 'line-join': 'round'},
    paint: {
      'line-color': chainCasingColor,
      'line-width': 5.5,
      'line-opacity': 0.85,
    },
  });

  map.addLayer({
    id: ACTIVITY_CHAIN_LAYER_ID,
    type: 'line',
    source: ACTIVITY_CONNECTORS_SOURCE_ID,
    filter: ['==', ['get', 'kind'], 'day-chain'],
    layout: {'line-cap': 'round', 'line-join': 'round'},
    paint: {
      'line-color': chainColor,
      'line-width': 3,
      'line-opacity': 0.94,
    },
  });
}

export function applyMapLabelLanguageOnMap(
  map: MapLibreGL.Map,
  basemapStyle: BasemapStyle,
  useZh: boolean,
  originalLabelExpressions: Map<string, unknown>,
): void {
  if (basemapStyle === 'satellite') return;
  const style = map.getStyle();
  if (!style?.layers) return;

  for (const layer of style.layers) {
    if (layer.type !== 'symbol' || !map.getLayer(layer.id)) continue;
    if (!originalLabelExpressions.has(layer.id)) {
      const expr =
        map.getLayoutProperty(layer.id, 'text-field') ??
        layer.layout?.['text-field'];
      if (expressionReferencesName(expr)) {
        originalLabelExpressions.set(layer.id, expr);
      }
    }
    if (!originalLabelExpressions.has(layer.id)) continue;

    const nextExpr = useZh
      ? [...ZH_MAP_LABEL_EXPRESSION]
      : originalLabelExpressions.get(layer.id);
    map.setLayoutProperty(
      layer.id,
      'text-field',
      nextExpr as MapLibreGL.ExpressionSpecification,
    );
  }
}

export function hideCountryOverlay(map: MapLibreGL.Map): void {
  if (map.getLayer(COUNTRIES_FILL_LAYER_ID)) {
    map.setLayoutProperty(COUNTRIES_FILL_LAYER_ID, 'visibility', 'none');
  }
  if (map.getLayer(COUNTRIES_OUTLINE_LAYER_ID)) {
    map.setLayoutProperty(COUNTRIES_OUTLINE_LAYER_ID, 'visibility', 'none');
  }
}

export function renderCountryOverlayOnMap(
  map: MapLibreGL.Map,
  data: Record<string, unknown>,
  visited: string[],
  planned: string[],
  wishlist: string[],
  isDark: boolean,
): void {
  const style = map.getStyle();
  if (!style) return;

  if (!map.getSource(COUNTRIES_SOURCE_ID)) {
    map.addSource(COUNTRIES_SOURCE_ID, {
      type: 'geojson',
      data: data as unknown as MapLibreGL.GeoJSONSourceSpecification['data'],
    });
  }

  const beforeLayerId = resolveBeforeOverlayLayerId(
    style.layers,
    ROUTES_SOLID_LAYER_ID,
  );

  if (!map.getLayer(COUNTRIES_FILL_LAYER_ID)) {
    map.addLayer(
      {
        id: COUNTRIES_FILL_LAYER_ID,
        type: 'fill',
        source: COUNTRIES_SOURCE_ID,
        layout: {visibility: 'none'},
        paint: {'fill-color': '#0d9488', 'fill-opacity': 0.24},
      },
      beforeLayerId,
    );
  }

  if (!map.getLayer(COUNTRIES_OUTLINE_LAYER_ID)) {
    map.addLayer(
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

  const allCodes = [...new Set([...visited, ...planned, ...wishlist])];
  if (allCodes.length === 0) {
    hideCountryOverlay(map);
    return;
  }

  const filterExpr = [
    'in',
    ['get', 'iso_a2'],
    ['literal', allCodes],
  ] as MapLibreGL.FilterSpecification;

  map.setFilter(COUNTRIES_FILL_LAYER_ID, filterExpr);
  map.setFilter(COUNTRIES_OUTLINE_LAYER_ID, filterExpr);

  const tiers: {
    codes: string[];
    fill: string;
    outline: string;
    opacity: number;
  }[] = [];

  if (visited.length > 0) {
    tiers.push({
      codes: visited,
      fill: isDark ? '#14b8a6' : '#0d9488',
      outline: isDark ? '#2dd4bf' : '#0f766e',
      opacity: isDark ? 0.3 : 0.24,
    });
  }
  if (planned.length > 0) {
    tiers.push({
      codes: planned,
      fill: isDark ? '#e06a46' : '#d95d39',
      outline: isDark ? '#f28564' : '#b84323',
      opacity: isDark ? 0.26 : 0.2,
    });
  }
  if (wishlist.length > 0) {
    tiers.push({
      codes: wishlist,
      fill: isDark ? '#f59e0b' : '#d97706',
      outline: isDark ? '#fbbf24' : '#b45309',
      opacity: isDark ? 0.22 : 0.15,
    });
  }

  const buildPaintExpr = <T extends string | number>(
    pick: (tier: (typeof tiers)[number]) => T,
  ): T | MapLibreGL.ExpressionSpecification => {
    if (tiers.length === 1) {
      return pick(tiers[0]);
    }
    const expr: unknown[] = ['case'];
    for (let i = 0; i < tiers.length - 1; i++) {
      expr.push(
        ['in', ['get', 'iso_a2'], ['literal', tiers[i].codes]],
        pick(tiers[i]),
      );
    }
    expr.push(pick(tiers[tiers.length - 1]));
    return expr as unknown as MapLibreGL.ExpressionSpecification;
  };

  map.setPaintProperty(
    COUNTRIES_FILL_LAYER_ID,
    'fill-color',
    buildPaintExpr(tier => tier.fill),
  );
  map.setPaintProperty(
    COUNTRIES_FILL_LAYER_ID,
    'fill-opacity',
    buildPaintExpr(tier => tier.opacity),
  );
  map.setPaintProperty(
    COUNTRIES_OUTLINE_LAYER_ID,
    'line-color',
    buildPaintExpr(tier => tier.outline),
  );

  map.setLayoutProperty(COUNTRIES_FILL_LAYER_ID, 'visibility', 'visible');
  map.setLayoutProperty(COUNTRIES_OUTLINE_LAYER_ID, 'visibility', 'visible');
}
