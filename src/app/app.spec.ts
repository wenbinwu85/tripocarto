import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {provideRouter} from '@angular/router';
import {vi} from 'vitest';
import {App} from './app';

describe('App', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1024,
    });
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient()],
    }).compileComponents();
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('prevents default and focuses search input when "/" is pressed on dashboard', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const event = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(event);
    vi.runAllTimers();

    const input = fixture.nativeElement.querySelector(
      'input[aria-label="Search trips"]',
    ) as HTMLInputElement;
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('');
    vi.useRealTimers();
  });

  it('starts collapsed on narrow viewports and expands when clicking the filter toggle', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    expect(app.isNavExpanded()).toBe(false);

    const expandBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Expand command bar"]',
    ) as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    expandBtn.click();
    fixture.detectChanges();

    expect(app.isNavExpanded()).toBe(true);
  });
});
