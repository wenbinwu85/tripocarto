import {describe, expect, it} from 'vitest';
import {renderSanitizedMarkdown} from './markdown.utils';

describe('renderSanitizedMarkdown', () => {
  it('returns empty string for blank input', () => {
    expect(renderSanitizedMarkdown('', true)).toBe('');
    expect(renderSanitizedMarkdown('   \n  ', true)).toBe('');
  });

  it('parses markdown and strips XSS in browser mode', () => {
    const html = renderSanitizedMarkdown(
      '# Kyoto\n\n<script>alert("xss")</script>\n\n**Fushimi Inari**',
      true,
    );
    expect(html).toContain('<h1>Kyoto</h1>');
    expect(html).toContain('<strong>Fushimi Inari</strong>');
    expect(html).not.toContain('<script>');
  });

  it('escapes raw HTML in non-browser SSR mode', () => {
    const html = renderSanitizedMarkdown('<img src=x onerror=alert(1)>', false);
    expect(html).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });
});
