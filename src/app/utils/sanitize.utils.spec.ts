import {describe, expect, it} from 'vitest';
import {escapeHtml, sanitizeHexColor} from './sanitize.utils';

describe('sanitize.utils', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;',
    );
  });

  it('allows valid 3- and 6-digit hex colors and falls back otherwise', () => {
    expect(sanitizeHexColor('#3b82f6')).toBe('#3b82f6');
    expect(sanitizeHexColor('#abc')).toBe('#abc');
    expect(sanitizeHexColor(' #EF4444 ')).toBe('#EF4444');
    expect(sanitizeHexColor('red;background:url(x)')).toBe('#3b82f6');
    expect(sanitizeHexColor(undefined, '#10b981')).toBe('#10b981');
  });
});
