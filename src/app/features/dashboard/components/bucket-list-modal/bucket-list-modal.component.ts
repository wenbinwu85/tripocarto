import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {BucketList} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {nonEmptyTrimmedValidator} from '../../../../core/utils/form-validators';
import {TRIP_COLOR_SWATCHES} from '../../../../core/utils/trip-presets';
import {ModalShellComponent} from '../../../../shared/components/modal-shell/modal-shell.component';

const DEFAULT_LIST_COLOR = '#f59e0b';

@Component({
  selector: 'app-bucket-list-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="list() ? i18n.t('bucketModal.editTitle') : i18n.t('bucketModal.createTitle')"
      titleId="bucket-list-modal-title"
      footerClass="flex items-center justify-between gap-3 border-t border-slate-900/8 bg-[#f3f0ea]/50 px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4"
      (closeModal)="closeModal.emit()"
    >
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
            maxlength="100"
            required
            formControlName="name"
            [placeholder]="i18n.t('bucketModal.namePlaceholder')"
            class="min-h-10 w-full rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <label for="listDescription" class="text-sm font-medium text-slate-700">
              {{ i18n.t('bucketModal.descriptionLabel') }}
            </label>
            <span class="font-mono text-[10px] text-slate-400">
              {{ descriptionLength() }}/200
            </span>
          </div>
          <textarea
            id="listDescription"
            rows="2"
            maxlength="200"
            formControlName="description"
            [placeholder]="i18n.t('bucketModal.descriptionPlaceholder')"
            class="min-h-10 w-full resize-y rounded-xl border border-slate-900/15 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-[#d95d39] focus:outline-none focus:ring-2 focus:ring-[#d95d39]/20"
          ></textarea>
        </div>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-sm font-medium text-slate-700">
            {{ i18n.t('bucketModal.colorLabel') }}
          </legend>
          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            @for (swatch of colorSwatches; track swatch.hex) {
              <button
                type="button"
                data-color-swatch
                (click)="setColor(swatch.hex)"
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-2 text-white transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#d95d39]/40 sm:h-8 sm:w-8"
                [style.backgroundColor]="swatch.hex"
                [class]="
                  isSwatchSelected(swatch.hex)
                    ? 'scale-105 border-slate-900 ring-2 ring-slate-900/20'
                    : 'border-white shadow-sm'
                "
                [title]="i18n.getColorSwatchLabel(swatch.hex)"
                [attr.aria-label]="
                  i18n.t('tripModal.selectColorAria', {
                    label: i18n.getColorSwatchLabel(swatch.hex),
                  })
                "
                [attr.aria-pressed]="isSwatchSelected(swatch.hex)"
              >
                @if (isSwatchSelected(swatch.hex)) {
                  <mat-icon
                    aria-hidden="true"
                    class="h-[15px] w-[15px] text-[15px] drop-shadow-sm"
                  >
                    check
                  </mat-icon>
                }
              </button>
            }
            <label
              class="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/15 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-900/30 sm:min-h-8 sm:px-2.5 sm:text-[11px]"
              [title]="i18n.t('tripModal.customColorTitle')"
            >
              <input
                id="color"
                type="color"
                formControlName="color"
                [attr.aria-label]="i18n.t('bucketModal.customColorAria')"
                class="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span class="font-mono text-[10px] uppercase">{{ colorValue() }}</span>
            </label>
          </div>
          <p class="text-xs text-slate-500">
            {{ i18n.t('bucketModal.colorHint') }}
          </p>
        </fieldset>
      </form>

      <ng-container modalFooter>
        @if (list()) {
          @if (!confirmDelete()) {
            <button
              type="button"
              (click)="confirmDelete.set(true)"
              class="min-h-11 cursor-pointer rounded-full px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 sm:min-h-10 sm:py-2"
            >
              {{ i18n.t('common.delete') }}
            </button>
          } @else {
            <div class="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-2.5 py-1.5">
              <span class="text-xs font-medium text-red-700">
                {{ i18n.t('bucketModal.deleteConfirm') }}
              </span>
              <button
                type="button"
                (click)="confirmDelete.set(false)"
                class="min-h-10 cursor-pointer rounded-lg px-3 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-900 sm:min-h-9"
              >
                {{ i18n.t('common.no') }}
              </button>
              <button
                type="button"
                (click)="onDelete()"
                class="min-h-10 cursor-pointer rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-red-700 sm:min-h-9"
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
      </ng-container>
    </app-modal-shell>
  `,
})
export class BucketListModalComponent implements OnInit {
  readonly list = input<BucketList | undefined>(undefined);
  readonly closeModal = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  protected readonly colorSwatches = TRIP_COLOR_SWATCHES;
  protected readonly confirmDelete = signal(false);
  protected readonly colorValue = signal(DEFAULT_LIST_COLOR);
  protected readonly descriptionLength = signal(0);

  readonly listForm = this.fb.group({
    name: ['', [nonEmptyTrimmedValidator, Validators.maxLength(100)]],
    description: ['', [Validators.maxLength(200)]],
    color: [DEFAULT_LIST_COLOR, [Validators.required]],
  });

  constructor() {
    this.listForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(val => {
      this.colorValue.set(val.color || DEFAULT_LIST_COLOR);
      this.descriptionLength.set((val.description ?? '').length);
    });
  }

  ngOnInit(): void {
    const existing = this.list();
    if (existing) {
      this.listForm.patchValue({
        name: existing.name,
        description: existing.description ?? '',
        color: existing.color,
      });
    }
  }

  protected setColor(hex: string): void {
    this.listForm.controls.color.setValue(hex);
  }

  protected isSwatchSelected(hex: string): boolean {
    return this.colorValue().toLowerCase() === hex.toLowerCase();
  }

  onSubmit(): void {
    if (this.listForm.invalid) return;

    const name = (this.listForm.value.name ?? '').trim();
    const description = (this.listForm.value.description ?? '').trim();
    const color = this.listForm.value.color || DEFAULT_LIST_COLOR;
    const existing = this.list();

    if (existing) {
      this.tripService.updateBucketList(existing.id, name, color, description);
    } else {
      this.tripService.addBucketList(name, color, description || undefined);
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
