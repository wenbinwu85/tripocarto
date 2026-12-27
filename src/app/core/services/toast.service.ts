import {Injectable, OnDestroy, signal} from '@angular/core';

export interface ToastMessage {
  id: number;
  message: string;
  canUndo: boolean;
}

const TOAST_DURATION_MS = 6000;

@Injectable({providedIn: 'root'})
export class ToastService implements OnDestroy {
  private toastCounter = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly toast = signal<ToastMessage | null>(null);

  ngOnDestroy(): void {
    this.clearTimer();
  }

  show(message: string, canUndo = false): void {
    this.toastCounter += 1;
    this.toast.set({id: this.toastCounter, message, canUndo});
    this.clearTimer();
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
      this.toastTimer = null;
    }, TOAST_DURATION_MS);
  }

  dismiss(): void {
    this.clearTimer();
    this.toast.set(null);
  }

  private clearTimer(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }
}
