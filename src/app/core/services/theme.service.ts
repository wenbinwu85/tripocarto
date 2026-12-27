import {isPlatformBrowser} from '@angular/common';
import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';

export type ThemePreference = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'tripocarto_theme_v1';

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

@Injectable({providedIn: 'root'})
export class ThemeService implements OnDestroy {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _preference = signal<ThemePreference>('system');
  readonly preference = this._preference.asReadonly();

  private readonly systemPrefersDark = signal(false);

  readonly isDark = computed(() => {
    const pref = this._preference();
    return pref === 'dark' || (pref === 'system' && this.systemPrefersDark());
  });

  private mediaQuery: MediaQueryList | null = null;
  private initialized = false;
  private readonly onMediaChange = (event: MediaQueryListEvent): void => {
    this.systemPrefersDark.set(event.matches);
  };

  constructor() {
    effect(() => {
      this.applyTheme(this.isDark());
    });
  }

  init(): void {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;

    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemePreference(saved)) {
        this._preference.set(saved);
      }
    } catch {
      // Ignore storage access errors in private browsing modes
    }

    if (typeof window.matchMedia === 'function') {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.systemPrefersDark.set(this.mediaQuery.matches);
      this.mediaQuery.addEventListener('change', this.onMediaChange);
    }

    this.applyTheme(this.isDark());
  }

  setPreference(pref: ThemePreference): void {
    this._preference.set(pref);
    if (this.isBrowser) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, pref);
      } catch {
        // Ignore storage write errors
      }
    }
    this.applyTheme(this.isDark());
  }

  toggle(): void {
    this.setPreference(this.isDark() ? 'light' : 'dark');
  }

  ngOnDestroy(): void {
    this.mediaQuery?.removeEventListener('change', this.onMediaChange);
    this.mediaQuery = null;
  }

  private applyTheme(dark: boolean): void {
    if (!this.isBrowser) return;
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.dataset['theme'] = dark ? 'dark' : 'light';
    root.style.colorScheme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', dark ? '#0b1120' : '#f6f4ef');
  }
}
