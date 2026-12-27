import DOMPurify from 'dompurify';
import {marked} from 'marked';
import {escapeHtml} from './sanitize.utils';

/**
 * Renders Markdown safely to HTML: sanitizes via DOMPurify in the browser and
 * falls back to HTML-escaped text during SSR so raw unsanitized HTML is never emitted.
 */
export function renderSanitizedMarkdown(
  markdown: string,
  isBrowser: boolean,
): string {
  if (!markdown || !markdown.trim()) return '';
  if (!isBrowser) {
    return `<p>${escapeHtml(markdown)}</p>`;
  }
  const html = marked.parse(markdown, {async: false}) as string;
  return DOMPurify.sanitize(html);
}
