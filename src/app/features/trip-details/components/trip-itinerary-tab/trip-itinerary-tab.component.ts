import {DecimalPipe} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {CdkDragDrop, DragDropModule} from '@angular/cdk/drag-drop';
import {MatIconModule} from '@angular/material/icon';
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  tap,
} from 'rxjs';
import {
  ItineraryActivity,
  Location,
  Trip,
} from '../../../../core/models/trip.model';
import {
  GeocodingResult,
  GeocodingService,
} from '../../../../core/services/geocoding.service';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripService} from '../../../../core/services/trip.service';
import {generateDateRangeStrings} from '../../../../core/utils/date.utils';

@Component({
  selector: 'app-trip-itinerary-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FormsModule, MatIconModule, DragDropModule],
  templateUrl: './trip-itinerary-tab.component.html',
})
export class TripItineraryTabComponent {
  readonly trip = input.required<Trip>();
  readonly sortedLocations = input.required<Location[]>();
  readonly showActivityPins = input.required<boolean>();
  readonly activeDayId = input<string | null>(null);

  readonly showActivityPinsChange = output<boolean>();
  readonly activeDayIdChange = output<string | null>();
  readonly focusStop = output<Location>();
  readonly focusCoordinate = output<{lat: number; lng: number; zoom?: number}>();

  private readonly tripService = inject(TripService);
  private readonly geocodingService = inject(GeocodingService);
  readonly i18n = inject(I18nService);

  readonly showAddItineraryDay = signal(false);
  readonly newItineraryDate = signal('');
  readonly itineraryError = signal('');
  readonly showAddActivityForDay = signal<string | null>(null);
  readonly newActivityTitle = signal('');
  readonly newActivityTime = signal('');
  readonly newActivityDesc = signal('');
  readonly newActivityLocationId = signal('');
  readonly newActivityPlaceName = signal('');
  readonly newActivityLat = signal<number | null>(null);
  readonly newActivityLng = signal<number | null>(null);
  protected readonly newVenueQuery = signal('');
  protected readonly newVenueResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingNewVenue = signal(false);

  readonly editingActivityKey = signal<string | null>(null);
  readonly editActivityTitle = signal('');
  readonly editActivityTime = signal('');
  readonly editActivityDesc = signal('');
  readonly editActivityLocationId = signal('');
  readonly editActivityPlaceName = signal('');
  readonly editActivityLat = signal<number | null>(null);
  readonly editActivityLng = signal<number | null>(null);
  protected readonly editVenueQuery = signal('');
  protected readonly editVenueResults = signal<GeocodingResult[]>([]);
  protected readonly isSearchingEditVenue = signal(false);

  private readonly newVenueSearch$ = new Subject<string>();
  private readonly editVenueSearch$ = new Subject<string>();

  readonly missingItineraryDayCount = computed(() => {
    const current = this.trip();
    const allDates = generateDateRangeStrings(
      current.startDate,
      current.endDate,
    );
    if (allDates.length === 0) return 0;
    const existing = new Set((current.itinerary ?? []).map(d => d.date));
    return allDates.filter(d => !existing.has(d)).length;
  });

  readonly geocodedActivityCount = computed(() => {
    let count = 0;
    for (const day of this.trip().itinerary ?? []) {
      for (const act of day.activities) {
        if (
          typeof act.lat === 'number' &&
          Number.isFinite(act.lat) &&
          typeof act.lng === 'number' &&
          Number.isFinite(act.lng)
        ) {
          count += 1;
        }
      }
    }
    return count;
  });

