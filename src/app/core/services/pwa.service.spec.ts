import {TestBed} from '@angular/core/testing';
import {SwUpdate, VersionEvent} from '@angular/service-worker';
import {Subject} from 'rxjs';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {PwaService} from './pwa.service';

describe('PwaService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks online and offline window events', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(PwaService);

    window.dispatchEvent(new Event('offline'));
    expect(service.isOnline()).toBe(false);

    window.dispatchEvent(new Event('online'));
    expect(service.isOnline()).toBe(true);
  });

  it('captures beforeinstallprompt and prompts installation cleanly', async () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(PwaService);

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const fakeEvent = new Event('beforeinstallprompt', {cancelable: true});
    Object.assign(fakeEvent, {
      prompt: promptMock,
      userChoice: Promise.resolve({outcome: 'accepted'}),
    });

    window.dispatchEvent(fakeEvent);
    expect(fakeEvent.defaultPrevented).toBe(true);
    expect(service.canInstall()).toBe(true);

    const accepted = await service.promptInstall();
    expect(accepted).toBe(true);
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(service.canInstall()).toBe(false);
  });

  it('sets updateAvailable when SwUpdate emits VERSION_READY', () => {
    const versionUpdates$ = new Subject<VersionEvent>();
    const activateUpdate = vi.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: SwUpdate,
          useValue: {
            isEnabled: true,
            versionUpdates: versionUpdates$.asObservable(),
            activateUpdate,
          },
        },
      ],
    });

    const service = TestBed.inject(PwaService);
    expect(service.updateAvailable()).toBe(false);

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: {hash: 'v1'},
      latestVersion: {hash: 'v2'},
    });
    expect(service.updateAvailable()).toBe(true);
  });
});
