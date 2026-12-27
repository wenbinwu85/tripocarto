import {describe, expect, it} from 'vitest';
import {
  escapeHtml,
  sanitizeHexColor,
  sanitizeHttpUrl,
} from './sanitize.utils';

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

  it('allows only valid http/https URLs', () => {
    expect(sanitizeHttpUrl('https://example.com/path?a=1')).toBe(
      'https://example.com/path?a=1',
    );
    expect(sanitizeHttpUrl('  http://example.org  ')).toBe('http://example.org');
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpUrl('ftp://files.example.com')).toBeUndefined();
    expect(sanitizeHttpUrl('   ')).toBeUndefined();
    expect(sanitizeHttpUrl('https://')).toBeUndefined();
    expect(sanitizeHttpUrl(undefined)).toBeUndefined();
  });
});
