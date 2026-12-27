import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {I18nService} from '../../../core/services/i18n.service';
import {HeaderActionsComponent} from './header-actions.component';

describe('HeaderActionsComponent', () => {
  let fixture: ComponentFixture<HeaderActionsComponent>;
  let i18n: I18nService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [HeaderActionsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(HeaderActionsComponent);
    i18n = TestBed.inject(I18nService);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function openMenu(ariaLabel: string): HTMLElement {
    const trigger = fixture.nativeElement.querySelector(
      `button[aria-label="${ariaLabel}"]`,
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    trigger!.click();
    fixture.detectChanges();

    const menu = fixture.nativeElement.querySelector(
      '[role="menu"]',
    ) as HTMLElement | null;
    expect(menu).not.toBeNull();
    return menu!;
  }

  it('positions notifications and profile popovers at bottom-end by default', () => {
    expect(fixture.componentInstance.menuPlacement()).toBe('bottom-end');

    const notificationsMenu = openMenu(i18n.t('header.upcomingTrips'));
    expect(notificationsMenu.classList.contains('top-full')).toBe(true);
    expect(notificationsMenu.classList.contains('right-0')).toBe(true);
    expect(notificationsMenu.classList.contains('mt-2.5')).toBe(true);
    expect(notificationsMenu.classList.contains('bottom-full')).toBe(false);
    expect(notificationsMenu.classList.contains('left-0')).toBe(false);
    expect(notificationsMenu.classList.contains('mb-2.5')).toBe(false);
    expect(notificationsMenu.classList.contains('hud-glass-elevated')).toBe(
      true,
    );

    const profileMenu = openMenu(i18n.t('header.accountMenuAria'));
    expect(profileMenu.classList.contains('top-full')).toBe(true);
    expect(profileMenu.classList.contains('right-0')).toBe(true);
    expect(profileMenu.classList.contains('mt-2.5')).toBe(true);
    expect(profileMenu.classList.contains('bottom-full')).toBe(false);
    expect(profileMenu.classList.contains('left-0')).toBe(false);
    expect(profileMenu.classList.contains('mb-2.5')).toBe(false);
    expect(profileMenu.classList.contains('hud-glass-elevated')).toBe(true);
    expect(profileMenu.classList.contains('hud-scrollbar')).toBe(true);
  });

  it('positions notifications and profile popovers upward at top-start anchored to the outer bar when configured', () => {
    fixture.componentRef.setInput('menuPlacement', 'top-start');
    fixture.detectChanges();

    expect(fixture.componentInstance.menuPlacement()).toBe('top-start');

    const notificationsMenu = openMenu(i18n.t('header.upcomingTrips'));
    const notificationsWrapper = notificationsMenu.parentElement!;
    const barContainer = fixture.nativeElement.firstElementChild as HTMLElement;
    expect(notificationsWrapper.classList.contains('relative')).toBe(false);
    expect(barContainer.classList.contains('relative')).toBe(true);
    expect(notificationsMenu.classList.contains('bottom-full')).toBe(true);
    expect(notificationsMenu.classList.contains('left-0')).toBe(true);
    expect(notificationsMenu.classList.contains('mb-2.5')).toBe(true);
    expect(notificationsMenu.classList.contains('top-full')).toBe(false);
    expect(notificationsMenu.classList.contains('right-0')).toBe(false);
    expect(notificationsMenu.classList.contains('mt-2.5')).toBe(false);
    expect(notificationsMenu.classList.contains('hud-glass-elevated')).toBe(
      true,
    );

    const profileMenu = openMenu(i18n.t('header.accountMenuAria'));
    const profileWrapper = profileMenu.parentElement!;
    expect(profileWrapper.classList.contains('relative')).toBe(false);
    expect(profileMenu.classList.contains('bottom-full')).toBe(true);
    expect(profileMenu.classList.contains('left-0')).toBe(true);
    expect(profileMenu.classList.contains('mb-2.5')).toBe(true);
    expect(profileMenu.classList.contains('top-full')).toBe(false);
    expect(profileMenu.classList.contains('right-0')).toBe(false);
    expect(profileMenu.classList.contains('mt-2.5')).toBe(false);
    expect(profileMenu.classList.contains('hud-glass-elevated')).toBe(true);
    expect(profileMenu.classList.contains('hud-scrollbar')).toBe(true);

    fixture.componentRef.setInput('menuPlacement', 'bottom-end');
    fixture.detectChanges();

    expect(profileWrapper.classList.contains('relative')).toBe(true);
    expect(profileMenu.classList.contains('top-full')).toBe(true);
    expect(profileMenu.classList.contains('right-0')).toBe(true);
    expect(profileMenu.classList.contains('mt-2.5')).toBe(true);
    expect(profileMenu.classList.contains('bottom-full')).toBe(false);
    expect(profileMenu.classList.contains('left-0')).toBe(false);
    expect(profileMenu.classList.contains('mb-2.5')).toBe(false);
  });

  it('closes open popover and prevents default on Escape while ignoring already-prevented events', () => {
    openMenu(i18n.t('header.upcomingTrips'));

    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="menu"]')).not.toBeNull();

    const activeEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(activeEscape);
    fixture.detectChanges();
    expect(activeEscape.defaultPrevented).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();

    // Closed popover should not claim Escape
    const idleEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    document.dispatchEvent(idleEscape);
    expect(idleEscape.defaultPrevented).toBe(false);
  });
});
