import {describe, expect, it} from 'vitest';
import {
  expressionReferencesName,
  resolveBeforeOverlayLayerId,
} from './map-style.utils';

describe('map-style.utils', () => {
  it('detects name-based MapLibre text-field expressions while skipping shields', () => {
    expect(
      expressionReferencesName([
        'case',
        ['has', 'name:nonlatin'],
        ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']],
        ['coalesce', ['get', 'name_en'], ['get', 'name']],
      ]),
    ).toBe(true);
    expect(
      expressionReferencesName(['coalesce', ['get', 'name_en'], ['get', 'name']]),
    ).toBe(true);
    expect(expressionReferencesName('{name:latin}\n{name:nonlatin}')).toBe(true);

    expect(expressionReferencesName(['to-string', ['get', 'ref']])).toBe(false);
    expect(expressionReferencesName(null)).toBe(false);
    expect(expressionReferencesName(undefined)).toBe(false);
    expect(expressionReferencesName('{ref}')).toBe(false);
  });

  it('picks the correct beforeId for country overlays across vector and satellite styles', () => {
    expect(
      resolveBeforeOverlayLayerId(
        [
          {id: 'background', type: 'background'},
          {id: 'water', type: 'fill'},
          {id: 'label_country_1', type: 'symbol'},
        ],
        'tripocarto-routes-solid',
      ),
    ).toBe('label_country_1');

    expect(
      resolveBeforeOverlayLayerId(
        [
          {id: 'esri-imagery-layer', type: 'raster'},
          {id: 'esri-labels-layer', type: 'raster'},
        ],
        'tripocarto-routes-solid',
      ),
    ).toBe('esri-labels-layer');

    expect(
      resolveBeforeOverlayLayerId(
        [
          {id: 'bg', type: 'background'},
          {id: 'tripocarto-routes-solid', type: 'line'},
        ],
        'tripocarto-routes-solid',
      ),
    ).toBe('tripocarto-routes-solid');

    expect(resolveBeforeOverlayLayerId([{id: 'bg', type: 'background'}])).toBeUndefined();
  });
});
