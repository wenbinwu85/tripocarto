export const ZH_MAP_LABEL_EXPRESSION = [
  'coalesce',
  ['get', 'name:zh-Hans'],
  ['get', 'name:zh'],
  ['get', 'name'],
] as const;

const NAME_TOKEN_RE = /\{name[^}]*\}/;

/**
 * Returns true if a MapLibre `text-field` expression references any `name*` feature property.
 * Highway shields (`['to-string', ['get', 'ref']]`) and non-name expressions return false.
 */
export function expressionReferencesName(expr: unknown): boolean {
  if (typeof expr === 'string') {
    return NAME_TOKEN_RE.test(expr);
  }
  if (!Array.isArray(expr) || expr.length === 0) {
    return false;
  }

  const op = expr[0];
  if ((op === 'get' || op === 'has') && typeof expr[1] === 'string') {
    return expr[1].startsWith('name');
  }

  for (let i = 1; i < expr.length; i++) {
    if (expressionReferencesName(expr[i])) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the best layer ID to insert country overlay polygons underneath map labels (and satellite labels).
 */
export function resolveBeforeOverlayLayerId(
  layers: readonly {id: string; type: string}[],
  fallbackLayerId?: string,
): string | undefined {
  const firstSymbol = layers.find(layer => layer.type === 'symbol');
  if (firstSymbol) {
    return firstSymbol.id;
  }
  const esriLabels = layers.find(layer => layer.id === 'esri-labels-layer');
  if (esriLabels) {
    return esriLabels.id;
  }
  if (fallbackLayerId && layers.some(layer => layer.id === fallbackLayerId)) {
    return fallbackLayerId;
  }
  return undefined;
}
