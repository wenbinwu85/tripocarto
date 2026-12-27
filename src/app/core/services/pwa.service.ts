import {
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {SwUpdate, VersionReadyEvent} from '@angular/service-worker';
import {Subscription, filter} from 'rxjs';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

@Injectable({providedIn: 'root'})
export class PwaService implements OnDestroy {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly swUpdate = inject(SwUpdate, {optional: true});

  readonly isOnline = signal<boolean>(
    this.isBrowser && typeof navigator !== 'undefined'
      ? navigator.onLine
      : true,
  );
  readonly updateAvailable = signal(false);
  readonly canInstall = signal(false);

  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private swSubscription: Subscription | null = null;

  private readonly onOnline = () => this.isOnline.set(true);
  private readonly onOffline = () => this.isOnline.set(false);
  private readonly onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
    this.canInstall.set(true);
  };
  private readonly onAppInstalled = () => {
    this.deferredInstallPrompt = null;
    this.canInstall.set(false);
  };

  constructor() {
    if (this.isBrowser) {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
      window.addEventListener(
        'beforeinstallprompt',
        this.onBeforeInstallPrompt,
      );
      window.addEventListener('appinstalled', this.onAppInstalled);

      if (this.swUpdate?.isEnabled) {
        this.swSubscription = this.swUpdate.versionUpdates
          .pipe(
            filter(
              (evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY',
            ),
          )
          .subscribe(() => {
            this.updateAvailable.set(true);
          });
      }
    }
  }

  ngOnDestroy(): void {
    this.swSubscription?.unsubscribe();
    this.swSubscription = null;
    if (this.isBrowser) {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener(
        'beforeinstallprompt',
        this.onBeforeInstallPrompt,
      );
      window.removeEventListener('appinstalled', this.onAppInstalled);
    }
  }

  async promptInstall(): Promise<boolean> {
    const promptEvent = this.deferredInstallPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const {outcome} = await promptEvent.userChoice;
    this.deferredInstallPrompt = null;
    this.canInstall.set(false);
    return outcome === 'accepted';
  }

  async activateUpdateAndReload(): Promise<void> {
    if (this.swUpdate?.isEnabled) {
      await this.swUpdate.activateUpdate();
    }
    this.updateAvailable.set(false);
    if (this.isBrowser) {
      window.location.reload();
    }
  }
}