  constructor() {
    this.newVenueSearch$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        tap(q => this.isSearchingNewVenue.set(q.trim().length >= 2)),
        switchMap(q => {
          const loc = this.getLinkedLocation(this.newActivityLocationId());
          return this.geocodingService.searchVenues(
            q,
            loc ? {lat: loc.lat, lng: loc.lng} : undefined,
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.newVenueResults.set(results);
        this.isSearchingNewVenue.set(false);
      });

    this.editVenueSearch$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        tap(q => this.isSearchingEditVenue.set(q.trim().length >= 2)),
        switchMap(q => {
          const loc = this.getLinkedLocation(this.editActivityLocationId());
          return this.geocodingService.searchVenues(
            q,
            loc ? {lat: loc.lat, lng: loc.lng} : undefined,
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.editVenueResults.set(results);
        this.isSearchingEditVenue.set(false);
      });
  }

  protected toggleShowActivityPins(): void {
    this.showActivityPinsChange.emit(!this.showActivityPins());
  }

  protected toggleActiveItineraryDay(dayId: string): void {
    this.activeDayIdChange.emit(this.activeDayId() === dayId ? null : dayId);
  }

  protected getLinkedLocation(locationId?: string): Location | undefined {
    if (!locationId) return undefined;
    return this.sortedLocations().find(loc => loc.id === locationId);
  }

  protected dropActivity(
    event: CdkDragDrop<string>,
    targetDayId: string,
  ): void {
    const sourceDayId = event.previousContainer.data;
    if (
      sourceDayId === targetDayId &&
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    this.tripService.reorderItineraryActivities(
      this.trip().id,
      sourceDayId,
      targetDayId,
      event.previousIndex,
      event.currentIndex,
    );
  }

  protected generateMissingDays(): void {
    this.tripService.generateItineraryDaysFromDates(this.trip().id);
  }

  protected toggleAddItineraryDay(): void {
    this.itineraryError.set('');
    this.showAddItineraryDay.update(v => !v);
  }

  protected closeAddItineraryDay(): void {
    this.showAddItineraryDay.set(false);
    this.itineraryError.set('');
  }

  protected onItineraryDateChange(value: string): void {
    this.newItineraryDate.set(value);
    this.itineraryError.set('');
  }

  protected addItineraryDay(): void {
    const date = this.newItineraryDate().trim();
    if (!date) {
      this.itineraryError.set(this.i18n.t('itinerary.chooseDateError'));
      return;
    }
    const added = this.tripService.addItineraryDay(this.trip().id, date);
    if (!added) {
      this.itineraryError.set(this.i18n.t('itinerary.duplicateDateError'));
      return;
    }
    this.newItineraryDate.set('');
    this.itineraryError.set('');
    this.showAddItineraryDay.set(false);
  }

  protected removeItineraryDay(dayId: string): void {
    this.tripService.removeItineraryDay(this.trip().id, dayId);
  }

  protected onNewVenueQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.newVenueQuery.set(value);
    if (value.trim().length < 2) {
      this.newVenueResults.set([]);
      this.isSearchingNewVenue.set(false);
    }
    this.newVenueSearch$.next(value);
  }

  protected selectNewActivityVenue(result: GeocodingResult): void {
    this.newActivityPlaceName.set(result.displayName);
    this.newActivityLat.set(result.lat);
    this.newActivityLng.set(result.lng);
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.isSearchingNewVenue.set(false);
  }

  protected clearNewActivityVenue(): void {
    this.newActivityPlaceName.set('');
    this.newActivityLat.set(null);
    this.newActivityLng.set(null);
  }

  protected onEditVenueQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.editVenueQuery.set(value);
    if (value.trim().length < 2) {
      this.editVenueResults.set([]);
      this.isSearchingEditVenue.set(false);
    }
    this.editVenueSearch$.next(value);
  }

  protected selectEditActivityVenue(result: GeocodingResult): void {
    this.editActivityPlaceName.set(result.displayName);
    this.editActivityLat.set(result.lat);
    this.editActivityLng.set(result.lng);
    this.editVenueQuery.set('');
    this.editVenueResults.set([]);
    this.isSearchingEditVenue.set(false);
  }

  protected clearEditActivityVenue(): void {
    this.editActivityPlaceName.set('');
    this.editActivityLat.set(null);
    this.editActivityLng.set(null);
  }

  protected openAddActivity(dayId: string): void {
    this.editingActivityKey.set(null);
    this.newActivityTitle.set('');
    this.newActivityTime.set('');
    this.newActivityDesc.set('');
    this.newActivityLocationId.set('');
    this.clearNewActivityVenue();
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.showAddActivityForDay.set(dayId);
  }

  protected addActivity(dayId: string): void {
    const title = this.newActivityTitle().trim();
    if (!title) return;

    const lat = this.newActivityLat();
    const lng = this.newActivityLng();
    this.tripService.addItineraryActivity(this.trip().id, dayId, {
      title,
      time: this.newActivityTime().trim() || undefined,
      description: this.newActivityDesc().trim() || undefined,
      locationId: this.newActivityLocationId().trim() || undefined,
      placeName:
        lat !== null && lng !== null
          ? this.newActivityPlaceName().trim() || undefined
          : undefined,
      lat: lat !== null && lng !== null ? lat : undefined,
      lng: lat !== null && lng !== null ? lng : undefined,
    });
    this.newActivityTitle.set('');
    this.newActivityTime.set('');
    this.newActivityDesc.set('');
    this.newActivityLocationId.set('');
    this.clearNewActivityVenue();
    this.newVenueQuery.set('');
    this.newVenueResults.set([]);
    this.showAddActivityForDay.set(null);
  }

  protected startEditActivity(
    dayId: string,
    activity: ItineraryActivity,
  ): void {
    this.showAddActivityForDay.set(null);
    this.editActivityTitle.set(activity.title);
    this.editActivityTime.set(activity.time ?? '');
    this.editActivityDesc.set(activity.description ?? '');
    this.editActivityLocationId.set(activity.locationId ?? '');
    this.editActivityPlaceName.set(activity.placeName ?? '');
    this.editActivityLat.set(activity.lat ?? null);
    this.editActivityLng.set(activity.lng ?? null);
    this.editVenueQuery.set('');
    this.editVenueResults.set([]);
    this.editingActivityKey.set(`${dayId}:${activity.id}`);
  }

  protected saveActivityEdit(dayId: string, activityId: string): void {
    if (!this.editActivityTitle().trim()) return;
    const lat = this.editActivityLat();
    const lng = this.editActivityLng();
    this.tripService.updateItineraryActivity(this.trip().id, dayId, activityId, {
      title: this.editActivityTitle(),
      time: this.editActivityTime(),
      description: this.editActivityDesc(),
      locationId: this.editActivityLocationId(),
      placeName:
        lat !== null && lng !== null
          ? this.editActivityPlaceName().trim() || undefined
          : undefined,
      lat: lat !== null && lng !== null ? lat : undefined,
      lng: lat !== null && lng !== null ? lng : undefined,
    });
    this.editingActivityKey.set(null);
  }

  protected removeActivity(dayId: string, activityId: string): void {
    this.tripService.removeItineraryActivity(this.trip().id, dayId, activityId);
  }
}
