import {
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  ActivityCategory,
  ActivityContainer,
  BucketList,
  BucketListItem,
  DEFAULT_CURRENCY,
  Expense,
  GeoPoint,
  ItineraryActivity,
  PackingItem,
  RouteLeg,
  StopDay,
  TransportMode,
  Trip,
  TripDocument,
  TripLink,
  TripPhoto,
  TripSortOption,
  TripStop,
} from '../models/trip.model';
import {
  extractTrailingCountrySegment,
  resolveCountryIsoCode,
} from '../utils/country.utils';
import {formatLocalDate} from '../utils/date.utils';
import {
  createDefaultBucketLists,
  createDefaultTrips,
} from '../utils/default-data.utils';
import {sanitizeHttpUrl} from '../utils/sanitize.utils';
import {
  areValidCoords,
  clampTravelers,
  cloneTripAsCopy,
  collectReferencedMediaIdsFromTrips,
  normalizeTripBudget,
} from '../utils/trip-domain.utils';
import {
  VALID_ACTIVITY_CATEGORIES,
  VALID_BUCKET_PRIORITIES,
  compareActivitiesByTime,
  generateId,
  parseTripImportPayload,
  pruneDanglingBucketTripLinks,
  reorderArray,
  reviveDurationMinutes,
  reviveGeoPoint,
  reviveVisitedAt,
} from '../utils/trip-reviver.utils';
import {
  deriveTripSchedule,
  parseTimeToMinutes,
} from '../utils/trip-schedule.utils';
import {TripStorageService} from './trip-storage.service';
import {I18nService} from './i18n.service';
import {MediaStorageService} from './media-storage.service';
import {ToastMessage, ToastService} from './toast.service';

export type {ToastMessage};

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

export type NewTripInput = Omit<
  Trip,
  'id' | 'packingList' | 'budget' | 'documents'
> &
  Partial<Pick<Trip, 'packingList' | 'budget' | 'documents'>>;

const MAX_UNDO_SNAPSHOTS = 10;
const MAX_STOP_DAYS = 31;
const DEFAULT_INITIAL_DAYS = 2;

function createBlankDays(count: number): StopDay[] {
  const safeCount = Math.min(MAX_STOP_DAYS, Math.max(0, Math.trunc(count)));
  return Array.from({length: safeCount}, () => ({
    id: generateId(),
    activities: [],
  }));
}

function insertActivityByTime(
  activities: readonly ItineraryActivity[],
  item: ItineraryActivity,
): ItineraryActivity[] {
  const next = [...activities];
  const itemMins = parseTimeToMinutes(item.time);
  if (itemMins === null) {
    next.push(item);
    return next;
  }
  const insertAt = next.findIndex(existing => {
    const existingMins = parseTimeToMinutes(existing.time);
    return existingMins !== null && existingMins > itemMins;
  });
  if (insertAt === -1) {
    next.push(item);
  } else {
    next.splice(insertAt, 0, item);
  }
  return next;
}

function isSameContainer(
  a: ActivityContainer,
  b: ActivityContainer,
): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'day'
    ? a.dayId === (b as {kind: 'day'; dayId: string}).dayId
    : a.stopId === (b as {kind: 'ideas'; stopId: string}).stopId;
}

function readContainerActivities(
  trip: Trip,
  container: ActivityContainer,
): ItineraryActivity[] | null {
  if (container.kind === 'ideas') {
    const stop = trip.stops.find(s => s.id === container.stopId);
    return stop ? stop.ideas : null;
  }
  for (const stop of trip.stops) {
    const day = stop.days.find(d => d.id === container.dayId);
    if (day) return day.activities;
  }
  const unassigned = trip.unassignedDays?.find(d => d.id === container.dayId);
  return unassigned ? unassigned.activities : null;
}

function writeContainerActivities(
  trip: Trip,
  container: ActivityContainer,
  activities: ItineraryActivity[],
): Trip {
  if (container.kind === 'ideas') {
    return {
      ...trip,
      stops: trip.stops.map(stop =>
        stop.id === container.stopId ? {...stop, ideas: activities} : stop,
      ),
    };
  }
  let updatedInStops = false;
  const nextStops = trip.stops.map(stop => {
    if (!stop.days.some(d => d.id === container.dayId)) return stop;
    updatedInStops = true;
    return {
      ...stop,
      days: stop.days.map(day =>
        day.id === container.dayId ? {...day, activities} : day,
      ),
    };
  });
  if (updatedInStops) {
    return {...trip, stops: nextStops};
  }
  if (trip.unassignedDays?.some(d => d.id === container.dayId)) {
    return {
      ...trip,
      unassignedDays: trip.unassignedDays.map(day =>
        day.id === container.dayId ? {...day, activities} : day,
      ),
    };
  }
  return trip;
}

function hasAnyLegField(leg: Omit<RouteLeg, 'id' | 'fromStopId' | 'toStopId'>): boolean {
  return Boolean(
    leg.mode ||
      leg.departureTime ||
      leg.durationMinutes !== undefined ||
      leg.carrier ||
      leg.notes ||
      leg.documentId ||
      leg.expenseId,
  );
}

function clearActivityRef(
  activities: ItineraryActivity[],
  field: 'documentId' | 'expenseId',
  targetId: string,
): ItineraryActivity[] {
  return activities.map(act =>
    act[field] === targetId ? {...act, [field]: undefined} : act,
  );
}

