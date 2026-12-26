import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {I18nService} from '../../services/i18n.service';
import {TripService} from '../../services/trip.service';

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

const httpUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  if (!value) return {required: true};
  return HTTP_URL_RE.test(value) ? null : {invalidUrl: true};
};

@Component({
  selector: 'app-link-form-modal',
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
      aria-labelledby="link-modal-title"
    >
      <button
        type="button"
        [attr.aria-label]="i18n.t('common.closeModal')"
        (click)="closeModal.emit()"
        class="fixed inset-0 cursor-default border-0 bg-slate-950/35 backdrop-blur-md"
      ></button>

      <div
        class="hud-glass-elevated hud-sheet-enter sm:hud-enter relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none sm:max-w-md sm:rounded-[24px]"
      >
        <div class="flex items-center justify-between border-b border-slate-900/8 bg-[#f3f0ea]/60 px-6 py-4">
          <h2 id="link-modal-title" class="font-serif text-lg font-semibold text-slate-900">
            {{ linkId() ? i18n.t('linkModal.editTitle') : i18n.t('linkModal.addTitle') }}
          </h2>
          <button
            type="button"
            (click)="closeModal.emit()"
            [attr.aria-label]="i18n.t('common.close')"
            class="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600"
          >
            <mat-icon class="flex h-5 w-5 items-center justify-center text-xl">close</mat-icon>
          </button>
        </div>

        <div class="custom-scrollbar overflow-y-auto p-6">
          <form
            id="link-form"
            [formGroup]="linkForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            <div class="flex flex-col gap-1.5">
              <label for="linkTitle" class="text-sm font-medium text-slate-700">
                {{ i18n.t('linkModal.titleLabel') }}
              </label>
              <input
                id="linkTitle"
                type="text"
                formControlName="title"
                [placeholder]="i18n.t('linkModal.titlePlaceholder')"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <label for="linkUrl" class="text-sm font-medium text-slate-700">
                {{ i18n.t('linkModal.urlLabel') }}
              </label>
              <input
                id="linkUrl"
                type="url"
                formControlName="url"
                placeholder="https://..."
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              @if (
                linkForm.controls.url.hasError('invalidUrl') &&
                (linkForm.controls.url.touched || linkForm.controls.url.dirty)
              ) {
                <p class="text-xs text-red-600">
                  {{ i18n.t('linkModal.invalidUrl') }}
                </p>
              }
            </div>
          </form>
        </div>

        <div class="flex justify-end gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          <button
            type="button"
            (click)="closeModal.emit()"
            class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 sm:min-h-10 sm:py-2"
          >
            {{ i18n.t('common.cancel') }}
          </button>
          <button
            type="submit"
            form="link-form"
            [disabled]="linkForm.invalid"
            class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
          >
            {{ linkId() ? i18n.t('common.saveChanges') : i18n.t('linkModal.addTitle') }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class LinkFormModalComponent implements OnInit {
  readonly tripId = input.required<string>();
  readonly linkId = input<string | null>(null);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  readonly linkForm = this.fb.group({
    title: ['', [nonEmptyTrimmedValidator, Validators.maxLength(50)]],
    url: ['', [httpUrlValidator]],
  });

  ngOnInit(): void {
    const id = this.linkId();
    if (id) {
      const trip = this.tripService.getTrip(this.tripId());
      const link = trip?.links.find(l => l.id === id);
      if (link) {
        this.linkForm.patchValue({
          title: link.title,
          url: link.url,
        });
      }
    }
  }

  onSubmit(): void {
    if (this.linkForm.invalid) return;

    const trip = this.tripService.getTrip(this.tripId());
    if (!trip) return;

    const title = (this.linkForm.value.title ?? '').trim();
    const url = (this.linkForm.value.url ?? '').trim();
    const id = this.linkId();

    if (id) {
      const updatedLinks = trip.links.map(l =>
        l.id === id ? {...l, title, url} : l,
      );
      this.tripService.updateTrip({...trip, links: updatedLinks});
    } else {
      const newLink = {
        id:
          typeof globalThis.crypto?.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : Math.random().toString(36).slice(2, 10),
        title,
        url,
      };
      this.tripService.updateTrip({...trip, links: [...trip.links, newLink]});
    }
    this.closeModal.emit();
  }
}
