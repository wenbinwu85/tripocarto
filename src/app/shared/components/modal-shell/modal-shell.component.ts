import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../../core/services/i18n.service';

@Component({
  selector: 'app-modal-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '(document:keydown.escape)': 'closeModal.emit()',
  },
  template: `
    <div
      class="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="titleId()"
    >
      <button
        type="button"
        [attr.aria-label]="i18n.t('common.closeModal')"
        (click)="closeModal.emit()"
        class="fixed inset-0 cursor-default border-0 bg-slate-950/35 backdrop-blur-md"
      ></button>

      <div
        class="hud-glass-elevated hud-sheet-enter sm:hud-enter relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none sm:rounded-[24px]"
        [class]="maxWidthClass()"
      >
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <div class="flex min-w-0 items-center gap-4">
            <div class="min-w-0">
              <h2
                [id]="titleId()"
                class="font-serif text-lg font-semibold text-slate-900"
              >
                {{ title() }}
              </h2>
              <ng-content select="[modalSubtitle]" />
            </div>
            <ng-content select="[modalHeaderExtra]" />
          </div>
          <button
            type="button"
            (click)="closeModal.emit()"
            [attr.aria-label]="i18n.t('common.close')"
            class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/6 hover:text-slate-700"
          >
            <mat-icon class="flex h-5 w-5 items-center justify-center text-xl">close</mat-icon>
          </button>
        </div>

        <ng-content select="[modalSubheader]" />

        <div [class]="bodyClass()">
          <ng-content />
        </div>

        <div [class]="footerClass()">
          <ng-content select="[modalFooter]" />
        </div>
      </div>
    </div>
  `,
})
export class ModalShellComponent {
  readonly title = input.required<string>();
  readonly titleId = input.required<string>();
  readonly maxWidthClass = input<string>('sm:max-w-md');
  readonly bodyClass = input<string>('hud-scrollbar overflow-y-auto p-6');
  readonly footerClass = input<string>(
    'flex justify-end gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4',
  );
  readonly closeModal = output<void>();

  readonly i18n = inject(I18nService);
}