function clearTripRef(
  trip: Trip,
  field: 'documentId' | 'expenseId',
  targetId: string,
): Trip {
  return {
    ...trip,
    legs: trip.legs.map(leg =>
      leg[field] === targetId ? {...leg, [field]: undefined} : leg,
    ),
    stops: trip.stops.map(stop => ({
      ...stop,
      days: stop.days.map(day => ({
        ...day,
        activities: clearActivityRef(day.activities, field, targetId),
      })),
      ideas: clearActivityRef(stop.ideas, field, targetId),
    })),
    unassignedDays: trip.unassignedDays?.map(day => ({
      ...day,
      activities: clearActivityRef(day.activities, field, targetId),
    })),
  };
}

@Injectable({
  providedIn: 'root',
})
export class TripService {
  private readonly storage = inject(TripStorageService);
  private readonly i18n = inject(I18nService);
  private readonly mediaStorage = inject(MediaStorageService);
  private readonly toastService = inject(ToastService);

  private readonly initialData = this.storage.loadInitialData();
  private readonly tripsSignal = signal<Trip[]>(this.initialData.trips);
  private readonly bucketListsSignal = signal<BucketList[]>(
    this.initialData.bucketLists,
  );

  private undoStack: UndoSnapshot[] = [];

  readonly toast = this.toastService.toast;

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
      for (const stop of trip.stops) {
        const code = resolveCountryIsoCode(stop);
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
      for (const stop of trip.stops) {
        const code = resolveCountryIsoCode(stop);
        if (code && !visited.has(code)) {
          codes.add(code);
        }
      }
    }
    return [...codes];
  });

  readonly wishlistCountryCodes = computed<string[]>(() => {
    const excluded = new Set([
      ...this.visitedCountryCodes(),
      ...this.plannedCountryCodes(),
    ]);
    const codes = new Set<string>();
    for (const list of this.bucketLists()) {
      for (const item of list.items) {
        if (item.visited) continue;
        const code = resolveCountryIsoCode(item);
        if (code && !excluded.has(code)) {
          codes.add(code);
        }
      }
    }
    return [...codes];
  });

  readonly totalCountriesVisited = computed(() => {
    const countries = new Set<string>();
    for (const trip of this.pastTrips()) {
      for (const stop of trip.stops) {
        const isoCode = resolveCountryIsoCode(stop);
        if (isoCode) {
          countries.add(isoCode);
          continue;
        }
        const trailing = extractTrailingCountrySegment(stop.name);
        if (trailing) {
          countries.add(trailing.toLowerCase());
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

  flushStorage(): void {
    this.storage.flush();
  }

  getTrip(id: string): Trip | undefined {
    return this.trips().find(t => t.id === id);
  }

  // --- Toast & Undo ---
  showToast(message: string, canUndo = false): void {
    this.toastService.show(message, canUndo);
  }

  dismissToast(): void {
    this.toastService.dismiss();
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
  addTrip(trip: NewTripInput): Trip {
    const now = new Date().toISOString();
    const stops = trip.stops ?? [];
    const newTrip: Trip = {
      ...trip,
      id: generateId(),
      name: trip.name.trim(),
      description: trip.description.trim(),
      createdAt: trip.createdAt ?? now,
      updatedAt: now,
      stops,
      legs: trip.legs ?? [],
      unassignedDays:
        stops.length === 0 && trip.unassignedDays?.length
          ? trip.unassignedDays
          : undefined,
      packingList: trip.packingList ?? [],
      budget: normalizeTripBudget(trip.budget),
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
      unassignedDays:
        updatedTrip.stops.length === 0 && updatedTrip.unassignedDays?.length
          ? updatedTrip.unassignedDays
          : undefined,
      packingList: updatedTrip.packingList ?? [],
      budget: normalizeTripBudget(updatedTrip.budget),
      documents: updatedTrip.documents ?? [],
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
    const hasLinkedItems = this.bucketListsSignal().some(list =>
      list.items.some(item => item.linkedTripId === id),
    );
    if (hasLinkedItems) {
      this.updateBucketLists(lists =>
        lists.map(list =>
          list.items.some(item => item.linkedTripId === id)
            ? {
                ...list,
                items: list.items.map(item =>
                  item.linkedTripId === id
                    ? {...item, linkedTripId: undefined}
                    : item,
                ),
              }
            : list,
        ),
      );
    }
    this.showToast(this.i18n.t('toast.deletedTrip', {name: target.name}), true);
  }

  duplicateTrip(id: string): Trip | undefined {
    const source = this.getTrip(id);
    if (!source) return undefined;

    const copy = cloneTripAsCopy(
      source,
      this.i18n.t('trip.copySuffix'),
      new Date().toISOString(),
    );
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

  // --- Stops (v3) ---
  addStop(
    tripId: string,
    stop: {
      name: string;
      lat: number;
      lng: number;
      countryCode?: string;
      countryName?: string;
      stay?: GeoPoint;
    },
    options?: {initialDays?: number; transportMode?: TransportMode},
  ): TripStop | undefined {
    const trimmedName = stop.name.trim();
    if (!trimmedName || !areValidCoords(stop.lat, stop.lng)) return undefined;

    let created: TripStop | undefined;
    this.mutateTrip(tripId, t => {
      const isFirstStop = t.stops.length === 0;
      const adoptUnassigned =
        isFirstStop && Boolean(t.unassignedDays && t.unassignedDays.length > 0);
      const days: StopDay[] = adoptUnassigned
        ? (t.unassignedDays ?? []).map(day => ({
            ...day,
            activities: [...day.activities],
          }))
        : createBlankDays(options?.initialDays ?? DEFAULT_INITIAL_DAYS);

      const newStop: TripStop = {
        id: generateId(),
        name: trimmedName,
        lat: stop.lat,
        lng: stop.lng,
        countryCode: stop.countryCode?.trim().toUpperCase() || undefined,
        countryName: stop.countryName?.trim() || undefined,
        stay: stop.stay ? reviveGeoPoint(stop.stay) : undefined,
        days,
        ideas: [],
      };
      created = newStop;

      let nextLegs = t.legs;
      if (!isFirstStop && options?.transportMode) {
        const prevLast = t.stops[t.stops.length - 1];
        nextLegs = [
          ...t.legs,
          {
            id: generateId(),
            fromStopId: prevLast.id,
            toStopId: newStop.id,
            mode: options.transportMode,
          },
        ];
      }

      return {
        ...t,
        stops: [...t.stops, newStop],
        legs: nextLegs,
        unassignedDays: adoptUnassigned ? undefined : t.unassignedDays,
      };
    });

    return created;
  }

  updateStop(
    tripId: string,
    stopId: string,
    patch: Partial<
      Pick<TripStop, 'name' | 'lat' | 'lng' | 'countryCode' | 'countryName' | 'stay'>
    >,
  ): void {
    this.mutateTrip(tripId, t => {
      if (!t.stops.some(s => s.id === stopId)) return t;
      return {
        ...t,
        stops: t.stops.map(stop => {
          if (stop.id !== stopId) return stop;
          const nextName =
            patch.name !== undefined ? patch.name.trim() : stop.name;
          if (!nextName) return stop;

          const candLat = patch.lat !== undefined ? patch.lat : stop.lat;
          const candLng = patch.lng !== undefined ? patch.lng : stop.lng;
          const coordsOk = areValidCoords(candLat, candLng);

          return {
            ...stop,
            name: nextName,
            lat: coordsOk ? candLat : stop.lat,
            lng: coordsOk ? candLng : stop.lng,
            countryCode:
              'countryCode' in patch
                ? patch.countryCode?.trim().toUpperCase() || undefined
                : stop.countryCode,
            countryName:
              'countryName' in patch
                ? patch.countryName?.trim() || undefined
                : stop.countryName,
            stay:
              'stay' in patch
                ? patch.stay
                  ? reviveGeoPoint(patch.stay)
                  : undefined
                : stop.stay,
          };
        }),
      };
    });
  }

  removeStop(tripId: string, stopId: string): void {
    const trip = this.getTrip(tripId);
    const stop = trip?.stops.find(s => s.id === stopId);
    if (!trip || !stop) return;

    this.pushUndoSnapshot(`"${stop.name}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      stops: t.stops.filter(s => s.id !== stopId),
      legs: t.legs.filter(
        leg => leg.fromStopId !== stopId && leg.toStopId !== stopId,
      ),
    }));
    this.showToast(this.i18n.t('toast.removedStop', {name: stop.name}), true);
  }

  reorderStops(
    tripId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    const trip = this.getTrip(tripId);
    if (!trip) return;
    if (
      previousIndex < 0 ||
      currentIndex < 0 ||
      previousIndex >= trip.stops.length ||
      currentIndex >= trip.stops.length ||
      previousIndex === currentIndex
    ) {
      return;
    }

    const movedStop = trip.stops[previousIndex];
    this.pushUndoSnapshot(`"${movedStop.name}"`);
    this.mutateTrip(tripId, t => {
      const nextStops = [...t.stops];
      reorderArray(nextStops, previousIndex, currentIndex);

      const adjacentPairs = new Set<string>();
      for (let i = 1; i < nextStops.length; i++) {
        adjacentPairs.add(`${nextStops[i - 1].id}->${nextStops[i].id}`);
      }
      const preservedLegs = t.legs.filter(leg =>
        adjacentPairs.has(`${leg.fromStopId}->${leg.toStopId}`),
      );

      return {
        ...t,
        stops: nextStops,
        legs: preservedLegs,
      };
    });
  }

  setStopDayCount(tripId: string, stopId: string, targetCount: number): void {
    if (!Number.isFinite(targetCount)) return;
    const clamped = Math.min(MAX_STOP_DAYS, Math.max(0, Math.trunc(targetCount)));
    const trip = this.getTrip(tripId);
    const stop = trip?.stops.find(s => s.id === stopId);
    if (!trip || !stop || clamped === stop.days.length) return;

    if (clamped > stop.days.length) {
      const extras = createBlankDays(clamped - stop.days.length);
      this.mutateTrip(tripId, t => ({
        ...t,
        stops: t.stops.map(s =>
          s.id === stopId ? {...s, days: [...s.days, ...extras]} : s,
        ),
      }));
      return;
    }

    const rescuedActivities = stop.days
      .slice(clamped)
      .flatMap(day => day.activities);
    this.pushUndoSnapshot(`"${stop.name}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      stops: t.stops.map(s =>
        s.id === stopId
          ? {
              ...s,
              days: s.days.slice(0, clamped),
              ideas:
                rescuedActivities.length > 0
                  ? [...s.ideas, ...rescuedActivities]
                  : s.ideas,
            }
          : s,
      ),
    }));
    if (rescuedActivities.length > 0) {
      this.showToast(
        this.i18n.t('ideas.movedToast', {count: rescuedActivities.length}),
        true,
      );
    }
  }

  addDayToStop(tripId: string, stopId: string): StopDay | undefined {
    let created: StopDay | undefined;
    this.mutateTrip(tripId, t => {
      if (!t.stops.some(s => s.id === stopId)) return t;
      const newDay: StopDay = {id: generateId(), activities: []};
      created = newDay;
      return {
        ...t,
        stops: t.stops.map(stop =>
          stop.id === stopId
            ? {...stop, days: [...stop.days, newDay]}
            : stop,
        ),
      };
    });
    return created;
  }

  addUnassignedDay(tripId: string): StopDay | undefined {
    let created: StopDay | undefined;
    this.mutateTrip(tripId, t => {
      if (t.stops.length > 0) return t;
      const newDay: StopDay = {id: generateId(), activities: []};
      created = newDay;
      return {
        ...t,
        unassignedDays: [...(t.unassignedDays ?? []), newDay],
      };
    });
    return created;
  }

  removeDay(tripId: string, dayId: string): void {
    const trip = this.getTrip(tripId);
    if (!trip) return;

    const schedule = deriveTripSchedule(trip);
    const derived = schedule.dayById.get(dayId);
    if (!derived) return;

    const label =
      derived.date ?? this.i18n.t('journey.dayNumber', {day: derived.dayNumber});
    const rescued = derived.day.activities;

    this.pushUndoSnapshot(this.i18n.t('toast.dayLabel', {date: label}));

    if (derived.stop) {
      const stopId = derived.stop.id;
      this.mutateTrip(tripId, t => ({
        ...t,
        stops: t.stops.map(stop =>
          stop.id === stopId
            ? {
                ...stop,
                days: stop.days.filter(d => d.id !== dayId),
                ideas: rescued.length > 0 ? [...stop.ideas, ...rescued] : stop.ideas,
              }
            : stop,
        ),
      }));
      if (rescued.length > 0) {
        this.showToast(
          this.i18n.t('toast.removedDayRescued', {count: rescued.length}),
          true,
        );
      } else {
        this.showToast(this.i18n.t('toast.removedDayNumber', {label}), true);
      }
      return;
    }

    this.mutateTrip(tripId, t => {
      const next = (t.unassignedDays ?? []).filter(d => d.id !== dayId);
      return {
        ...t,
        unassignedDays: next.length > 0 ? next : undefined,
      };
    });
    this.showToast(this.i18n.t('toast.removedDayNumber', {label}), true);
  }

  updateDayTitle(tripId: string, dayId: string, title: string): void {
    const nextTitle = title.trim() || undefined;
    this.mutateTrip(tripId, t => {
      let updatedInStops = false;
      const nextStops = t.stops.map(stop => {
        if (!stop.days.some(d => d.id === dayId)) return stop;
        updatedInStops = true;
        return {
          ...stop,
          days: stop.days.map(day =>
            day.id === dayId ? {...day, title: nextTitle} : day,
          ),
        };
      });
      if (updatedInStops) {
        return {...t, stops: nextStops};
      }
      if (t.unassignedDays?.some(d => d.id === dayId)) {
        return {
          ...t,
          unassignedDays: t.unassignedDays.map(day =>
            day.id === dayId ? {...day, title: nextTitle} : day,
          ),
        };
      }
      return t;
    });
  }

  // --- Route Legs (v3) ---
  upsertRouteLeg(
    tripId: string,
    fromStopId: string,
    toStopId: string,
    patch: Partial<Omit<RouteLeg, 'id' | 'fromStopId' | 'toStopId'>>,
  ): RouteLeg | undefined {
    if (fromStopId === toStopId) return undefined;

    let result: RouteLeg | undefined;
    this.mutateTrip(tripId, t => {
      const hasFrom = t.stops.some(s => s.id === fromStopId);
      const hasTo = t.stops.some(s => s.id === toStopId);
      if (!hasFrom || !hasTo) return t;

      const existing = t.legs.find(
        leg => leg.fromStopId === fromStopId && leg.toStopId === toStopId,
      );

      const mergedFields: Omit<RouteLeg, 'id' | 'fromStopId' | 'toStopId'> = {
        mode: 'mode' in patch ? patch.mode || undefined : existing?.mode,
        departureTime:
          'departureTime' in patch
            ? patch.departureTime?.trim() || undefined
            : existing?.departureTime,
        durationMinutes:
          'durationMinutes' in patch
            ? reviveDurationMinutes(patch.durationMinutes)
            : existing?.durationMinutes,
        carrier:
          'carrier' in patch
            ? patch.carrier?.trim() || undefined
            : existing?.carrier,
        notes:
          'notes' in patch
            ? patch.notes?.trim() || undefined
            : existing?.notes,
        documentId:
          'documentId' in patch
            ? patch.documentId?.trim() || undefined
            : existing?.documentId,
        expenseId:
          'expenseId' in patch
            ? patch.expenseId?.trim() || undefined
            : existing?.expenseId,
      };

      if (!hasAnyLegField(mergedFields)) {
        result = undefined;
        if (!existing) return t;
        return {
          ...t,
          legs: t.legs.filter(leg => leg.id !== existing.id),
        };
      }

      if (existing) {
        const updated: RouteLeg = {
          ...existing,
          ...mergedFields,
        };
        result = updated;
        return {
          ...t,
          legs: t.legs.map(leg => (leg.id === existing.id ? updated : leg)),
        };
      }

      const created: RouteLeg = {
        id: generateId(),
        fromStopId,
        toStopId,
        ...mergedFields,
      };
      result = created;
      return {
        ...t,
        legs: [...t.legs, created],
      };
    });

    return result;
  }

  // --- Activities & Ideas (v3) ---
  addActivity(
    tripId: string,
    container: ActivityContainer,
    activity: Omit<ItineraryActivity, 'id'>,
  ): ItineraryActivity | undefined {
    const trimmedTitle = activity.title.trim();
    if (!trimmedTitle) return undefined;

    let created: ItineraryActivity | undefined;
    this.mutateTrip(tripId, t => {
      const current = readContainerActivities(t, container);
      if (!current) return t;

      const newActivity: ItineraryActivity = {
        id: generateId(),
        title: trimmedTitle,
        category: (activity.category ?? 'activity') as ActivityCategory,
        time: activity.time?.trim() || undefined,
        durationMinutes: reviveDurationMinutes(activity.durationMinutes),
        notes: activity.notes?.trim() || undefined,
        place: activity.place ? reviveGeoPoint(activity.place) : undefined,
        documentId: activity.documentId?.trim() || undefined,
        expenseId: activity.expenseId?.trim() || undefined,
      };
      created = newActivity;

      const nextList =
        container.kind === 'day'
          ? insertActivityByTime(current, newActivity)
          : [...current, newActivity];

      return writeContainerActivities(t, container, nextList);
    });

    return created;
  }

  updateActivity(
    tripId: string,
    container: ActivityContainer,
    activityId: string,
    patch: Partial<Omit<ItineraryActivity, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => {
      const current = readContainerActivities(t, container);
      if (!current) return t;

      const index = current.findIndex(act => act.id === activityId);
      if (index === -1) return t;

      const existing = current[index];
      const nextTitle =
        patch.title !== undefined ? patch.title.trim() : existing.title;
      if (!nextTitle) return t;

      const nextTime =
        'time' in patch ? patch.time?.trim() || undefined : existing.time;

      const updated: ItineraryActivity = {
        ...existing,
        title: nextTitle,
        category: patch.category ?? existing.category,
        time: nextTime,
        durationMinutes:
          'durationMinutes' in patch
            ? reviveDurationMinutes(patch.durationMinutes)
            : existing.durationMinutes,
        notes:
          'notes' in patch ? patch.notes?.trim() || undefined : existing.notes,
        place:
          'place' in patch
            ? patch.place
              ? reviveGeoPoint(patch.place)
              : undefined
            : existing.place,
        documentId:
          'documentId' in patch
            ? patch.documentId?.trim() || undefined
            : existing.documentId,
        expenseId:
          'expenseId' in patch
            ? patch.expenseId?.trim() || undefined
            : existing.expenseId,
      };

      const shouldRelocateByTime =
        container.kind === 'day' &&
        'time' in patch &&
        nextTime !== undefined &&
        nextTime !== existing.time;

      if (shouldRelocateByTime) {
        const without = current.filter(act => act.id !== activityId);
        return writeContainerActivities(
          t,
          container,
          insertActivityByTime(without, updated),
        );
      }

      const nextList = [...current];
      nextList[index] = updated;
      return writeContainerActivities(t, container, nextList);
    });
  }

  sortDayActivitiesByTime(tripId: string, dayId: string): void {
    const trip = this.getTrip(tripId);
    if (!trip) return;

    const container: ActivityContainer = {kind: 'day', dayId};
    const current = readContainerActivities(trip, container);
    if (!current || current.length < 2) return;

    const sorted = [...current].sort(compareActivitiesByTime);
    const changed = sorted.some((item, idx) => item.id !== current[idx].id);
    if (!changed) return;

    const derived = deriveTripSchedule(trip).dayById.get(dayId);
    const label =
      derived?.date ??
      this.i18n.t('journey.dayNumber', {day: derived?.dayNumber ?? 1});
    this.pushUndoSnapshot(this.i18n.t('toast.dayLabel', {date: label}));
    this.mutateTrip(tripId, t => writeContainerActivities(t, container, sorted));
    this.showToast(this.i18n.t('toast.sortedDayActivities'), true);
  }

  removeActivity(
    tripId: string,
    container: ActivityContainer,
    activityId: string,
  ): void {
    const trip = this.getTrip(tripId);
    if (!trip) return;
    const current = readContainerActivities(trip, container);
    const act = current?.find(a => a.id === activityId);
    if (!current || !act) return;

    this.pushUndoSnapshot(`"${act.title}"`);
    this.mutateTrip(tripId, t => {
      const list = readContainerActivities(t, container);
      if (!list) return t;
      return writeContainerActivities(
        t,
        container,
        list.filter(a => a.id !== activityId),
      );
    });
    this.showToast(this.i18n.t('toast.removedItem', {name: act.title}), true);
  }

  moveActivity(
    tripId: string,
    source: ActivityContainer,
    target: ActivityContainer,
    previousIndex: number,
    currentIndex: number,
  ): void {
    this.mutateTrip(tripId, t => {
      const sourceList = readContainerActivities(t, source);
      const targetList = readContainerActivities(t, target);
      if (!sourceList || !targetList) return t;
      if (previousIndex < 0 || previousIndex >= sourceList.length) return t;

      if (isSameContainer(source, target)) {
        if (
          currentIndex < 0 ||
          currentIndex >= sourceList.length ||
          previousIndex === currentIndex
        ) {
          return t;
        }
        const reordered = [...sourceList];
        reorderArray(reordered, previousIndex, currentIndex);
        return writeContainerActivities(t, source, reordered);
      }

      const nextSource = [...sourceList];
      const [moved] = nextSource.splice(previousIndex, 1);
      if (!moved) return t;

      // Preserve time & durationMinutes even when parking an activity inside stop.ideas
      const nextTarget = [...targetList];
      const safeTargetIndex = Math.max(
        0,
        Math.min(currentIndex, nextTarget.length),
      );
      nextTarget.splice(safeTargetIndex, 0, moved);

      const afterSource = writeContainerActivities(t, source, nextSource);
      return writeContainerActivities(afterSource, target, nextTarget);
    });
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
      return {...t, packingList: [...t.packingList, newItem]};
    });
  }

  addPackingItemsBulk(
    tripId: string,
    items: {name: string; category: string}[],
  ): number {
    const trip = this.getTrip(tripId);
    if (!trip) return 0;

    const existingNames = new Set(
      trip.packingList.map(item => item.name.trim().toLowerCase()),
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
      packingList: [...t.packingList, ...toAdd],
    }));
    return toAdd.length;
  }

  updatePackingItem(
    tripId: string,
    itemId: string,
    patch: Partial<Pick<PackingItem, 'name' | 'category' | 'packed'>>,
  ): void {
    this.mutateTrip(tripId, t => ({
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
    }));
  }

  togglePackingItem(tripId: string, itemId: string): void {
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: t.packingList.map(item =>
        item.id === itemId ? {...item, packed: !item.packed} : item,
      ),
    }));
  }

  resetPackingList(tripId: string): void {
    this.mutateTrip(tripId, t => {
      if (!t.packingList.length) return t;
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
      trip?.packingList.filter(item => item.packed).length ?? 0;
    if (!trip || packedCount === 0) return;

    this.pushUndoSnapshot(
      this.i18n.t('toast.packedCountLabel', {count: packedCount}),
    );
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: t.packingList.filter(item => !item.packed),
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
    const item = trip?.packingList.find(i => i.id === itemId);
    if (!trip || !item) return;

    this.pushUndoSnapshot(`"${item.name}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      packingList: t.packingList.filter(i => i.id !== itemId),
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
      const currentBudget = t.budget;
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
        patch.travelers !== undefined
          ? clampTravelers(patch.travelers, currentBudget.travelers ?? 1)
          : clampTravelers(currentBudget.travelers ?? 1);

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
      const budget = t.budget;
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
    const expense = trip?.budget.expenses.find(e => e.id === expenseId);
    if (!trip || !expense) return;

    this.pushUndoSnapshot(`"${expense.description}"`);
    this.mutateTrip(tripId, t => {
      const cleaned = clearTripRef(t, 'expenseId', expenseId);
      return {
        ...cleaned,
        budget: {
          ...cleaned.budget,
          expenses: cleaned.budget.expenses.filter(e => e.id !== expenseId),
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
        url: sanitizeHttpUrl(doc.url),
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
      return {...t, documents: [...t.documents, newDoc]};
    });
  }

  updateTripDocument(
    tripId: string,
    docId: string,
    patch: Partial<Omit<TripDocument, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => ({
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
            patch.url !== undefined ? sanitizeHttpUrl(patch.url) : doc.url,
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
    }));
  }

  removeTripDocument(tripId: string, docId: string): void {
    const trip = this.getTrip(tripId);
    const doc = trip?.documents.find(d => d.id === docId);
    if (!trip || !doc) return;

    this.pushUndoSnapshot(`"${doc.title}"`);
    this.mutateTrip(tripId, t => {
      const cleaned = clearTripRef(t, 'documentId', docId);
      return {
        ...cleaned,
        documents: cleaned.documents.filter(d => d.id !== docId),
      };
    });
    this.showToast(this.i18n.t('toast.removedDoc', {name: doc.title}), true);
  }

  // --- Links ---
  addTripLink(tripId: string, link: Omit<TripLink, 'id'>): void {
    const title = link.title.trim();
    const url = sanitizeHttpUrl(link.url);
    if (!title || !url) return;

    const newLink: TripLink = {id: generateId(), title, url};
    this.mutateTrip(tripId, t => ({
      ...t,
      links: [...t.links, newLink],
    }));
  }

  updateTripLink(
    tripId: string,
    linkId: string,
    patch: Partial<Omit<TripLink, 'id'>>,
  ): void {
    this.mutateTrip(tripId, t => ({
      ...t,
      links: t.links.map(link => {
        if (link.id !== linkId) return link;
        const nextTitle =
          patch.title !== undefined ? patch.title.trim() : link.title;
        const nextUrl =
          patch.url !== undefined ? sanitizeHttpUrl(patch.url) : link.url;
        if (!nextTitle || !nextUrl) return link;
        return {...link, title: nextTitle, url: nextUrl};
      }),
    }));
  }

  removeTripLink(tripId: string, linkId: string): void {
    const trip = this.getTrip(tripId);
    const link = trip?.links.find(l => l.id === linkId);
    if (!trip || !link) return;

    this.pushUndoSnapshot(`"${link.title}"`);
    this.mutateTrip(tripId, t => ({
      ...t,
      links: t.links.filter(l => l.id !== linkId),
    }));
    this.showToast(this.i18n.t('toast.removedItem', {name: link.title}), true);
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
    const ids = collectReferencedMediaIdsFromTrips(this.tripsSignal());
    for (const snapshot of this.undoStack) {
      collectReferencedMediaIdsFromTrips(snapshot.trips, ids);
    }
    return ids;
  }

  pruneUnusedMedia(): Promise<number> {
    return this.mediaStorage.pruneOrphans(this.collectReferencedMediaIds());
  }

  // --- Bucket Lists ---
  addBucketList(
    name: string,
    color: string,
    description?: string,
  ): BucketList | undefined {
    const trimmedName = name.trim();
    if (!trimmedName) return undefined;

    const newList: BucketList = {
      id: generateId(),
      name: trimmedName,
      color,
      description: description?.trim() || undefined,
      items: [],
    };
    this.updateBucketLists(lists => [...lists, newList]);
    return newList;
  }

  updateBucketList(
    id: string,
    name: string,
    color: string,
    description?: string,
  ): void {
    const trimmedName = name.trim();
    if (!trimmedName) return;

    this.updateBucketLists(lists =>
      lists.map(list =>
        list.id === id
          ? {
              ...list,
              name: trimmedName,
              color,
              description:
                description !== undefined
                  ? description.trim() || undefined
                  : list.description,
            }
          : list,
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
  ): BucketListItem | undefined {
    const trimmedName = item.name.trim();
    if (!trimmedName) return undefined;
    if (!this.bucketListsSignal().some(list => list.id === listId)) {
      return undefined;
    }

    const newItem: BucketListItem = {
      ...this.normalizeBucketItemFields(item, trimmedName),
      id: generateId(),
      addedAt: new Date(),
    };
    this.updateBucketLists(lists =>
      lists.map(list =>
        list.id === listId ? {...list, items: [...list.items, newItem]} : list,
      ),
    );
    return newItem;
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
                  ...this.normalizeBucketItemFields(updatedItem, trimmedName),
                  id: updatedItem.id,
                  addedAt: updatedItem.addedAt,
                }
              : item,
          ),
        };
      }),
    );
  }

  toggleBucketListItemVisited(listId: string, itemId: string): void {
    const list = this.bucketListsSignal().find(l => l.id === listId);
    if (!list?.items.some(i => i.id === itemId)) return;

    this.updateBucketLists(lists =>
      lists.map(l => {
        if (l.id !== listId) return l;
        return {
          ...l,
          items: l.items.map(item => {
            if (item.id !== itemId) return item;
            const nextVisited = !item.visited;
            return {
              ...item,
              visited: nextVisited,
              visitedAt: nextVisited ? formatLocalDate(new Date()) : undefined,
            };
          }),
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

  moveBucketListItem(
    fromListId: string,
    toListId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    const currentLists = this.bucketListsSignal();
    const fromList = currentLists.find(l => l.id === fromListId);
    const toList = currentLists.find(l => l.id === toListId);
    if (!fromList || !toList) return;
    if (previousIndex < 0 || previousIndex >= fromList.items.length) return;

    if (fromListId === toListId) {
      if (
        currentIndex < 0 ||
        currentIndex >= fromList.items.length ||
        previousIndex === currentIndex
      ) {
        return;
      }
      this.updateBucketLists(lists =>
        lists.map(list => {
          if (list.id !== fromListId) return list;
          const nextItems = [...list.items];
          reorderArray(nextItems, previousIndex, currentIndex);
          return {...list, items: nextItems};
        }),
      );
      return;
    }

    const nextFrom = [...fromList.items];
    const [moved] = nextFrom.splice(previousIndex, 1);
    if (!moved) return;
    const nextTo = [...toList.items];
    const safeIndex = Math.max(0, Math.min(currentIndex, nextTo.length));
    nextTo.splice(safeIndex, 0, moved);

    this.updateBucketLists(lists =>
      lists.map(list => {
        if (list.id === fromListId) return {...list, items: nextFrom};
        if (list.id === toListId) return {...list, items: nextTo};
        return list;
      }),
    );
  }

  reorderBucketList(
    listId: string,
    previousIndex: number,
    currentIndex: number,
  ): void {
    this.moveBucketListItem(listId, listId, previousIndex, currentIndex);
  }

  promoteBucketItemToTrip(
    listId: string,
    itemId: string,
    targetTripId?: string,
  ): Trip | undefined {
    const list = this.bucketLists().find(l => l.id === listId);
    const item = list?.items.find(i => i.id === itemId);
    if (!list || !item || !areValidCoords(item.lat, item.lng)) return undefined;

    if (targetTripId) {
      const target = this.getTrip(targetTripId);
      if (!target) return undefined;
      this.pushUndoSnapshot(`"${item.name}"`);
      this.addStop(
        targetTripId,
        {
          name: item.name,
          lat: item.lat,
          lng: item.lng,
          countryCode: item.countryCode,
          countryName: item.countryName,
        },
        {initialDays: DEFAULT_INITIAL_DAYS},
      );
      this.setBucketItemLinkedTrip(listId, itemId, targetTripId);
      this.showToast(
        this.i18n.t('toast.addedToTrip', {
          item: item.name,
          trip: target.name,
        }),
        true,
      );
      return this.getTrip(targetTripId);
    }

    const tripName = item.name.split(/[,，]/)[0].trim() || item.name;
    const starterStop: TripStop = {
      id: generateId(),
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      countryCode: item.countryCode?.trim().toUpperCase() || undefined,
      countryName: item.countryName?.trim() || undefined,
      days: createBlankDays(DEFAULT_INITIAL_DAYS),
      ideas: [],
    };
    this.pushUndoSnapshot(`"${item.name}"`);
    const created = this.addTrip({
      name: tripName,
      description: this.i18n.t('trip.plannedFromList', {listName: list.name}),
      status: 'planned',
      color: list.color || '#d95d39',
      stops: [starterStop],
      legs: [],
      notes: item.notes ?? '',
      links: [],
      photos: [],
    });
    this.setBucketItemLinkedTrip(listId, itemId, created.id);
    this.showToast(this.i18n.t('toast.createdTrip', {name: created.name}), true);
    return created;
  }

  promoteBucketItemToStopIdea(
    listId: string,
    itemId: string,
    tripId: string,
    stopId: string,
  ): ItineraryActivity | undefined {
    const list = this.bucketLists().find(l => l.id === listId);
    const item = list?.items.find(i => i.id === itemId);
    const trip = this.getTrip(tripId);
    const stop = trip?.stops.find(s => s.id === stopId);
    if (!list || !item || !trip || !stop || !areValidCoords(item.lat, item.lng)) {
      return undefined;
    }

    this.pushUndoSnapshot(`"${item.name}"`);
    const created = this.addActivity(
      tripId,
      {kind: 'ideas', stopId},
      {
        title: item.name,
        category: item.category ?? 'sight',
        notes: item.notes,
        place: {
          name: item.name,
          lat: item.lat,
          lng: item.lng,
        },
      },
    );
    if (!created) return undefined;

    this.setBucketItemLinkedTrip(listId, itemId, tripId);
    this.showToast(
      this.i18n.t('toast.addedBucketIdea', {
        item: item.name,
        stop: stop.name,
      }),
      true,
    );
    return created;
  }

  createTripFromBucketItems(
    selections: {listId: string; itemId: string}[],
    options?: {name?: string; daysPerStop?: number},
  ): Trip | undefined {
    const seen = new Set<string>();
    const resolved: {list: BucketList; item: BucketListItem}[] = [];
    const lists = this.bucketListsSignal();

    for (const sel of selections) {
      const key = `${sel.listId}:${sel.itemId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const list = lists.find(l => l.id === sel.listId);
      const item = list?.items.find(i => i.id === sel.itemId);
      if (!list || !item || !areValidCoords(item.lat, item.lng)) continue;
      resolved.push({list, item});
    }

    if (resolved.length === 0) return undefined;

    const rawDays = options?.daysPerStop;
    const daysPerStop =
      typeof rawDays === 'number' && Number.isFinite(rawDays)
        ? Math.min(14, Math.max(1, Math.trunc(rawDays)))
        : DEFAULT_INITIAL_DAYS;

    const shortName = (raw: string) => raw.split(/[,，]/)[0].trim() || raw;
    let tripName = options?.name?.trim() ?? '';
    if (!tripName) {
      const first = shortName(resolved[0].item.name);
      if (resolved.length === 1) {
        tripName = first;
      } else if (resolved.length === 2) {
        tripName = this.i18n.t('bucket.defaultTripPair', {
          first,
          second: shortName(resolved[1].item.name),
        });
      } else {
        tripName = this.i18n.t('bucket.defaultTripMulti', {
          first,
          count: resolved.length - 1,
        });
      }
    }

    const stops: TripStop[] = resolved.map(({item}) => ({
      id: generateId(),
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      countryCode: item.countryCode?.trim().toUpperCase() || undefined,
      countryName: item.countryName?.trim() || undefined,
      days: createBlankDays(daysPerStop),
      ideas: [],
    }));
    const notes = resolved
      .filter(({item}) => Boolean(item.notes?.trim()))
      .map(({item}) => `- ${item.name}: ${item.notes!.trim()}`)
      .join('\n');
    const uniqueListNames = [...new Set(resolved.map(r => r.list.name))];

    this.pushUndoSnapshot(`"${tripName}"`);
    const created = this.addTrip({
      name: tripName,
      description: this.i18n.t('trip.plannedFromList', {
        listName: uniqueListNames.join(', '),
      }),
      status: 'planned',
      color: resolved[0].list.color || '#d95d39',
      stops,
      legs: [],
      notes,
      links: [],
      photos: [],
    });

    const selectedKeys = new Set(resolved.map(r => `${r.list.id}:${r.item.id}`));
    this.updateBucketLists(currentLists =>
      currentLists.map(list => {
        const hasMatch = list.items.some(item =>
          selectedKeys.has(`${list.id}:${item.id}`),
        );
        if (!hasMatch) return list;
        return {
          ...list,
          items: list.items.map(item =>
            selectedKeys.has(`${list.id}:${item.id}`)
              ? {...item, linkedTripId: created.id}
              : item,
          ),
        };
      }),
    );

    this.showToast(
      this.i18n.t('toast.createdMultiStopTrip', {
        name: created.name,
        count: stops.length,
      }),
      true,
    );
    return created;
  }

  // --- Data Portability ---
  exportData(): string {
    this.storage.flush();
    return JSON.stringify(
      {
        version: 3,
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
    const parsed = parseTripImportPayload(rawJson);
    if (!parsed.ok) {
      const errorKeyMap = {
        invalidJson: 'import.invalidJson',
        mustBeObject: 'import.mustBeObject',
        missingArrays: 'import.missingArrays',
        noValidTrips: 'import.noValidTrips',
      } as const;
      return {ok: false, error: this.i18n.t(errorKeyMap[parsed.reason])};
    }

    const incomingTrips = parsed.trips;
    const incomingBuckets = parsed.bucketLists;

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
      const validTripIds = new Set(nextTrips.map(t => t.id));
      const nextBuckets = pruneDanglingBucketTripLinks(
        [...bucketMap.values()],
        validTripIds,
      ).lists;

      this.tripsSignal.set(nextTrips);
      this.bucketListsSignal.set(nextBuckets);
      this.storage.scheduleFullSync(nextTrips, nextBuckets);
    } else {
      const validTripIds = new Set(incomingTrips.map(t => t.id));
      const nextBuckets = pruneDanglingBucketTripLinks(
        incomingBuckets,
        validTripIds,
      ).lists;
      this.undoStack = [];
      this.tripsSignal.set(incomingTrips);
      this.bucketListsSignal.set(nextBuckets);
      this.storage.scheduleFullSync(incomingTrips, nextBuckets);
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

  private normalizeBucketItemFields(
    item: Omit<BucketListItem, 'id' | 'addedAt'>,
    trimmedName: string,
  ): Omit<BucketListItem, 'id' | 'addedAt'> {
    const visited = Boolean(item.visited);
    const category =
      item.category && VALID_ACTIVITY_CATEGORIES.has(item.category)
        ? item.category
        : undefined;
    const priority =
      item.priority && VALID_BUCKET_PRIORITIES.has(item.priority)
        ? item.priority
        : undefined;
    return {
      name: trimmedName,
      lat: item.lat,
      lng: item.lng,
      visited,
      visitedAt: reviveVisitedAt(item.visitedAt, visited),
      notes: item.notes?.trim() || undefined,
      category,
      countryCode: item.countryCode?.trim().toUpperCase() || undefined,
      countryName: item.countryName?.trim() || undefined,
      priority,
      bestSeason: item.bestSeason?.trim() || undefined,
      url: sanitizeHttpUrl(item.url),
      linkedTripId: item.linkedTripId?.trim() || undefined,
    };
  }

  private setBucketItemLinkedTrip(
    listId: string,
    itemId: string,
    tripId: string,
  ): void {
    this.updateBucketLists(lists =>
      lists.map(list =>
        list.id === listId
          ? {
              ...list,
              items: list.items.map(item =>
                item.id === itemId ? {...item, linkedTripId: tripId} : item,
              ),
            }
          : list,
      ),
    );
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
