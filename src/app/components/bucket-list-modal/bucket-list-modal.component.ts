import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
  signal,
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
import {BucketList} from '../../models/trip.model';

const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

@Component({
  selector: 'app-bucket-list-modal',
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
      aria-labelledby="bucket-list-modal-title"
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
          <h2 id="bucket-list-modal-title" class="font-serif text-lg font-semibold text-slate-900">
            {{ list() ? i18n.t('bucketModal.editTitle') : i18n.t('bucketModal.createTitle') }}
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
            id="bucket-list-form"
            [formGroup]="listForm"
            (ngSubmit)="onSubmit()"
            class="flex flex-col gap-4"
          >
            <div class="flex flex-col gap-1.5">
              <label for="listName" class="text-sm font-medium text-slate-700">
                {{ i18n.t('bucketModal.nameLabel') }}
              </label>
              <input
                id="listName"
                type="text"
                formControlName="name"
                [placeholder]="i18n.t('bucketModal.namePlaceholder')"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div class="flex flex-col gap-1.5">
              <label for="color" class="text-sm font-medium text-slate-700">
                {{ i18n.t('bucketModal.colorLabel') }}
              </label>
              <div class="flex items-center gap-3">
                <input
                  id="color"
                  type="color"
                  formControlName="color"
                  class="h-10 w-10 cursor-pointer rounded-lg border border-slate-300 p-1"
                />
                <span class="text-sm text-slate-500">
                  {{ i18n.t('bucketModal.colorHint') }}
                </span>
              </div>
            </div>
          </form>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          @if (list()) {
            @if (!confirmDelete()) {
              <button
                type="button"
                (click)="confirmDelete.set(true)"
                class="min-h-11 rounded-lg px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 sm:min-h-10 sm:py-2"
              >
                {{ i18n.t('common.delete') }}
              </button>
            } @else {
              <div class="flex items-center gap-2 rounded-lg bg-red-50 px-2.5 py-1.5">
                <span class="text-xs font-medium text-red-700">
                  {{ i18n.t('bucketModal.deleteConfirm') }}
                </span>
                <button
                  type="button"
                  (click)="confirmDelete.set(false)"
                  class="min-h-9 cursor-pointer rounded px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                >
                  {{ i18n.t('common.no') }}
                </button>
                <button
                  type="button"
                  (click)="onDelete()"
                  class="min-h-9 cursor-pointer rounded bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
                >
                  {{ i18n.t('common.yes') }}
                </button>
              </div>
            }
          } @else {
            <div></div>
          }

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
              form="bucket-list-form"
              [disabled]="listForm.invalid"
              class="min-h-11 cursor-pointer rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-[#fcfbf8] shadow-sm transition-colors hover:bg-[#d95d39] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:py-2"
            >
              {{ list() ? i18n.t('common.saveChanges') : i18n.t('bucketModal.createButton') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class BucketListModalComponent implements OnInit {
  readonly list = input<BucketList | undefined>(undefined);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  protected readonly confirmDelete = signal(false);

  readonly listForm = this.fb.group({
    name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(100)]],
    color: ['#f59e0b', [Validators.required]],
  });

  ngOnInit(): void {
    const existing = this.list();
    if (existing) {
      this.listForm.patchValue({
        name: existing.name,
        color: existing.color,
      });
    }
  }

  onSubmit(): void {
    if (this.listForm.invalid) return;

    const name = (this.listForm.value.name ?? '').trim();
    const color = this.listForm.value.color ?? '#f59e0b';
    const existing = this.list();

    if (existing) {
      this.tripService.updateBucketList(existing.id, name, color);
    } else {
      this.tripService.addBucketList(name, color);
    }
    this.closeModal.emit();
  }

  onDelete(): void {
    const existing = this.list();
    if (existing) {
      this.tripService.deleteBucketList(existing.id);
      this.closeModal.emit();
    }
  }
}
