import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {Router, RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {TranslationKey} from '../../core/i18n/en';
import {
  Location,
  Trip,
  TripDocument,
  TripPhoto,
} from '../../core/models/trip.model';
import {I18nService} from '../../core/services/i18n.service';
import {MediaStorageService} from '../../core/services/media-storage.service';
import {TripService} from '../../core/services/trip.service';
import {
  calculateTripDurationDays,
  isDateInTripRange,
  parseLocalDate,
} from '../../core/utils/date.utils';
import {downloadTextFile} from '../../core/utils/download.utils';
import {
  buildIcsFilename,
  buildTripIcs,
  countTripCalendarEvents,
} from '../../core/utils/ics.utils';
import {renderSanitizedMarkdown} from '../../core/utils/markdown.utils';
import {HeaderActionsComponent} from '../../shared/components/header-actions/header-actions.component';
import {
  type FocusedCoordinate,
  MapComponent,
  type MapFitPadding,
} from '../../shared/components/map/map.component';
import {TripFormModalComponent} from '../../shared/components/trip-form-modal/trip-form-modal.component';
import {LinkFormModalComponent} from './components/link-form-modal/link-form-modal.component';
import {LocationFormModalComponent} from './components/location-form-modal/location-form-modal.component';
import {NotesFormModalComponent} from './components/notes-form-modal/notes-form-modal.component';
import {PhotoFormModalComponent} from './components/photo-form-modal/photo-form-modal.component';
import {TripBudgetTabComponent} from './components/trip-budget-tab/trip-budget-tab.component';
import {TripDocumentsTabComponent} from './components/trip-documents-tab/trip-documents-tab.component';
import {TripItineraryTabComponent} from './components/trip-itinerary-tab/trip-itinerary-tab.component';
import {TripLinksTabComponent} from './components/trip-links-tab/trip-links-tab.component';
import {TripMediaLightboxesComponent} from './components/trip-media-lightboxes/trip-media-lightboxes.component';
import {TripPackingTabComponent} from './components/trip-packing-tab/trip-packing-tab.component';
import {TripPhotosTabComponent} from './components/trip-photos-tab/trip-photos-tab.component';
import {TripPrintSheetComponent} from './components/trip-print-sheet/trip-print-sheet.component';
import {TripRouteTimelineComponent} from './components/trip-route-timeline/trip-route-timeline.component';
import {TripWeatherCardComponent} from './components/trip-weather-card/trip-weather-card.component';

type DetailTab =
  | 'itinerary'
  | 'packing'
  | 'budget'
  | 'documents'
  | 'links'
  | 'photos';

const STOP_FOCUS_ZOOM = 13;
const VENUE_FOCUS_ZOOM = 14;

@Component({
  selector: 'app-trip-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatIconModule,
    MapComponent,
    HeaderActionsComponent,
    TripRouteTimelineComponent,
    TripWeatherCardComponent,
    TripItineraryTabComponent,
    TripPackingTabComponent,
    TripBudgetTabComponent,
    TripDocumentsTabComponent,
    TripLinksTabComponent,
    TripPhotosTabComponent,
    TripMediaLightboxesComponent,
    TripPrintSheetComponent,
    LocationFormModalComponent,
    LinkFormModalComponent,
    PhotoFormModalComponent,
    NotesFormModalComponent,
    TripFormModalComponent,
  ],
  host: {
    '(window:resize)': 'onWindowResize()',
  },
  templateUrl: './trip-details.component.html',
})
export class TripDetailsComponent {
  private readonly tripService = inject(TripService);
  private readonly mediaStorage = inject(MediaStorageService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly i18n = inject(I18nService);

  readonly id = input<string>();

  protected readonly tabDefinitions: {
    id: DetailTab;
    labelKey: TranslationKey;
    icon: string;
  }[] = [
    {id: 'itinerary', labelKey: 'details.tabItinerary', icon: 'event_note'},
    {id: 'packing', labelKey: 'details.tabPacking', icon: 'luggage'},
    {id: 'budget', labelKey: 'details.tabBudget', icon: 'account_balance_wallet'},
    {id: 'documents', labelKey: 'details.tabDocs', icon: 'folder_open'},
    {id: 'links', labelKey: 'details.tabLinks', icon: 'link'},
    {id: 'photos', labelKey: 'details.tabPhotos', icon: 'photo_library'},
  ];

  readonly activeTab = signal<DetailTab>('itinerary');
  readonly isTabsExpanded = signal(false);
  readonly isDossierCollapsed = signal(false);
  readonly confirmDeleteTrip = signal(false);
  readonly previewPhoto = signal<TripPhoto | null>(null);
  readonly previewDoc = signal<TripDocument | null>(null);
  readonly showActivityPinsOnMap = signal(true);
  readonly activeItineraryDayId = signal<string | null>(null);
  readonly focusedStopCoordinate = signal<FocusedCoordinate | null>(null);
  private stopFocusSeq = 0;

  readonly showAddLocationModal = signal(false);
  readonly showAddLinkModal = signal(false);
  readonly showAddPhotoModal = signal(false);
  readonly showEditNotesModal = signal(false);
  readonly showEditTripModal = signal(false);
  readonly selectedCoordinates = signal<{lat: number; lng: number} | null>(null);
  readonly editingLocationId = signal<string | null>(null);
  readonly editingLinkId = signal<string | null>(null);
  readonly editingPhotoId = signal<string | null>(null);

  private readonly viewportWidth = signal(
    this.isBrowser ? window.innerWidth : 1280,
  );

  readonly trip = computed(() => {
    const tripId = this.id();
    return tripId ? this.tripService.getTrip(tripId) : undefined;
  });

  readonly mapTrips = computed<Trip[]>(() => {
    const current = this.trip();
    return current ? [current] : [];
  });

  readonly sortedLocations = computed(() => {
    const locs = this.trip()?.locations ?? [];
    return [...locs].sort((a, b) => a.order - b.order);
  });

  readonly mapFitPadding = computed<MapFitPadding>(() => {
    const width = this.viewportWidth();
    if (width < 1024) {
      return {topLeft: [48, 84], bottomRight: [48, 92]};
    }
    const leftPadding = this.isDossierCollapsed() ? 60 : 428;
    const rightPadding = this.isTabsExpanded()
      ? Math.min(510, width - 440) + 72
      : 60;
    const bottomPadding = this.isTabsExpanded() ? 132 : 140;
    return {
      topLeft: [leftPadding, 76],
      bottomRight: [rightPadding, bottomPadding],
    };
  });

  readonly highlightedStopIds = computed<string[]>(() => {
    const activeDayId = this.activeItineraryDayId();
    const current = this.trip();
    if (!activeDayId || !current || this.activeTab() !== 'itinerary') {
      return [];
    }
    const day = (current.itinerary ?? []).find(d => d.id === activeDayId);
    if (!day) return [];

    const ids = new Set<string>();
    for (const act of day.activities) {
      if (act.locationId) ids.add(act.locationId);
    }
    const dayDate = parseLocalDate(day.date);
    if (dayDate) {
      for (const loc of current.locations) {
        if (
          loc.arrivalDate &&
          isDateInTripRange(dayDate, loc.arrivalDate, loc.departureDate)
        ) {
          ids.add(loc.id);
        }
      }
    }
    return [...ids];
  });

  readonly dateRangeLabel = computed(() => {
    const current = this.trip();
    return current
      ? this.i18n.formatTripDateRange(current.startDate, current.endDate)
      : '';
  });

  readonly durationLabel = computed(() => {
    const current = this.trip();
    const days = current
      ? calculateTripDurationDays(current.startDate, current.endDate)
      : null;
    return days !== null ? String(days) : '-';
  });

  readonly parsedNotes = computed(() => {
    const notes = this.trip()?.notes;
    return notes ? renderSanitizedMarkdown(notes, this.isBrowser) : '';
  });

  private readonly packedCount = computed(
    () => this.trip()?.packingList?.filter(item => item.packed).length ?? 0,
  );

  constructor() {
    effect(() => {
      const current = this.trip();
      if (!current || !this.isBrowser) return;
      for (const photo of current.photos) {
        if (photo.mediaId) {
          void this.mediaStorage.ensureObjectUrl(photo.mediaId);
        }
      }
    });
  }

  protected onWindowResize(): void {
    if (this.isBrowser) {
      this.viewportWidth.set(window.innerWidth);
    }
  }

  protected openTab(tab: DetailTab): void {
    this.activeTab.set(tab);
    this.isTabsExpanded.set(true);
  }

  protected getTabBadge(tab: DetailTab): string | null {
    const current = this.trip();
    if (!current) return null;
    switch (tab) {
      case 'itinerary': {
        const count = current.itinerary?.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'packing': {
        const total = current.packingList?.length ?? 0;
        return total > 0 ? `${this.packedCount()}/${total}` : null;
      }
      case 'budget': {
        const count = current.budget?.expenses.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'documents': {
        const count = current.documents?.length ?? 0;
        return count > 0 ? String(count) : null;
      }
      case 'links':
        return current.links.length > 0 ? String(current.links.length) : null;
      case 'photos':
        return current.photos.length > 0 ? String(current.photos.length) : null;
    }
  }

  protected exportCalendarIcs(trip: Trip): void {
    const count = countTripCalendarEvents(trip);
    if (count === 0) {
      this.tripService.showToast(this.i18n.t('toast.noCalendarEvents'));
      return;
    }

    if (this.isBrowser) {
      downloadTextFile(
        buildTripIcs(trip),
        'text/calendar;charset=utf-8',
        buildIcsFilename(trip.name),
      );
    }

    this.tripService.showToast(
      this.i18n.t('toast.exportedIcs', {
        count,
        unit:
          count === 1
            ? this.i18n.t('toast.eventUnitOne')
            : this.i18n.t('toast.eventUnitMany'),
      }),
    );
  }

  protected printTripDossier(): void {
    if (this.isBrowser && typeof window !== 'undefined') {
      window.print();
    }
  }

  protected duplicateCurrentTrip(): void {
    const current = this.trip();
    if (!current) return;
    const copy = this.tripService.duplicateTrip(current.id);
    if (copy) {
      void this.router.navigate(['/trip', copy.id]);
    }
  }

  protected focusStopOnMap(loc: Location): void {
    this.focusCoordinateOnMap(loc.lat, loc.lng, STOP_FOCUS_ZOOM);
  }

  protected focusCoordinateOnMap(
    lat: number,
    lng: number,
    zoom = VENUE_FOCUS_ZOOM,
  ): void {
    if (this.viewportWidth() < 1024) {
      this.isDossierCollapsed.set(true);
      this.isTabsExpanded.set(false);
    }
    this.stopFocusSeq += 1;
    this.focusedStopCoordinate.set({lat, lng, zoom, seq: this.stopFocusSeq});
  }

  protected editLocation(locationId: string): void {
    this.editingLocationId.set(locationId);
    this.showAddLocationModal.set(true);
  }

  protected closeLocationModal(): void {
    this.showAddLocationModal.set(false);
    this.selectedCoordinates.set(null);
    this.editingLocationId.set(null);
  }

  protected removeLocation(locationId: string): void {
    const tripId = this.id();
    if (tripId) {
      this.tripService.removeLocation(tripId, locationId);
    }
  }

  protected dropLocation(event: {
    previousIndex: number;
    currentIndex: number;
  }): void {
    const tripId = this.id();
    if (tripId) {
      this.tripService.reorderLocations(
        tripId,
        event.previousIndex,
        event.currentIndex,
      );
    }
  }

  protected editLink(linkId: string): void {
    this.editingLinkId.set(linkId);
    this.showAddLinkModal.set(true);
  }

  protected closeLinkModal(): void {
    this.showAddLinkModal.set(false);
    this.editingLinkId.set(null);
  }

  protected editPhoto(photoId: string): void {
    this.editingPhotoId.set(photoId);
    this.showAddPhotoModal.set(true);
  }

  protected closePhotoModal(): void {
    this.showAddPhotoModal.set(false);
    this.editingPhotoId.set(null);
  }

  protected onMapClick(coords: {lat: number; lng: number}): void {
    this.selectedCoordinates.set(coords);
    this.showAddLocationModal.set(true);
  }

  protected deleteTrip(): void {
    const tripId = this.id();
    if (tripId) {
      this.tripService.deleteTrip(tripId);
      void this.router.navigate(['/']);
    }
  }
}
