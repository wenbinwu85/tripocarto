import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
} from '@angular/core';
import {FormBuilder, ReactiveFormsModule, Validators} from '@angular/forms';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {
  nonEmptyTrimmedValidator,
  requiredHttpUrlValidator,
} from '../../../../core/utils/form-validators';
import {ModalShellComponent} from '../../../../shared/components/modal-shell/modal-shell.component';

@Component({
  selector: 'app-link-form-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="linkId() ? i18n.t('linkModal.editTitle') : i18n.t('linkModal.addTitle')"
      titleId="link-modal-title"
      (closeModal)="closeModal.emit()"
    >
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

      <ng-container modalFooter>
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
      </ng-container>
    </app-modal-shell>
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
    url: ['', [requiredHttpUrlValidator]],
  });

  ngOnInit(): void {
    const id = this.linkId();
    if (!id) return;
    const trip = this.tripService.getTrip(this.tripId());
    const link = trip?.links.find(l => l.id === id);
    if (link) {
      this.linkForm.patchValue({title: link.title, url: link.url});
    }
  }

  onSubmit(): void {
    if (this.linkForm.invalid) return;

    const title = (this.linkForm.value.title ?? '').trim();
    const url = (this.linkForm.value.url ?? '').trim();
    const id = this.linkId();

    if (id) {
      this.tripService.updateTripLink(this.tripId(), id, {title, url});
    } else {
      this.tripService.addTripLink(this.tripId(), {title, url});
    }
    this.closeModal.emit();
  }
}
