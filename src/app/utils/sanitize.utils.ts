const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Escapes HTML special characters for safe interpolation in DOM strings (e.g., Leaflet popups).
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => HTML_ESCAPE_MAP[char] ?? char);
}

/**
 * Validates a CSS hex color (#RGB or #RRGGBB) and falls back safely otherwise.
 */
export function sanitizeHexColor(
  color?: string,
  fallback = '#3b82f6',
): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}
