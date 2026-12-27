import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {
  BucketList,
  BucketListItem,
  Trip,
  TripSortOption,
} from '../../core/models/trip.model';
import {I18nService} from '../../core/services/i18n.service';
import {TripService} from '../../core/services/trip.service';
import {
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {TripFormModalComponent} from '../../shared/components/trip-form-modal/trip-form-modal.component';
import {BucketListFormModalComponent} from './components/bucket-list-form-modal/bucket-list-form-modal.component';
import {BucketListModalComponent} from './components/bucket-list-modal/bucket-list-modal.component';
import {DashboardBucketListsComponent} from './components/dashboard-bucket-lists/dashboard-bucket-lists.component';
import {DashboardCalendarComponent} from './components/dashboard-calendar/dashboard-calendar.component';
import {DashboardJourneysListComponent} from './components/dashboard-journeys-list/dashboard-journeys-list.component';

type AtlasSection = 'journeys' | 'bucket' | 'calendar';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    MapComponent,
    TripFormModalComponent,
    BucketListFormModalComponent,
    BucketListModalComponent,
    DashboardJourneysListComponent,
    DashboardBucketListsComponent,
    DashboardCalendarComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
  },
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  readonly tripService = inject(TripService);
  readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly activeSection = signal<AtlasSection>('journeys');
  readonly hoveredTripId = signal<string | null>(null);
  readonly showAddModal = signal(false);
  readonly showAddBucketListModal = signal(false);
  readonly showBucketListModal = signal(false);
  readonly selectedListId = signal<string | null>(null);
  readonly selectedList = signal<BucketList | undefined>(undefined);
  readonly editingBucketListItem = signal<BucketListItem | null>(null);
  readonly isSidebarCollapsed = signal(false);
  readonly mobileSheetHeight = signal<'half' | 'full'>('half');
  private sheetTouchStartY: number | null = null;

  private readonly isDesktop = signal(
    this.isBrowser ? window.innerWidth >= 768 : true,
  );
  private readonly viewportHeight = signal(
    this.isBrowser ? window.innerHeight : 800,
  );

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    if (this.isDesktop()) {
      return this.isSidebarCollapsed()
        ? {topLeft: [56, 92], bottomRight: [56, 92]}
        : {topLeft: [412, 92], bottomRight: [56, 92]};
    }
    if (this.isSidebarCollapsed()) {
      return {topLeft: [40, 84], bottomRight: [40, 96]};
    }
    const bottomPad =
      this.mobileSheetHeight() === 'half'
        ? Math.round(this.viewportHeight() * 0.58)
        : 96;
    return {topLeft: [36, 76], bottomRight: [36, bottomPad]};
  });

  readonly filteredTrips = computed(() => {
    const query = this.tripService.searchQuery().toLowerCase().trim();
    const status = this.tripService.filterStatus();
    const sortBy = this.tripService.sortBy();
    let trips = this.tripService.trips();

    if (status !== 'all') {
      trips = trips.filter(t => t.status === status);
    }

    if (query) {
      trips = trips.filter(
        trip =>
          trip.name.toLowerCase().includes(query) ||
          trip.description.toLowerCase().includes(query) ||
          trip.locations.some(loc => loc.name.toLowerCase().includes(query)),
      );
    }

    return [...trips].sort((a, b) => this.compareTrips(a, b, sortBy));
  });

  protected onTripCreated(trip: Trip): void {
    void this.router.navigate(['/trip', trip.id]);
  }

  protected duplicateTrip(tripId: string): void {
    this.tripService.duplicateTrip(tripId);
  }

  protected promoteToNewTrip(listId: string, itemId: string): void {
    const created = this.tripService.promoteBucketItemToTrip(listId, itemId);
    if (created) {
      void this.router.navigate(['/trip', created.id]);
    }
  }

  protected promoteToExistingTrip(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.tripService.promoteBucketItemToTrip(listId, itemId, tripId);
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.isDesktop.set(window.innerWidth >= 768);
      this.viewportHeight.set(window.innerHeight);
    }
  }

  protected toggleMobileSheetHeight(): void {
    this.mobileSheetHeight.update(h => (h === 'half' ? 'full' : 'half'));
  }

  protected onSheetTouchStart(event: TouchEvent): void {
    this.sheetTouchStartY = event.touches[0]?.clientY ?? null;
  }

  protected onSheetTouchEnd(event: TouchEvent): void {
    if (this.sheetTouchStartY === null) return;
    const endY = event.changedTouches[0]?.clientY ?? this.sheetTouchStartY;
    const deltaY = endY - this.sheetTouchStartY;
    this.sheetTouchStartY = null;

    if (Math.abs(deltaY) < 40) return;
    if (deltaY > 0) {
      if (this.mobileSheetHeight() === 'full') {
        this.mobileSheetHeight.set('half');
      } else {
        this.isSidebarCollapsed.set(true);
      }
    } else if (this.mobileSheetHeight() === 'half') {
      this.mobileSheetHeight.set('full');
    }
  }

  protected openBucketListModal(list?: BucketList): void {
    this.selectedList.set(list);
    this.showBucketListModal.set(true);
  }

  protected closeBucketListModal(): void {
    this.showBucketListModal.set(false);
    this.selectedList.set(undefined);
  }

  protected openBucketListItemModal(
    listId: string,
    item?: BucketListItem,
  ): void {
    this.selectedListId.set(listId);
    this.editingBucketListItem.set(item ?? null);
    this.showAddBucketListModal.set(true);
  }

  protected closeBucketListItemModal(): void {
    this.showAddBucketListModal.set(false);
    this.selectedListId.set(null);
    this.editingBucketListItem.set(null);
  }

  protected toggleVisited(listId: string, item: BucketListItem): void {
    this.tripService.updateBucketListItem(listId, {
      ...item,
      visited: !item.visited,
    });
  }

  private compareTrips(a: Trip, b: Trip, sortBy: TripSortOption): number {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'updated': {
        const aTime = a.updatedAt ?? a.createdAt ?? '';
        const bTime = b.updatedAt ?? b.createdAt ?? '';
        return bTime.localeCompare(aTime);
      }
      case 'newest': {
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
      case 'soonest':
      default: {
        if (a.status !== b.status) {
          return a.status === 'planned' ? -1 : 1;
        }
        if (a.status === 'planned') {
          if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
          if (!a.startDate) return 1;
          if (!b.startDate) return -1;
          return a.startDate.localeCompare(b.startDate);
        }
        if (!a.startDate && !b.startDate) return a.name.localeCompare(b.name);
        if (!a.startDate) return 1;
        if (!b.startDate) return -1;
        return b.startDate.localeCompare(a.startDate);
      }
    }
  }
}
