import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {renderSanitizedMarkdown} from '../../../../core/utils/markdown.utils';
import {ModalShellComponent} from '../../../../shared/components/modal-shell/modal-shell.component';

@Component({
  selector: 'app-notes-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="i18n.t('notesModal.title')"
      titleId="notes-modal-title"
      maxWidthClass="sm:max-w-2xl"
      bodyClass="hud-scrollbar min-h-[260px] flex-1 overflow-y-auto p-6 sm:h-[400px] sm:flex-none"
      footerClass="flex items-center justify-between gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4"
      (closeModal)="closeModal.emit()"
    >
      <div
        modalHeaderExtra
        class="flex rounded-full border border-slate-900/8 bg-white/75 p-0.5"
      >
        <button
          type="button"
          (click)="viewMode.set('edit')"
          [class]="
            viewMode() === 'edit'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
          "
          class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
        >
          {{ i18n.t('notesModal.editTab') }}
        </button>
        <button
          type="button"
          (click)="viewMode.set('preview')"
          [class]="
            viewMode() === 'preview'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
          "
          class="min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
        >
          {{ i18n.t('notesModal.previewTab') }}
        </button>
      </div>

      <form
        id="notes-form"
        [formGroup]="notesForm"
        (ngSubmit)="onSubmit()"
        class="flex h-full flex-col gap-4"
      >
        @if (viewMode() === 'edit') {
          <div class="flex h-full flex-col gap-1.5">
            <div class="flex items-center justify-between">
              <label for="notes" class="text-sm font-medium text-slate-700">
                {{ i18n.t('notesModal.label') }}
              </label>
              <a
                href="https://www.markdownguide.org/cheat-sheet/"
                target="_blank"
                rel="noopener noreferrer"
                class="flex items-center gap-1 text-xs text-blue-600 hover:underline"
              >
                <mat-icon class="h-[14px] w-[14px] text-[14px]">help_outline</mat-icon>
                {{ i18n.t('notesModal.formattingGuide') }}
              </a>
            </div>
            <textarea
              id="notes"
              formControlName="notes"
              [placeholder]="i18n.t('notesModal.placeholder')"
              class="h-full w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            ></textarea>
          </div>
        } @else {
          <div class="flex h-full flex-col gap-1.5">
            <span class="text-sm font-medium text-slate-700">
              {{ i18n.t('notesModal.previewTab') }}
            </span>
            <div
              class="prose prose-sm prose-slate h-full w-full max-w-none overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
              [innerHTML]="parsedNotes()"
            ></div>
          </div>
        }
      </form>

      <ng-container modalFooter>
        <span class="font-mono text-[11px] text-slate-500">
          {{ i18n.t('notesModal.charCount', {count: notesText().length}) }}
        </span>
        <div class="flex gap-3">
          <button
            type="button"
            (click)="closeModal.emit()"
            class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
          >
            {{ i18n.t('common.cancel') }}
          </button>
          <button
            type="submit"
            form="notes-form"
            [disabled]="notesForm.invalid"
            class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
          >
            {{ i18n.t('notesModal.saveButton') }}
          </button>
        </div>
      </ng-container>
    </app-modal-shell>
  `,
})
export class NotesFormModalComponent implements OnInit {
  readonly tripId = input.required<string>();
  readonly closeModal = output<void>();

  readonly viewMode = signal<'edit' | 'preview'>('edit');
  readonly notesText = signal('');

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly notesForm = this.fb.group({
    notes: ['', [Validators.maxLength(5000)]],
  });

  readonly parsedNotes = computed(() => {
    const rawNotes = this.notesText();
    if (!rawNotes.trim()) {
      return `<p class="text-slate-400 italic">${this.i18n.t('notesModal.nothingToPreview')}</p>`;
    }
    return renderSanitizedMarkdown(rawNotes, this.isBrowser);
  });

  constructor() {
    this.notesForm.controls.notes.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(value => {
        this.notesText.set(value ?? '');
      });
  }

  ngOnInit(): void {
    const trip = this.tripService.getTrip(this.tripId());
    if (trip) {
      const initialNotes = trip.notes || '';
      this.notesForm.patchValue({notes: initialNotes});
      this.notesText.set(initialNotes);
    }
  }

  onSubmit(): void {
    if (this.notesForm.invalid) return;

    const trip = this.tripService.getTrip(this.tripId());
    if (trip) {
      this.tripService.updateTrip({
        ...trip,
        notes: this.notesForm.value.notes ?? '',
      });
    }
    this.closeModal.emit();
  }
}
