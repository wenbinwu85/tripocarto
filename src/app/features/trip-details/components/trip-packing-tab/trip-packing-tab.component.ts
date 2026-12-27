import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {
  PackingItem,
  PackingPresetId,
  Trip,
} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';

@Component({
  selector: 'app-trip-packing-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatIconModule],
  templateUrl: './trip-packing-tab.component.html',
})
export class TripPackingTabComponent {
  readonly trip = input.required<Trip>();

  private readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);

  protected readonly packingPresetIds: Exclude<PackingPresetId, 'none'>[] = [
    'city',
    'beach',
    'international',
  ];

  readonly newPackingItemName = signal('');
  readonly newPackingItemCategory = signal('Essentials');
  readonly packingFilter = signal<'all' | 'unpacked' | 'packed'>('all');
  readonly showPackingPresets = signal(false);
  readonly editingPackingId = signal<string | null>(null);
  readonly editPackingName = signal('');
  readonly editPackingCategory = signal('Essentials');

  readonly totalPackingCount = computed(
    () => this.trip().packingList?.length ?? 0,
  );

  readonly packedCount = computed(
    () => this.trip().packingList?.filter(item => item.packed).length ?? 0,
  );

  readonly packingProgress = computed(() => {
    const total = this.totalPackingCount();
    return total === 0 ? 0 : Math.round((this.packedCount() / total) * 100);
  });

  readonly filteredPackingItems = computed(() => {
    const items = this.trip().packingList ?? [];
    const filter = this.packingFilter();
    if (filter === 'packed') return items.filter(i => i.packed);
    if (filter === 'unpacked') return items.filter(i => !i.packed);
    return items;
  });

  protected addPackingItem(): void {
    const name = this.newPackingItemName().trim();
    if (!name) return;
    this.tripService.addPackingItem(this.trip().id, {
      name,
      category: this.newPackingItemCategory(),
      packed: false,
    });
    this.newPackingItemName.set('');
  }

  protected applyPackingPreset(
    presetId: Exclude<PackingPresetId, 'none'>,
  ): void {
    const added = this.tripService.addPackingItemsBulk(
      this.trip().id,
      this.i18n.getPackingPresetItems(presetId),
    );
    this.showPackingPresets.set(false);
    this.tripService.showToast(
      added > 0
        ? this.i18n.t('packing.addedPresetItems', {
            count: added,
            label: this.i18n.getPackingPresetLabel(presetId),
          })
        : this.i18n.t('packing.presetAlreadyAdded'),
    );
  }

  protected startEditPacking(item: PackingItem): void {
    this.editPackingName.set(item.name);
    this.editPackingCategory.set(item.category);
    this.editingPackingId.set(item.id);
  }

  protected savePackingEdit(itemId: string): void {
    if (!this.editPackingName().trim()) return;
    this.tripService.updatePackingItem(this.trip().id, itemId, {
      name: this.editPackingName(),
      category: this.editPackingCategory(),
    });
    this.editingPackingId.set(null);
  }

  protected togglePackingItem(itemId: string): void {
    this.tripService.togglePackingItem(this.trip().id, itemId);
  }

  protected resetPackingList(): void {
    this.tripService.resetPackingList(this.trip().id);
  }

  protected clearPackedItems(): void {
    this.tripService.clearPackedItems(this.trip().id);
  }

  protected removePackingItem(itemId: string): void {
    this.tripService.removePackingItem(this.trip().id, itemId);
  }
}
