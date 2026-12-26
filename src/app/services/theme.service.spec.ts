import {TestBed} from '@angular/core/testing';
import {ThemeService} from './theme.service';

const THEME_STORAGE_KEY = 'tripocarto_theme_v1';

interface MockMediaQueryList {
  matches: boolean;
  media: string;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  dispatchChange: (matches: boolean) => void;
}

function createMockMatchMedia(initialMatches: boolean): {
  mql: MockMediaQueryList;
  matchMedia: typeof window.matchMedia;
} {
  let listener: ((event: MediaQueryListEvent) => void) | null = null;
  const mql: MockMediaQueryList = {
    matches: initialMatches,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn(
      (_event: string, cb: (event: MediaQueryListEvent) => void) => {
        listener = cb;
      },
    ),
    removeEventListener: vi.fn(() => {
      listener = null;
    }),
    dispatchChange: (matches: boolean) => {
      mql.matches = matches;
      listener?.({matches} as MediaQueryListEvent);
    },
  };
  return {
    mql,
    matchMedia: vi.fn(
      () => mql as unknown as MediaQueryList,
    ) as unknown as typeof window.matchMedia,
  };
}

describe('ThemeService', () => {
  let originalMatchMedia: typeof window.matchMedia;
  let themeMeta: HTMLMetaElement;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset['theme'];
    document.documentElement.style.colorScheme = '';
    originalMatchMedia = window.matchMedia;

    themeMeta =
      document.querySelector('meta[name="theme-color"]') ??
      document.createElement('meta');
    if (!themeMeta.parentElement) {
      themeMeta.setAttribute('name', 'theme-color');
      themeMeta.setAttribute('content', '#f6f4ef');
      document.head.appendChild(themeMeta);
    }

    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset['theme'];
    document.documentElement.style.colorScheme = '';
  });

  it('defaults to system preference and resolves light when OS prefers light', () => {
    const {matchMedia} = createMockMatchMedia(false);
    window.matchMedia = matchMedia;

    const service = TestBed.inject(ThemeService);
    service.init();

    expect(service.preference()).toBe('system');
    expect(service.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeMeta.getAttribute('content')).toBe('#f6f4ef');
  });

  it('resolves dark when system prefers dark', () => {
    const {matchMedia} = createMockMatchMedia(true);
    window.matchMedia = matchMedia;

    const service = TestBed.inject(ThemeService);
    service.init();

    expect(service.preference()).toBe('system');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeMeta.getAttribute('content')).toBe('#0b1120');
  });

  it('toggles between dark and light and persists preference', () => {
    const {matchMedia} = createMockMatchMedia(false);
    window.matchMedia = matchMedia;

    const service = TestBed.inject(ThemeService);
    service.init();

    service.toggle();
    expect(service.preference()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(themeMeta.getAttribute('content')).toBe('#0b1120');

    service.toggle();
    expect(service.preference()).toBe('light');
    expect(service.isDark()).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeMeta.getAttribute('content')).toBe('#f6f4ef');
  });

  it('restores saved dark preference from localStorage on init', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const {matchMedia} = createMockMatchMedia(false);
    window.matchMedia = matchMedia;

    const service = TestBed.inject(ThemeService);
    service.init();

    expect(service.preference()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('reacts to OS prefers-color-scheme changes while in system mode', () => {
    const {mql, matchMedia} = createMockMatchMedia(false);
    window.matchMedia = matchMedia;

    const service = TestBed.inject(ThemeService);
    service.init();
    service.setPreference('system');

    expect(service.isDark()).toBe(false);
    mql.dispatchChange(true);
    TestBed.flushEffects();

    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(themeMeta.getAttribute('content')).toBe('#0b1120');

    mql.dispatchChange(false);
    TestBed.flushEffects();

    expect(service.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeMeta.getAttribute('content')).toBe('#f6f4ef');
  });
});
