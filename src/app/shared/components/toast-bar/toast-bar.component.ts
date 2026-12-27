import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../../core/services/i18n.service';
import {ToastService} from '../../../core/services/toast.service';
import {TripService} from '../../../core/services/trip.service';

@Component({
  selector: 'app-toast-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    @if (toastService.toast(); as toast) {
      <div
        role="status"
        aria-live="polite"
        class="no-print hud-glass-elevated hud-enter fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-[115] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-full py-1.5 pr-1.5 pl-4 text-xs text-slate-900"
      >
        <span class="truncate font-medium">{{ toast.message }}</span>
        @if (toast.canUndo) {
          <button
            type="button"
            (click)="tripService.undoLastAction()"
            class="min-h-9 shrink-0 cursor-pointer rounded-full bg-slate-900 px-3.5 py-1.5 font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39] active:scale-95"
          >
            {{ i18n.t('common.undo') }}
          </button>
        }
        <button
          type="button"
          (click)="toastService.dismiss()"
          class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/8 hover:text-slate-800 active:scale-95"
          [attr.aria-label]="i18n.t('common.dismissNotification')"
        >
          <mat-icon class="h-[16px] w-[16px] text-[16px]">close</mat-icon>
        </button>
      </div>
    }
  `,
})
export class ToastBarComponent {
  readonly toastService = inject(ToastService);
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
}
