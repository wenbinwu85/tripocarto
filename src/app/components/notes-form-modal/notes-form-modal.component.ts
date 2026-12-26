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
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';

@Component({
  selector: 'app-notes-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  host: {
    '(document:keydown.escape)': 'closeModal.emit()',
  },
  template: `
    <div
      class="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-modal-title"
    >
      <button
        type="button"
        [attr.aria-label]="i18n.t('common.closeModal')"
        (click)="closeModal.emit()"
        class="fixed inset-0 cursor-default border-0 bg-slate-950/35 backdrop-blur-md"
      ></button>

      <div
        class="hud-glass-elevated hud-sheet-enter sm:hud-enter relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none sm:max-w-2xl sm:rounded-[24px]"
      >
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <div class="flex items-center gap-4">
            <h2 id="notes-modal-title" class="font-serif text-lg font-semibold text-slate-900">
              {{ i18n.t('notesModal.title') }}
            </h2>
            <div class="flex rounded-full border border-slate-900/8 bg-white/75 p-0.5">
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
          </div>
          <button
            type="button"
            (click)="closeModal.emit()"
            [attr.aria-label]="i18n.t('common.close')"
            class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600"
          >
            <mat-icon class="flex h-5 w-5 items-center justify-center text-xl">close</mat-icon>
          </button>
        </div>

        <div class="custom-scrollbar min-h-[260px] flex-1 overflow-y-auto p-6 sm:h-[400px] sm:flex-none">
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
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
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
        </div>
      </div>
    </div>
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
    const html = marked.parse(rawNotes, {async: false}) as string;
    return this.isBrowser ? DOMPurify.sanitize(html) : html;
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
