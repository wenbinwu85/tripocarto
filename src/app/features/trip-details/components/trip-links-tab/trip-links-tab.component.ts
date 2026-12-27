import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {Trip} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';

@Component({
  selector: 'app-trip-links-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="mb-4 flex items-center justify-between">
      <h2 class="flex items-center gap-2 font-serif text-base font-semibold text-slate-900">
        <mat-icon class="h-[18px] w-[18px] text-[18px] text-[#d95d39]">link</mat-icon>
        {{ i18n.t('links.heading') }}
      </h2>
      <button
        type="button"
        (click)="addLink.emit()"
        class="cursor-pointer rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-[#fcfbf8] transition-colors hover:bg-[#d95d39]"
      >
        {{ i18n.t('links.addLink') }}
      </button>
    </div>
    <div class="flex flex-col gap-2">
      @for (link of trip().links; track link.id) {
        <div class="group flex items-center justify-between gap-2 rounded-2xl border border-slate-900/8 bg-white/80 p-3 transition-all hover:border-slate-900/18 hover:bg-white">
          <a
            [href]="link.url"
            target="_blank"
            rel="noopener noreferrer"
            class="flex min-w-0 flex-1 items-center gap-2.5 text-sm font-medium text-slate-800 hover:text-[#d95d39]"
          >
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ea] text-slate-600">
              <mat-icon class="h-[16px] w-[16px] text-[16px]">open_in_new</mat-icon>
            </span>
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ link.title }}</p>
              <p class="truncate font-mono text-[10px] text-slate-400">
                {{ link.url }}
              </p>
            </div>
          </a>
          <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
            <button
              type="button"
              (click)="editLink.emit(link.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900/5 hover:text-slate-900 lg:h-8 lg:w-8"
              [attr.aria-label]="i18n.t('common.edit') + ' ' + link.title"
            >
              <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">edit</mat-icon>
            </button>
            <button
              type="button"
              (click)="removeLink(link.id)"
              class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/10 hover:text-red-500 lg:h-8 lg:w-8"
              [attr.aria-label]="i18n.t('dashboard.removeAria', {name: link.title})"
            >
              <mat-icon class="h-[16px] w-[16px] text-[16px] lg:h-[15px] lg:w-[15px] lg:text-[15px]">delete</mat-icon>
            </button>
          </div>
        </div>
      } @empty {
        <p class="py-8 text-center text-xs italic text-slate-500">
          {{ i18n.t('links.noLinks') }}
        </p>
      }
    </div>
  `,
})
export class TripLinksTabComponent {
  readonly trip = input.required<Trip>();
  readonly addLink = output<void>();
  readonly editLink = output<string>();

  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  protected removeLink(linkId: string): void {
    this.tripService.removeTripLink(this.trip().id, linkId);
  }
}
