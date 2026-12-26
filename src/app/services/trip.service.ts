import {
  Injectable,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  BucketList,
  BucketListItem,
  DEFAULT_CURRENCY,
  Expense,
  ItineraryActivity,
  ItineraryDay,
  Location,
  PackingItem,
  Trip,
  TripDocument,
  TripPhoto,
  TripSortOption,
} from '../models/trip.model';
import {
  generateDateRangeStrings,
  shiftDateString,
} from '../utils/date.utils';
import {
  compareActivitiesByTime,
  createDefaultBucketLists,
  createDefaultTrips,
  generateId,
  isRecord,
  normalizeLocations,
  reorderArray,
  reviveBucketList,
  reviveTrip,
} from '../utils/trip-storage.utils';
import {TripStorageService} from './trip-storage.service';
import {I18nService} from './i18n.service';
import {MediaStorageService} from './media-storage.service';

export interface ToastMessage {
  id: number;
  message: string;
  canUndo: boolean;
}

interface UndoSnapshot {
  label: string;
  trips: Trip[];
  bucketLists: BucketList[];
}

export interface ImportResult {
  ok: boolean;
  error?: string;
  tripsCount?: number;
  bucketListsCount?: number;
}

const MAX_UNDO_SNAPSHOTS = 10;
const TOAST_DURATION_MS = 6000;
const ISO_COUNTRY_CODE_RE = /^[A-Z]{2}$/;

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  uk: 'GB',
  'united kingdom': 'GB',
  'great britain': 'GB',
  英国: 'GB',
  france: 'FR',
  法国: 'FR',
  italy: 'IT',
  意大利: 'IT',
  japan: 'JP',
  日本: 'JP',
  china: 'CN',
  中国: 'CN',
  usa: 'US',
  'united states': 'US',
  us: 'US',
  美国: 'US',
  spain: 'ES',
  西班牙: 'ES',
  germany: 'DE',
  德国: 'DE',
  switzerland: 'CH',
  瑞士: 'CH',
  norway: 'NO',
  挪威: 'NO',
  iceland: 'IS',
  冰岛: 'IS',
  portugal: 'PT',
  葡萄牙: 'PT',
  greece: 'GR',
  希腊: 'GR',
  peru: 'PE',
  秘鲁: 'PE',
  australia: 'AU',
  澳大利亚: 'AU',
  canada: 'CA',
  加拿大: 'CA',
  'south korea': 'KR',
  korea: 'KR',
  韩国: 'KR',
  thailand: 'TH',
  泰国: 'TH',
  singapore: 'SG',
  新加坡: 'SG',
};

function resolveCountryIsoCode(loc: Location): string | null {
  const direct = loc.countryCode?.trim().toUpperCase();
  if (direct && ISO_COUNTRY_CODE_RE.test(direct)) {
    return direct;
  }

  const countryName = loc.countryName?.trim().toLowerCase();
  if (countryName && COUNTRY_NAME_TO_ISO[countryName]) {
    return COUNTRY_NAME_TO_ISO[countryName];
  }

  const parts = loc.name
    .split(/[,，]/)
    .map(part => part.trim().toLowerCase())
    .filter(Boolean);
  const trailing = parts.at(-1);
  if (trailing && COUNTRY_NAME_TO_ISO[trailing]) {
    return COUNTRY_NAME_TO_ISO[trailing];
  }

  return null;
}

@Injectable({
  providedIn: 'root',
})
export class TripService implements OnDestroy {
  private readonly storage = inject(TripStorageService);
  private readonly i18n = inject(I18nService);
  private readonly mediaStorage = inject(MediaStorageService);

  private readonly initialData = this.storage.loadInitialData();
  private readonly tripsSignal = signal<Trip[]>(this.initialData.trips);
  private readonly bucketListsSignal = signal<BucketList[]>(
    this.initialData.bucketLists,
  );

  private undoStack: UndoSnapshot[] = [];
  private toastCounter = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly toast = signal<ToastMessage | null>(null);

  // Storage telemetry proxies
  readonly storageStatus = this.storage.status;
  readonly storageError = this.storage.errorMessage;
  readonly lastSavedAt = this.storage.lastSavedAt;
  readonly storageBytesUsed = this.storage.bytesUsed;

  readonly trips = this.tripsSignal.asReadonly();
  readonly bucketLists = this.bucketListsSignal.asReadonly();
  readonly totalBucketListItems = computed(() =>
    this.bucketLists().reduce((total, list) => total + list.items.length, 0),
  );

  readonly searchQuery = signal('');
  readonly filterStatus = signal<'all' | 'planned' | 'past'>('all');
  readonly sortBy = signal<TripSortOption>('soonest');
  readonly showBucketListOnMap = signal(true);
  readonly showCountriesOnMap = signal(false);

  readonly pastTrips = computed(() =>
    this.trips().filter(t => t.status === 'past'),
  );
  readonly plannedTrips = computed(() =>
    this.trips().filter(t => t.status === 'planned'),
  );

  readonly visitedCountryCodes = computed<string[]>(() => {
    const codes = new Set<string>();
    for (const trip of this.pastTrips()) {
      for (const loc of trip.locations) {
        const code = resolveCountryIsoCode(loc);
        if (code) {
          codes.add(code);
        }
      }
    }
    return [...codes];
  });

  readonly plannedCountryCodes = computed<string[]>(() => {
    const visited = new Set(this.visitedCountryCodes());
    const codes = new Set<string>();
    for (const trip of this.plannedTrips()) {
      for (const loc of trip.locations) {
        const code = resolveCountryIsoCode(loc);
        if (code && !visited.has(code)) {
          codes.add(code);
        }
      }
    }
    return [...codes];
  });

  readonly totalCountriesVisited = computed(() => {
    const countries = new Set<string>();
    for (const trip of this.pastTrips()) {
      for (const loc of trip.locations) {
        const code = loc.countryCode?.trim().toUpperCase();
        if (code) {
          countries.add(code);
          continue;
        }
        const parts = loc.name
          .split(/[,，]/)
          .map(part => part.trim())
          .filter(Boolean);
        const country = parts.at(-1);
        if (country) {
          countries.add(country.toLowerCase());
        }
      }
    }
    return countries.size;
  });

