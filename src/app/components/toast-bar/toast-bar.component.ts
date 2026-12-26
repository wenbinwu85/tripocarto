import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';

@Component({
  selector: 'app-toast-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    @if (tripService.toast(); as toast) {
      <div
        role="status"
        aria-live="polite"
        class="no-print hud-glass-elevated hud-enter fixed bottom-16 left-1/2 z-[115] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full py-2 pr-2 pl-4 text-xs text-slate-900"
      >
        <span class="truncate font-medium">{{ toast.message }}</span>
        @if (toast.canUndo) {
          <button
            type="button"
            (click)="tripService.undoLastAction()"
            class="shrink-0 cursor-pointer rounded-full bg-slate-900 px-3 py-1 font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
          >
            {{ i18n.t('common.undo') }}
          </button>
        }
        <button
          type="button"
          (click)="tripService.dismissToast()"
          class="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/8 hover:text-slate-800"
          [attr.aria-label]="i18n.t('common.dismissNotification')"
        >
          <mat-icon class="h-[14px] w-[14px] text-[14px]">close</mat-icon>
        </button>
      </div>
    }
  `,
})
export class ToastBarComponent {
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
}
