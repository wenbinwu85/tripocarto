const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const HTTP_URL_RE = /^https?:\/\/\S+$/i;

/**
 * Escapes HTML special characters for safe interpolation in DOM strings (e.g., MapLibre popups).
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

/**
 * Validates an external URL and allows only http:// or https:// schemes.
 */
export function sanitizeHttpUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || !HTTP_URL_RE.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? trimmed
      : undefined;
  } catch {
    return undefined;
  }
}