  constructor() {
    this.storage.registerExternalSyncHandler(({trips, bucketLists}) => {
      this.tripsSignal.set(trips);
      this.bucketListsSignal.set(bucketLists);
    });
    void this.pruneUnusedMedia();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  flushStorage(): void {
    this.storage.flush();
  }

  getTrip(id: string): Trip | undefined {
    return this.trips().find(t => t.id === id);
  }

  // --- Toast & Undo ---
  showToast(message: string, canUndo = false): void {
    this.toastCounter += 1;
    this.toast.set({id: this.toastCounter, message, canUndo});
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
      this.toastTimer = null;
    }, TOAST_DURATION_MS);
  }

  dismissToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.set(null);
  }

  undoLastAction(): boolean {
    const snapshot = this.undoStack.pop();
    if (!snapshot) return false;

    this.tripsSignal.set(snapshot.trips);
    this.bucketListsSignal.set(snapshot.bucketLists);
    this.storage.scheduleFullSync(snapshot.trips, snapshot.bucketLists);
    this.showToast(this.i18n.t('toast.restored', {label: snapshot.label}), false);
    return true;
  }

  // --- Trips ---
  addTrip(trip: Omit<Trip, 'id'>): Trip {
    const now = new Date().toISOString();
    const newTrip: Trip = {
      ...trip,
      id: generateId(),
      name: trip.name.trim(),
      description: trip.description.trim(),
      createdAt: trip.createdAt ?? now,
      updatedAt: now,
      locations: normalizeLocations(trip.locations),
      itinerary: trip.itinerary ?? [],
      packingList: trip.packingList ?? [],
      budget: trip.budget
        ? {
            total: trip.budget.total,
            expenses: trip.budget.expenses ?? [],
            currency: trip.budget.currency?.trim().toUpperCase() || DEFAULT_CURRENCY,
            travelers: Math.min(
              99,
              Math.max(1, Math.trunc(trip.budget.travelers ?? 1)),
            ),
          }
        : {
            total: 0,
            expenses: [],
            currency: DEFAULT_CURRENCY,
            travelers: 1,
          },
      documents: trip.documents ?? [],
    };
    this.tripsSignal.update(trips => [...trips, newTrip]);
    this.storage.scheduleTripSave(newTrip);
    return newTrip;
  }

  updateTrip(updatedTrip: Trip): void {
    const normalized: Trip = {
      ...updatedTrip,
      name: updatedTrip.name.trim(),
      description: updatedTrip.description.trim(),
      updatedAt: new Date().toISOString(),
      locations: normalizeLocations(updatedTrip.locations),
    };
    this.tripsSignal.update(trips =>
      trips.map(t => (t.id === normalized.id ? normalized : t)),
    );
    this.storage.scheduleTripSave(normalized);
  }

  deleteTrip(id: string): void {
    const target = this.getTrip(id);
    if (!target) return;
    this.pushUndoSnapshot(`"${target.name}"`);
    this.tripsSignal.update(trips => trips.filter(t => t.id !== id));
    this.storage.scheduleTripDelete(id);
    this.showToast(this.i18n.t('toast.deletedTrip', {name: target.name}), true);
  }

  duplicateTrip(id: string): Trip | undefined {
    const source = this.getTrip(id);
    if (!source) return undefined;

    const now = new Date().toISOString();
    const locationIdMap = new Map<string, string>();
    const clonedLocations = normalizeLocations(source.locations).map(loc => {
      const nextId = generateId();
      locationIdMap.set(loc.id, nextId);
      return {...loc, id: nextId};
    });

    const clonedItinerary = (source.itinerary ?? []).map(day => ({
      id: generateId(),
      date: day.date,
      activities: day.activities.map(act => ({
        ...act,
        id: generateId(),
        locationId: act.locationId
          ? locationIdMap.get(act.locationId)
          : undefined,
      })),
    }));

    const clonedPacking = (source.packingList ?? []).map(item => ({
      ...item,
      id: generateId(),
      packed: false,
    }));

    const clonedExpenses = (source.budget?.expenses ?? []).map(exp => ({
      ...exp,
      id: generateId(),
    }));

    const clonedDocs = (source.documents ?? []).map(doc => ({
      ...doc,
      id: generateId(),
    }));

    const clonedLinks = source.links.map(link => ({...link, id: generateId()}));
    const clonedPhotos = source.photos.map(photo => ({
      ...photo,
      id: generateId(),
    }));

    const copy: Trip = {
      ...source,
      id: generateId(),
      name: `${source.name}${this.i18n.t('trip.copySuffix')}`,
      status: 'planned',
      createdAt: now,
      updatedAt: now,
      locations: clonedLocations,
      itinerary: clonedItinerary,
      packingList: clonedPacking,
      budget: {
        total: source.budget?.total ?? 0,
        expenses: clonedExpenses,
        currency: source.budget?.currency || DEFAULT_CURRENCY,
        travelers: Math.min(
          99,
          Math.max(1, Math.trunc(source.budget?.travelers ?? 1)),
        ),
      },
      documents: clonedDocs,
      links: clonedLinks,
      photos: clonedPhotos,
    };

    this.tripsSignal.update(trips => [...trips, copy]);
    this.storage.scheduleTripSave(copy);
    this.showToast(this.i18n.t('toast.duplicatedTrip', {name: source.name}));
    return copy;
  }

  toggleTripStatus(id: string): void {
    const target = this.getTrip(id);
    if (!target) return;
    const nextStatus = target.status === 'planned' ? 'past' : 'planned';
    this.updateTrip({...target, status: nextStatus});
    this.showToast(
      this.i18n.t('toast.markedStatus', {
        name: target.name,
        status: this.i18n.getStatusLabel(nextStatus),
      }),
    );
  }

  // --- Locations ---
  addLocation(tripId: string, location: Omit<Location, 'id'>): void {
    const trimmedName = location.name.trim();
    if (!trimmedName) return;

    const newLocation: Location = {
      ...location,
      name: trimmedName,
      id: generateId(),
    };
    this.mutateTrip(tripId, t => ({
      ...t,
      locations: normalizeLocations([...t.locations, newLocation]),
    }));
  }

  updateLocation(
    tripId: string,
    locationId: string,
    patch: Partial<
      Pick<
        Location,
        | 'name'
        | 'lat'
        | 'lng'
        | 'countryCode'
        | 'countryName'
        | 'arrivalDate'
        | 'departureDate'
        | 'transportMode'
      >
    >,
  ): void {
    this.mutateTrip(tripId, t => {
      const updatedLocations = t.locations.map(loc => {
        if (loc.id !== locationId) return loc;
        const nextName =
          patch.name !== undefined ? patch.name.trim() : loc.name;
        if (!nextName) return loc;
        return {
          ...loc,
          name: nextName,
          lat: patch.lat !== undefined ? patch.lat : loc.lat,
          lng: patch.lng !== undefined ? patch.lng : loc.lng,
          countryCode:
            patch.countryCode !== undefined
              ? patch.countryCode.trim().toUpperCase() || undefined
              : loc.countryCode,
          countryName:
            patch.countryName !== undefined
              ? patch.countryName.trim() || undefined
              : loc.countryName,
          arrivalDate:
            patch.arrivalDate !== undefined
              ? patch.arrivalDate.trim() || undefined
              : loc.arrivalDate,
          departureDate:
            patch.departureDate !== undefined
              ? patch.departureDate.trim() || undefined
              : loc.departureDate,
          transportMode:
            patch.transportMode !== undefined
              ? patch.transportMode || undefined
              : loc.transportMode,
        };
      });
      return {...t, locations: normalizeLocations(updatedLocations)};
    });
  }

  removeLocation(tripId: string, locationId: string): void {
    const trip = this.getTrip(tripId);
    const loc = trip?.locations.find(l => l.id === locationId);
    if (!trip || !loc) return;

    this.pushUndoSnapshot(`"${loc.name}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      locations: normalizeLocations(
        t.locations.filter(l => l.id !== locationId),
      ),
      itinerary: (t.itinerary ?? []).map(day => ({
        ...day,
        activities: day.activities.map(act =>
          act.locationId === locationId ? {...act, locationId: undefined} : act,
        ),
      })),
    }));
    this.showToast(this.i18n.t('toast.removedStop', {name: loc.name}), true);
  }

  reorderLocations(
    tripId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    this.mutateTrip(tripId, t => {
      const newLocations = normalizeLocations(t.locations);
      if (
        previousIndex < 0 ||
        currentIndex < 0 ||
        previousIndex >= newLocations.length ||
        currentIndex >= newLocations.length
      ) {
        return t;
      }
      reorderArray(newLocations, previousIndex, currentIndex);
      return {
        ...t,
        locations: newLocations.map((loc, index) => ({...loc, order: index})),
      };
    });
  }

  // --- Itinerary ---
  addItineraryDay(tripId: string, date: string): boolean {
    const trimmedDate = date.trim();
    if (!trimmedDate) return false;

    const trip = this.getTrip(tripId);
    if (!trip) return false;

    const exists = (trip.itinerary ?? []).some(day => day.date === trimmedDate);
    if (exists) return false;

    this.mutateTrip(tripId, t => {
      const newDay: ItineraryDay = {
        id: generateId(),
        date: trimmedDate,
        activities: [],
      };
      const itinerary = [...(t.itinerary ?? []), newDay].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      return {...t, itinerary};
    });
    return true;
  }

  generateItineraryDaysFromDates(tripId: string): number {
    const trip = this.getTrip(tripId);
    if (!trip) return 0;

    const allDates = generateDateRangeStrings(trip.startDate, trip.endDate);
    if (allDates.length === 0) return 0;

    const existingDates = new Set((trip.itinerary ?? []).map(d => d.date));
    const missingDates = allDates.filter(d => !existingDates.has(d));
    if (missingDates.length === 0) return 0;

    this.mutateTrip(tripId, t => {
      const created: ItineraryDay[] = missingDates.map(date => ({
        id: generateId(),
        date,
        activities: [],
      }));
      const itinerary = [...(t.itinerary ?? []), ...created].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      return {...t, itinerary};
    });
    this.showToast(
      this.i18n.t('toast.generatedDays', {
        count: missingDates.length,
        unit:
          missingDates.length === 1
            ? this.i18n.t('toast.dayUnitOne')
            : this.i18n.t('toast.dayUnitMany'),
      }),
    );
    return missingDates.length;
  }

  removeItineraryDay(tripId: string, dayId: string): void {
    const trip = this.getTrip(tripId);
    const day = trip?.itinerary?.find(d => d.id === dayId);
    if (!trip || !day) return;

    this.pushUndoSnapshot(this.i18n.t('toast.dayLabel', {date: day.date}));
    this.mutateTrip(tripId, t => ({
      ...t,
      itinerary: (t.itinerary ?? []).filter(d => d.id !== dayId),
    }));
    this.showToast(this.i18n.t('toast.removedDay', {date: day.date}), true);
  }

  addItineraryActivity(
    tripId: string,
    dayId: string,
    activity: Omit<ItineraryActivity, 'id'>,
  ): void {
    const trimmedTitle = activity.title.trim();
    if (!trimmedTitle) return;

    this.mutateTrip(tripId, t => {
      if (!t.itinerary) return t;
      const hasCoords =
        typeof activity.lat === 'number' &&
        Number.isFinite(activity.lat) &&
        activity.lat >= -90 &&
        activity.lat <= 90 &&
        typeof activity.lng === 'number' &&
        Number.isFinite(activity.lng) &&
        activity.lng >= -180 &&
        activity.lng <= 180;
      const newActivity: ItineraryActivity = {
        id: generateId(),
        title: trimmedTitle,
        time: activity.time?.trim() || undefined,
        description: activity.description?.trim() || undefined,
        locationId: activity.locationId?.trim() || undefined,
        placeName: hasCoords ? activity.placeName?.trim() || undefined : undefined,
        lat: hasCoords ? activity.lat : undefined,
        lng: hasCoords ? activity.lng : undefined,
      };
      const itinerary = t.itinerary.map(day =>
        day.id === dayId
          ? {
              ...day,
              activities: [...day.activities, newActivity].sort(
                compareActivitiesByTime,
              ),
            }
          : day,
      );
      return {...t, itinerary};
    });
  }

  updateItineraryActivity(
    tripId: string,
    dayId: string,
    activityId: string,
    patch: Partial<Omit<ItineraryActivity, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => {
      if (!t.itinerary) return t;
      const itinerary = t.itinerary.map(day => {
        if (day.id !== dayId) return day;
        const activities = day.activities
          .map(act => {
            if (act.id !== activityId) return act;
            const nextTitle =
              patch.title !== undefined ? patch.title.trim() : act.title;
            if (!nextTitle) return act;

            const updateCoords = 'lat' in patch || 'lng' in patch;
            const candLat = 'lat' in patch ? patch.lat : act.lat;
            const candLng = 'lng' in patch ? patch.lng : act.lng;
            const validCoords =
              typeof candLat === 'number' &&
              Number.isFinite(candLat) &&
              candLat >= -90 &&
              candLat <= 90 &&
              typeof candLng === 'number' &&
              Number.isFinite(candLng) &&
              candLng >= -180 &&
              candLng <= 180;

            return {
              ...act,
              title: nextTitle,
              time:
                patch.time !== undefined
                  ? patch.time.trim() || undefined
                  : act.time,
              description:
                patch.description !== undefined
                  ? patch.description.trim() || undefined
                  : act.description,
              locationId:
                patch.locationId !== undefined
                  ? patch.locationId.trim() || undefined
                  : act.locationId,
              placeName: updateCoords
                ? validCoords
                  ? ('placeName' in patch
                      ? patch.placeName?.trim()
                      : act.placeName) || undefined
                  : undefined
                : 'placeName' in patch
                  ? patch.placeName?.trim() || undefined
                  : act.placeName,
              lat: updateCoords ? (validCoords ? candLat : undefined) : act.lat,
              lng: updateCoords ? (validCoords ? candLng : undefined) : act.lng,
            };
          })
          .sort(compareActivitiesByTime);
        return {...day, activities};
      });
      return {...t, itinerary};
    });
  }

  removeItineraryActivity(
    tripId: string,
    dayId: string,
    activityId: string,
  ): void {
    const trip = this.getTrip(tripId);
    const day = trip?.itinerary?.find(d => d.id === dayId);
    const act = day?.activities.find(a => a.id === activityId);
    if (!trip || !day || !act) return;

    this.pushUndoSnapshot(`"${act.title}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      itinerary: (t.itinerary ?? []).map(d =>
        d.id === dayId
          ? {
              ...d,
              activities: d.activities.filter(a => a.id !== activityId),
            }
          : d,
      ),
    }));
    this.showToast(this.i18n.t('toast.removedItem', {name: act.title}), true);
  }

  reorderItineraryActivities(
    tripId: string,
    sourceDayId: string,
    targetDayId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    this.mutateTrip(tripId, t => {
      const itinerary = t.itinerary;
      if (!itinerary) return t;

      const sourceDay = itinerary.find(d => d.id === sourceDayId);
      const targetDay = itinerary.find(d => d.id === targetDayId);
      if (!sourceDay || !targetDay) return t;
      if (previousIndex < 0 || previousIndex >= sourceDay.activities.length) {
        return t;
      }

      if (sourceDayId === targetDayId) {
        if (
          currentIndex < 0 ||
          currentIndex >= sourceDay.activities.length ||
          previousIndex === currentIndex
        ) {
          return t;
        }
        const activities = [...sourceDay.activities];
        reorderArray(activities, previousIndex, currentIndex);
        return {
          ...t,
          itinerary: itinerary.map(d =>
            d.id === sourceDayId ? {...d, activities} : d,
          ),
        };
      }

      const sourceActivities = [...sourceDay.activities];
      const [moved] = sourceActivities.splice(previousIndex, 1);
      if (!moved) return t;

      const targetActivities = [...targetDay.activities];
      const safeTargetIndex = Math.max(
        0,
        Math.min(currentIndex, targetActivities.length),
      );
      targetActivities.splice(safeTargetIndex, 0, moved);

      return {
        ...t,
        itinerary: itinerary.map(d => {
          if (d.id === sourceDayId) return {...d, activities: sourceActivities};
          if (d.id === targetDayId) return {...d, activities: targetActivities};
          return d;
        }),
      };
    });
  }

  shiftTripScheduleDates(tripId: string, deltaDays: number): number {
    const safeDelta = Math.trunc(deltaDays);
    if (!Number.isFinite(safeDelta) || safeDelta === 0) return 0;

    const trip = this.getTrip(tripId);
    if (!trip) return 0;

    const itineraryCount = trip.itinerary?.length ?? 0;
    const datedStopsCount = trip.locations.filter(
      loc => Boolean(loc.arrivalDate) || Boolean(loc.departureDate),
    ).length;
    const totalShifted = itineraryCount + datedStopsCount;
    if (totalShifted === 0) return 0;

    const deltaLabel = this.i18n.formatDayDelta(safeDelta);
    this.pushUndoSnapshot(
      this.i18n.t('toast.shiftedSchedule', {delta: deltaLabel}),
    );

    this.mutateTrip(tripId, t => ({
      ...t,
      itinerary: (t.itinerary ?? [])
        .map(day => ({
          ...day,
          date: shiftDateString(day.date, safeDelta) ?? day.date,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      locations: normalizeLocations(
        t.locations.map(loc => ({
          ...loc,
          arrivalDate: shiftDateString(loc.arrivalDate, safeDelta),
          departureDate: shiftDateString(loc.departureDate, safeDelta),
        })),
      ),
    }));

    this.showToast(
      this.i18n.t('toast.shiftedSchedule', {delta: deltaLabel}),
      true,
    );
    return totalShifted;
  }

  updateTripWithScheduleShift(updatedTrip: Trip, deltaDays: number): number {
    const safeDelta = Math.trunc(deltaDays);
    const existing = this.getTrip(updatedTrip.id);
    if (!existing) return 0;

    const itineraryCount = updatedTrip.itinerary?.length ?? 0;
    const datedStopsCount = updatedTrip.locations.filter(
      loc => Boolean(loc.arrivalDate) || Boolean(loc.departureDate),
    ).length;
    const totalShifted = itineraryCount + datedStopsCount;

    if (!Number.isFinite(safeDelta) || safeDelta === 0 || totalShifted === 0) {
      this.updateTrip(updatedTrip);
      return 0;
    }

    const deltaLabel = this.i18n.formatDayDelta(safeDelta);
    // Snapshot BEFORE updating startDate/endDate so Undo reverts the entire edit atomically
    this.pushUndoSnapshot(
      this.i18n.t('toast.shiftedSchedule', {delta: deltaLabel}),
    );

    const normalized: Trip = {
      ...updatedTrip,
      name: updatedTrip.name.trim(),
      description: updatedTrip.description.trim(),
      updatedAt: new Date().toISOString(),
      itinerary: (updatedTrip.itinerary ?? [])
        .map(day => ({
          ...day,
          date: shiftDateString(day.date, safeDelta) ?? day.date,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      locations: normalizeLocations(
        updatedTrip.locations.map(loc => ({
          ...loc,
          arrivalDate: shiftDateString(loc.arrivalDate, safeDelta),
          departureDate: shiftDateString(loc.departureDate, safeDelta),
        })),
      ),
    };

    this.tripsSignal.update(trips =>
      trips.map(t => (t.id === normalized.id ? normalized : t)),
    );
    this.storage.scheduleTripSave(normalized);
    this.showToast(
      this.i18n.t('toast.shiftedSchedule', {delta: deltaLabel}),
      true,
    );
    return totalShifted;
  }

  // --- Packing List ---
  addPackingItem(tripId: string, item: Omit<PackingItem, 'id'>): void {
    const trimmedName = item.name.trim();
    if (!trimmedName) return;

    this.mutateTrip(tripId, t => {
      const newItem: PackingItem = {
        ...item,
        name: trimmedName,
        category: item.category.trim() || 'Other',
        id: generateId(),
      };
      return {...t, packingList: [...(t.packingList ?? []), newItem]};
    });
  }

  addPackingItemsBulk(
    tripId: string,
    items: {name: string; category: string}[],
  ): number {
    const trip = this.getTrip(tripId);
    if (!trip) return 0;

    const existingNames = new Set(
      (trip.packingList ?? []).map(item => item.name.trim().toLowerCase()),
    );
    const toAdd: PackingItem[] = [];
    for (const raw of items) {
      const trimmedName = raw.name.trim();
      const key = trimmedName.toLowerCase();
      if (!trimmedName || existingNames.has(key)) continue;
      existingNames.add(key);
      toAdd.push({
        id: generateId(),
        name: trimmedName,
        category: raw.category.trim() || 'Other',
        packed: false,
      });
    }

    if (toAdd.length === 0) return 0;
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: [...(t.packingList ?? []), ...toAdd],
    }));
    return toAdd.length;
  }

  updatePackingItem(
    tripId: string,
    itemId: string,
    patch: Partial<Pick<PackingItem, 'name' | 'category' | 'packed'>>,
  ): void {
    this.mutateTrip(tripId, t => {
      if (!t.packingList) return t;
      return {
        ...t,
        packingList: t.packingList.map(item => {
          if (item.id !== itemId) return item;
          const nextName =
            patch.name !== undefined ? patch.name.trim() : item.name;
          if (!nextName) return item;
          return {
            ...item,
            name: nextName,
            category:
              patch.category !== undefined
                ? patch.category.trim() || 'Other'
                : item.category,
            packed: patch.packed !== undefined ? patch.packed : item.packed,
          };
        }),
      };
    });
  }

  togglePackingItem(tripId: string, itemId: string): void {
    this.mutateTrip(tripId, t => {
      if (!t.packingList) return t;
      return {
        ...t,
        packingList: t.packingList.map(item =>
          item.id === itemId ? {...item, packed: !item.packed} : item,
        ),
      };
    });
  }

  resetPackingList(tripId: string): void {
    this.mutateTrip(tripId, t => {
      if (!t.packingList?.length) return t;
      return {
        ...t,
        packingList: t.packingList.map(item => ({...item, packed: false})),
      };
    });
    this.showToast(this.i18n.t('toast.uncheckedPacking'));
  }

  clearPackedItems(tripId: string): void {
    const trip = this.getTrip(tripId);
    const packedCount =
      trip?.packingList?.filter(item => item.packed).length ?? 0;
    if (!trip || packedCount === 0) return;

    this.pushUndoSnapshot(
      this.i18n.t('toast.packedCountLabel', {count: packedCount}),
    );
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: (t.packingList ?? []).filter(item => !item.packed),
    }));
    this.showToast(
      this.i18n.t('toast.clearedPacked', {
        count: packedCount,
        unit:
          packedCount === 1
            ? this.i18n.t('toast.itemUnitOne')
            : this.i18n.t('toast.itemUnitMany'),
      }),
      true,
    );
  }

  removePackingItem(tripId: string, itemId: string): void {
    const trip = this.getTrip(tripId);
    const item = trip?.packingList?.find(i => i.id === itemId);
    if (!trip || !item) return;

    this.pushUndoSnapshot(`"${item.name}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: (t.packingList ?? []).filter(i => i.id !== itemId),
    }));
    this.showToast(this.i18n.t('toast.removedItem', {name: item.name}), true);
  }

  // --- Budget ---
  updateTripBudgetTotal(tripId: string, total: number): void {
    this.updateTripBudgetSettings(tripId, {total});
  }

  updateTripBudgetSettings(
    tripId: string,
    patch: {total?: number; currency?: string; travelers?: number},
  ): void {
    this.mutateTrip(tripId, t => {
      const currentBudget = t.budget ?? {
        total: 0,
        expenses: [],
        currency: DEFAULT_CURRENCY,
        travelers: 1,
      };
      const nextTotal =
        patch.total !== undefined
          ? Number.isFinite(Number(patch.total))
            ? Math.max(0, Number(patch.total))
            : 0
          : currentBudget.total;
      const rawCurrency = patch.currency?.trim().toUpperCase();
      const nextCurrency =
        rawCurrency && /^[A-Z]{3}$/.test(rawCurrency)
          ? rawCurrency
          : currentBudget.currency || DEFAULT_CURRENCY;
      const nextTravelers =
        patch.travelers !== undefined &&
        Number.isFinite(Number(patch.travelers))
          ? Math.min(99, Math.max(1, Math.trunc(Number(patch.travelers))))
          : Math.min(99, Math.max(1, Math.trunc(currentBudget.travelers ?? 1)));

      const nextExpenses =
        patch.currency !== undefined && nextCurrency !== currentBudget.currency
          ? currentBudget.expenses.map(exp => {
              const expCurr = exp.currency?.trim().toUpperCase();
              if (expCurr === nextCurrency) {
                return {...exp, currency: undefined, exchangeRate: undefined};
              }
              return exp;
            })
          : currentBudget.expenses;

      return {
        ...t,
        budget: {
          total: nextTotal,
          currency: nextCurrency,
          travelers: nextTravelers,
          expenses: nextExpenses,
        },
      };
    });
  }

  addTripExpense(tripId: string, expense: Omit<Expense, 'id'>): void {
    const amount = Number(expense.amount);
    const trimmedDesc = expense.description.trim();
    if (!Number.isFinite(amount) || amount <= 0 || !trimmedDesc) return;

    this.mutateTrip(tripId, t => {
      const budget = t.budget ?? {
        total: 0,
        expenses: [],
        currency: DEFAULT_CURRENCY,
        travelers: 1,
      };
      const homeCurrency = budget.currency || DEFAULT_CURRENCY;
      const rawCurrency = expense.currency?.trim().toUpperCase();
      const isForeign =
        Boolean(rawCurrency) &&
        /^[A-Z]{3}$/.test(rawCurrency!) &&
        rawCurrency !== homeCurrency;
      const rate =
        isForeign &&
        expense.exchangeRate !== undefined &&
        Number.isFinite(Number(expense.exchangeRate)) &&
        Number(expense.exchangeRate) > 0
          ? Number(expense.exchangeRate)
          : undefined;

      const newExpense: Expense = {
        id: generateId(),
        amount,
        category: expense.category,
        description: trimmedDesc,
        date: expense.date,
        currency: isForeign ? rawCurrency : undefined,
        exchangeRate: isForeign ? rate : undefined,
      };
      return {
        ...t,
        budget: {...budget, expenses: [...budget.expenses, newExpense]},
      };
    });
  }

  updateTripExpense(
    tripId: string,
    expenseId: string,
    patch: Partial<Omit<Expense, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => {
      if (!t.budget) return t;
      const homeCurrency = t.budget.currency || DEFAULT_CURRENCY;
      return {
        ...t,
        budget: {
          ...t.budget,
          expenses: t.budget.expenses.map(exp => {
            if (exp.id !== expenseId) return exp;
            const nextAmount =
              patch.amount !== undefined ? Number(patch.amount) : exp.amount;
            const nextDesc =
              patch.description !== undefined
                ? patch.description.trim()
                : exp.description;
            if (!Number.isFinite(nextAmount) || nextAmount <= 0 || !nextDesc) {
              return exp;
            }

            const rawCurrency =
              patch.currency !== undefined
                ? patch.currency.trim().toUpperCase()
                : exp.currency?.trim().toUpperCase();
            const isForeign =
              Boolean(rawCurrency) &&
              /^[A-Z]{3}$/.test(rawCurrency!) &&
              rawCurrency !== homeCurrency;

            const candidateRate =
              patch.exchangeRate !== undefined
                ? Number(patch.exchangeRate)
                : exp.exchangeRate;
            const nextRate =
              isForeign &&
              candidateRate !== undefined &&
              Number.isFinite(candidateRate) &&
              candidateRate > 0
                ? candidateRate
                : undefined;

            return {
              ...exp,
              amount: nextAmount,
              description: nextDesc,
              category: patch.category ?? exp.category,
              date: patch.date ?? exp.date,
              currency: isForeign ? rawCurrency : undefined,
              exchangeRate: isForeign ? nextRate : undefined,
            };
          }),
        },
      };
    });
  }

  removeTripExpense(tripId: string, expenseId: string): void {
    const trip = this.getTrip(tripId);
    const expense = trip?.budget?.expenses.find(e => e.id === expenseId);
    if (!trip || !expense) return;

    this.pushUndoSnapshot(`"${expense.description}"`);
    this.mutateTrip(tripId, t => {
      if (!t.budget) return t;
      return {
        ...t,
        budget: {
          ...t.budget,
          expenses: t.budget.expenses.filter(e => e.id !== expenseId),
        },
      };
    });
    this.showToast(
      this.i18n.t('toast.removedExpense', {name: expense.description}),
      true,
    );
  }

  // --- Documents ---
  addTripDocument(tripId: string, doc: Omit<TripDocument, 'id'>): void {
    const trimmedTitle = doc.title.trim();
    if (!trimmedTitle) return;

    this.mutateTrip(tripId, t => {
      const hasMedia = Boolean(doc.mediaId?.trim());
      const newDoc: TripDocument = {
        ...doc,
        title: trimmedTitle,
        referenceNumber: doc.referenceNumber?.trim() || undefined,
        url: doc.url?.trim() || undefined,
        notes: doc.notes?.trim() || undefined,
        mediaId: hasMedia ? doc.mediaId!.trim() : undefined,
        fileName: hasMedia ? doc.fileName?.trim() || undefined : undefined,
        mimeType: hasMedia ? doc.mimeType?.trim() || undefined : undefined,
        sizeBytes:
          hasMedia &&
          typeof doc.sizeBytes === 'number' &&
          Number.isFinite(doc.sizeBytes) &&
          doc.sizeBytes > 0
            ? doc.sizeBytes
            : undefined,
        id: generateId(),
      };
      return {...t, documents: [...(t.documents ?? []), newDoc]};
    });
  }

  updateTripDocument(
    tripId: string,
    docId: string,
    patch: Partial<Omit<TripDocument, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => {
      if (!t.documents) return t;
      return {
        ...t,
        documents: t.documents.map(doc => {
          if (doc.id !== docId) return doc;
          const nextTitle =
            patch.title !== undefined ? patch.title.trim() : doc.title;
          if (!nextTitle) return doc;

          const updateMedia = 'mediaId' in patch;
          const nextMediaId = updateMedia
            ? patch.mediaId?.trim() || undefined
            : doc.mediaId;
          const hasMedia = Boolean(nextMediaId);

          return {
            ...doc,
            title: nextTitle,
            type: patch.type ?? doc.type,
            referenceNumber:
              patch.referenceNumber !== undefined
                ? patch.referenceNumber.trim() || undefined
                : doc.referenceNumber,
            url:
              patch.url !== undefined
                ? patch.url.trim() || undefined
                : doc.url,
            notes:
              patch.notes !== undefined
                ? patch.notes.trim() || undefined
                : doc.notes,
            mediaId: nextMediaId,
            fileName: updateMedia
              ? hasMedia
                ? patch.fileName?.trim() || undefined
                : undefined
              : doc.fileName,
            mimeType: updateMedia
              ? hasMedia
                ? patch.mimeType?.trim() || undefined
                : undefined
              : doc.mimeType,
            sizeBytes: updateMedia
              ? hasMedia &&
                typeof patch.sizeBytes === 'number' &&
                Number.isFinite(patch.sizeBytes) &&
                patch.sizeBytes > 0
                ? patch.sizeBytes
                : undefined
              : doc.sizeBytes,
          };
        }),
      };
    });
  }

  removeTripDocument(tripId: string, docId: string): void {
    const trip = this.getTrip(tripId);
    const doc = trip?.documents?.find(d => d.id === docId);
    if (!trip || !doc) return;

    this.pushUndoSnapshot(`"${doc.title}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      documents: (t.documents ?? []).filter(d => d.id !== docId),
    }));
    this.showToast(this.i18n.t('toast.removedDoc', {name: doc.title}), true);
  }

  // --- Photos ---
  addTripPhoto(
    tripId: string,
    photo: Omit<TripPhoto, 'id'>,
  ): TripPhoto | undefined {
    const url = photo.url?.trim() || undefined;
    const mediaId = photo.mediaId?.trim() || undefined;
    if (!url && !mediaId) return undefined;

    const newPhoto: TripPhoto = {
      id: generateId(),
      url,
      mediaId,
      mimeType: mediaId ? photo.mimeType?.trim() || undefined : undefined,
      sizeBytes:
        mediaId &&
        typeof photo.sizeBytes === 'number' &&
        Number.isFinite(photo.sizeBytes) &&
        photo.sizeBytes > 0
          ? photo.sizeBytes
          : undefined,
      caption: photo.caption?.trim() || undefined,
    };

    let added = false;
    this.mutateTrip(tripId, t => {
      added = true;
      return {...t, photos: [...t.photos, newPhoto]};
    });
    return added ? newPhoto : undefined;
  }

  updateTripPhoto(
    tripId: string,
    photoId: string,
    patch: Partial<Omit<TripPhoto, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => ({
      ...t,
      photos: t.photos.map(photo => {
        if (photo.id !== photoId) return photo;
        const nextUrl =
          'url' in patch ? patch.url?.trim() || undefined : photo.url;
        const nextMediaId =
          'mediaId' in patch
            ? patch.mediaId?.trim() || undefined
            : photo.mediaId;
        if (!nextUrl && !nextMediaId) return photo;
        const hasMedia = Boolean(nextMediaId);
        return {
          ...photo,
          url: nextUrl,
          mediaId: nextMediaId,
          mimeType:
            'mediaId' in patch
              ? hasMedia
                ? patch.mimeType?.trim() || undefined
                : undefined
              : photo.mimeType,
          sizeBytes:
            'mediaId' in patch
              ? hasMedia &&
                typeof patch.sizeBytes === 'number' &&
                Number.isFinite(patch.sizeBytes) &&
                patch.sizeBytes > 0
                ? patch.sizeBytes
                : undefined
              : photo.sizeBytes,
          caption:
            'caption' in patch
              ? patch.caption?.trim() || undefined
              : photo.caption,
        };
      }),
    }));
  }

  removeTripPhoto(tripId: string, photoId: string): void {
    const trip = this.getTrip(tripId);
    const photo = trip?.photos.find(p => p.id === photoId);
    if (!trip || !photo) return;

    this.pushUndoSnapshot(
      photo.caption ? `"${photo.caption}"` : this.i18n.t('details.tripPhotoAlt'),
    );
    this.mutateTrip(tripId, t => ({
      ...t,
      photos: t.photos.filter(p => p.id !== photoId),
    }));
    this.showToast(this.i18n.t('toast.removedPhoto'), true);
  }

  collectReferencedMediaIds(): Set<string> {
    const ids = new Set<string>();
    const collectFromTrips = (trips: Trip[]) => {
      for (const trip of trips) {
        for (const photo of trip.photos) {
          if (photo.mediaId) ids.add(photo.mediaId);
        }
        for (const doc of trip.documents ?? []) {
          if (doc.mediaId) ids.add(doc.mediaId);
        }
      }
    };
    collectFromTrips(this.tripsSignal());
    for (const snapshot of this.undoStack) {
      collectFromTrips(snapshot.trips);
    }
    return ids;
  }

  pruneUnusedMedia(): Promise<number> {
    return this.mediaStorage.pruneOrphans(this.collectReferencedMediaIds());
  }

  // --- Bucket Lists ---
  addBucketList(name: string, color: string): void {
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const newList: BucketList = {
      id: generateId(),
      name: trimmedName,
      color,
      items: [],
    };
    this.updateBucketLists(lists => [...lists, newList]);
  }

  updateBucketList(id: string, name: string, color: string): void {
    const trimmedName = name.trim();
    if (!trimmedName) return;

    this.updateBucketLists(lists =>
      lists.map(list =>
        list.id === id ? {...list, name: trimmedName, color} : list,
      ),
    );
  }

  deleteBucketList(id: string): void {
    const list = this.bucketLists().find(l => l.id === id);
    if (!list) return;

    this.pushUndoSnapshot(`"${list.name}"`);
    this.updateBucketLists(lists => lists.filter(l => l.id !== id));
    this.showToast(this.i18n.t('toast.deletedList', {name: list.name}), true);
  }

  addBucketListItem(
    listId: string,
    item: Omit<BucketListItem, 'id' | 'addedAt'>,
  ): void {
    const trimmedName = item.name.trim();
    if (!trimmedName) return;

    const newItem: BucketListItem = {
      ...item,
      name: trimmedName,
      notes: item.notes?.trim() || undefined,
      id: generateId(),
      addedAt: new Date(),
      visited: Boolean(item.visited),
    };
    this.updateBucketLists(lists =>
      lists.map(list =>
        list.id === listId ? {...list, items: [...list.items, newItem]} : list,
      ),
    );
  }

  updateBucketListItem(listId: string, updatedItem: BucketListItem): void {
    const trimmedName = updatedItem.name.trim();
    if (!trimmedName) return;

    this.updateBucketLists(lists =>
      lists.map(list => {
        if (list.id !== listId) return list;
        return {
          ...list,
          items: list.items.map(item =>
            item.id === updatedItem.id
              ? {
                  ...updatedItem,
                  name: trimmedName,
                  notes: updatedItem.notes?.trim() || undefined,
                }
              : item,
          ),
        };
      }),
    );
  }

  removeBucketListItem(listId: string, itemId: string): void {
    const list = this.bucketLists().find(l => l.id === listId);
    const item = list?.items.find(i => i.id === itemId);
    if (!list || !item) return;

    this.pushUndoSnapshot(`"${item.name}"`);
    this.updateBucketLists(lists =>
      lists.map(l =>
        l.id === listId
          ? {...l, items: l.items.filter(i => i.id !== itemId)}
          : l,
      ),
    );
    this.showToast(this.i18n.t('toast.removedItem', {name: item.name}), true);
  }

  reorderBucketList(
    listId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    this.updateBucketLists(lists =>
      lists.map(list => {
        if (list.id !== listId) return list;
        const newItems = [...list.items];
        if (
          previousIndex < 0 ||
          currentIndex < 0 ||
          previousIndex >= newItems.length ||
          currentIndex >= newItems.length
        ) {
          return list;
        }
        reorderArray(newItems, previousIndex, currentIndex);
        return {...list, items: newItems};
      }),
    );
  }

  promoteBucketItemToTrip(
    listId: string,
    itemId: string,
    targetTripId?: string,
  ): Trip | undefined {
    const list = this.bucketLists().find(l => l.id === listId);
    const item = list?.items.find(i => i.id === itemId);
    if (!list || !item) return undefined;

    if (targetTripId) {
      const target = this.getTrip(targetTripId);
      if (!target) return undefined;
      this.addLocation(targetTripId, {
        name: item.name,
        lat: item.lat,
        lng: item.lng,
        order: target.locations.length,
      });
      this.showToast(
        this.i18n.t('toast.addedToTrip', {
          item: item.name,
          trip: target.name,
        }),
      );
      return this.getTrip(targetTripId);
    }

    const tripName = item.name.split(',')[0].trim() || item.name;
    const created = this.addTrip({
      name: tripName,
      description: this.i18n.t('trip.plannedFromList', {listName: list.name}),
      status: 'planned',
      color: list.color || '#d95d39',
      locations: [
        {
          id: generateId(),
          name: item.name,
          lat: item.lat,
          lng: item.lng,
          order: 0,
        },
      ],
      notes: item.notes ?? '',
      links: [],
      photos: [],
    });
    this.showToast(this.i18n.t('toast.createdTrip', {name: created.name}));
    return created;
  }

  // --- Data Portability ---
  exportData(): string {
    this.storage.flush();
    return JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        trips: this.tripsSignal(),
        bucketLists: this.bucketListsSignal(),
      },
      null,
      2,
    );
  }

  importData(
    rawJson: string,
    mode: 'replace' | 'merge' = 'replace',
  ): ImportResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return {ok: false, error: this.i18n.t('import.invalidJson')};
    }

    if (!isRecord(parsed)) {
      return {ok: false, error: this.i18n.t('import.mustBeObject')};
    }

    if (
      !Array.isArray(parsed['trips']) ||
      !Array.isArray(parsed['bucketLists'])
    ) {
      return {
        ok: false,
        error: this.i18n.t('import.missingArrays'),
      };
    }

    const incomingTrips = parsed['trips']
      .map(reviveTrip)
      .filter((t): t is Trip => t !== null);
    const incomingBuckets = parsed['bucketLists']
      .map(reviveBucketList)
      .filter((b): b is BucketList => b !== null);

    if (parsed['trips'].length > 0 && incomingTrips.length === 0) {
      return {ok: false, error: this.i18n.t('import.noValidTrips')};
    }

    if (mode === 'merge') {
      const tripMap = new Map(this.tripsSignal().map(t => [t.id, t]));
      for (const trip of incomingTrips) {
        tripMap.set(trip.id, trip);
      }
      const nextTrips = [...tripMap.values()];

      const bucketMap = new Map(this.bucketListsSignal().map(b => [b.id, b]));
      for (const bucket of incomingBuckets) {
        bucketMap.set(bucket.id, bucket);
      }
      const nextBuckets = [...bucketMap.values()];

      this.tripsSignal.set(nextTrips);
      this.bucketListsSignal.set(nextBuckets);
      this.storage.scheduleFullSync(nextTrips, nextBuckets);
    } else {
      this.undoStack = [];
      this.tripsSignal.set(incomingTrips);
      this.bucketListsSignal.set(incomingBuckets);
      this.storage.scheduleFullSync(incomingTrips, incomingBuckets);
      void this.pruneUnusedMedia();
    }

    return {
      ok: true,
      tripsCount: incomingTrips.length,
      bucketListsCount: incomingBuckets.length,
    };
  }

  resetDemoData(): void {
    const activeLocale = this.i18n.locale();
    const defaultTrips = createDefaultTrips(activeLocale);
    const defaultBuckets = createDefaultBucketLists(activeLocale);
    this.undoStack = [];
    this.tripsSignal.set(defaultTrips);
    this.bucketListsSignal.set(defaultBuckets);
    this.storage.scheduleFullSync(defaultTrips, defaultBuckets);
    void this.pruneUnusedMedia();
    this.showToast(this.i18n.t('toast.demoRestored'));
  }

  private mutateTrip(tripId: string, updater: (trip: Trip) => Trip): void {
    let savedTrip: Trip | null = null;
    this.tripsSignal.update(trips =>
      trips.map(t => {
        if (t.id !== tripId) return t;
        const next = updater(t);
        if (next === t) return t;
        savedTrip = {...next, updatedAt: new Date().toISOString()};
        return savedTrip;
      }),
    );
    if (savedTrip) {
      this.storage.scheduleTripSave(savedTrip);
    }
  }

  private updateBucketLists(
    updater: (lists: BucketList[]) => BucketList[],
  ): void {
    const next = updater(this.bucketListsSignal());
    this.bucketListsSignal.set(next);
    this.storage.scheduleBucketListsSave(next);
  }

  private pushUndoSnapshot(label: string): void {
    const snapshot: UndoSnapshot = {
      label,
      trips: this.tripsSignal().map(t => ({...t})),
      bucketLists: this.bucketListsSignal().map(l => ({
        ...l,
        items: [...l.items],
      })),
    };
    this.undoStack.push(snapshot);
    if (this.undoStack.length > MAX_UNDO_SNAPSHOTS) {
      this.undoStack.shift();
      void this.pruneUnusedMedia();
    }
  }
}
