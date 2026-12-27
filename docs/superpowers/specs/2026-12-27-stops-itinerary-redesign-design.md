# Tripocarto — Stops & Itinerary Full `v3` Redesign Specification

**Date:** 2026-12-27
**Status:** Ready for Approval
**Schema Version:** `tripocarto:v3` (clean breaking upgrade; no `v2` backward-compatibility shims)
**Scope:** Sequence-first `v3` domain schema & storage, Map-First Quick-Plotter Canvas, Unified Stop-to-Day Journey Rail with per-stop Ideas tray, first-class `RouteLeg`s, typed activities with hotel anchors & durations, intra-day OSRM routing, cross-tab Doc/Expense links, updated Trip/Stop modals & print/ICS exporters, and enriched bilingual `v3` sample trips.

---

## 1. Intent & Why

In the previous `v2` architecture, Route Stops (`Location`), itinerary days (`ItineraryDay`), transport legs (`Location.transportMode`), and venue pins lived in disconnected silos with calendar dates duplicated across three places (`trip.startDate/endDate`, `loc.arrivalDate/departureDate`, `day.date`). That caused spatial separation (left Stops rail vs. collapsed right Itinerary drawer), modal-heavy stop authoring, manual stop-dropdown linking, broken undated planning, brittle date-cascading edge cases, and isolated Docs/Expenses.

By breaking backward compatibility for a clean **`tripocarto:v3`** schema, this redesign rebuilds trip planning around the natural travel hierarchy:

- **Trip** (optional `startDate`) → ordered **Stops** (destination chapters, optional Hotel base camp, ordered **Days**, and an **Ideas** wishlist tray) + first-class **RouteLegs** (`fromStopId → toStopId`) → typed, duration-aware **Activities** (linked to map venues, booking documents, and expenses).
- **Map-First Quick-Plotter Canvas (Approach C)** paired with a **Unified Left Journey Rail (Approach A)** so users can explore, plot, organize, and route an entire trip without modal friction.

---

## 2. Goals, Non-Goals, Anti-Goals & Constraints

### Goals
1. **Clean `v3` Sequence-First Schema (`tripocarto:v3:*`):** Stops own their ordered `days` and `ideas`; calendar dates derive purely from optional `trip.startDate`. Enables true undated trip planning, instant trip date-shifting, zero-collision stop resizing, and drag-reordering entire Stop chapters (moving all their days and recomputing dates automatically).
2. **Per-Stop Saved Ideas Tray (`stop.ideas`):** Collect places on the map into any Stop's unscheduled Ideas pool first, see them as subtle map pins, and drag-and-drop them onto any Day card (or drag scheduled items back to Ideas).
3. **First-Class `RouteLeg` Entities (`trip.legs`):** Sync inter-stop travel (`mode`, `departureTime`, `durationMinutes`, `carrier`, `notes`, `documentId`, `expenseId`) across the map polyline, the inline leg pill between Stop Chapters, and an interactive **Transit Card** inside the destination stop's first (transfer) day.
4. **Typed Activities, Hotel Base-Camp Anchor & Durations:** Support `sight | food | lodging | transit | activity | note` with distinct timeline & map pin styling; allow pinning a hotel (`stop.stay`) as the hub-and-spoke / Day-Path origin; support `durationMinutes` for day pacing pills and accurate `.ics` exports.
5. **Intra-Day Routing & Cross-Tab Links:** Show compact walk/drive hop pills between consecutive pinned activities inside a day, snap active Day Paths to real streets via `RoutingService` (with graceful straight-line fallback), and link `TripDocument` / `Expense` records directly on Activities and RouteLegs.
6. **Map-First Quick-Plotter Canvas + Unified Left Journey Rail:** Top-center Floating Map Search Bar + pulsing Ghost Pin + Angular Action Card (`+ Route Stop` | `+ Save to Ideas` | `+ Add to Day`), paired with a left Journey Rail (`Journey | Overview` switch, `By Stop | All Days` views, fixed bottom bar holding `HeaderActionsComponent` with upward popovers) and a compact top-right 5-tab utility dock (`Packing`, `Budget`, `Docs`, `Links`, `Photos`).
7. **Enriched Bilingual `v3` Sample Trips:** Upgrade both `Japan Adventure` / `日本漫游计划` and `Euro Trip 2023` / `2023 欧洲之行` (`en` and `zh-CN`) with multi-stop days, hotels, saved ideas, rich `RouteLeg`s, typed geocoded activities with durations, and linked booking docs/expenses.

### Non-Goals
- No backend sync, user accounts, or paid Maps/Places APIs (remain 100% client-side with MapLibre GL JS v6, OpenFreeMap, Open-Meteo, Komoot Photon, OSRM).
- No `v2 -> v3` localStorage migration or legacy JSON import compatibility shim (clean `v3` cutover per user decision).
- No redesign of the Dashboard Atlas shell, Bucket Lists feature, or internal UI of Packing/Budget/Documents/Links/Photos tabs (only adapt Dashboard/Calendar/Budget/Docs/Print/ICS to read the `v3` `Trip` structure and maintain dangling-reference cleanup).

### Anti-Goals
- Overlapping or cramped floating HUD chrome at `1024px–1280px` desktop or `< 1024px` mobile viewports.
- Exposing raw Latitude/Longitude inputs in primary quick-add flows.
- Silently discarding user activities when shrinking a Stop's days (removed days' activities must move safely into `stop.ideas` with Undo!).
- Silently clobbering manual drag-and-drop activity order when editing title, category, notes, duration, venue, or reloading the page.

### Technical Constraints
- Angular 22 standalone components, `ChangeDetectionStrategy.OnPush`, Signals (`signal`, `computed`, `effect`, `input`, `output`), `@if`/`@for`/`@switch`.
- Tailwind CSS v4 + Cartographer's Glass visual system (`hud-glass`, `Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#d95d39`, `#f3f0ea`, dark mode overrides in `styles.css`).
- Strict bilingual parity across `src/app/core/i18n/en.ts` and `src/app/core/i18n/zh-CN.ts` (`TranslationKey`).
- Touch-first targets (`min-h-10` / `min-h-11` on coarse pointers, `cdkDragStartDelay: {touch: 80, mouse: 0}`).
- SSR safety (`isPlatformBrowser` guards around DOM, `window`, `localStorage`, and MapLibre).

---

## 3. Approaches Considered

| Approach | Summary | Decision |
|---|---|---|
| **A. Unified Stop-to-Day Journey Rail** | Merge Stops and Itinerary into one left-hand Stop → Leg → Day → Activity hierarchy; keep 5 utility tabs in right dock. | **Selected (merged with C)** |
| **B. Synchronized Two-Pane Studio** | Keep separate left Stops rail + right 6-tab drawer with cross-highlighting. | Rejected (preserves left/right split & mobile separation) |
| **C. Map-First Quick-Plotter Canvas** | Top-center Floating Map Search Bar + reverse-geocoded Ghost Pin popover over the map. | **Selected (merged with A)** |
| **`v2`-compatible vs. Clean `v3` Schema** | Keep legacy duplicated date fields vs. sequence-first `Stop → Days + Ideas` + `RouteLeg` + typed items + hotel anchors + cross-tab links. | **Clean `v3` Schema selected** |

---

## 4. `v3` Data Model, Storage & Schedule Derivation

### 4.1 Domain Interfaces (`src/app/core/models/trip.model.ts`)

```ts
export type TransportMode = 'flight' | 'train' | 'drive' | 'ferry' | 'walk';

export type ActivityCategory =
  | 'sight'
  | 'food'
  | 'lodging'
  | 'transit'
  | 'activity'
  | 'note';

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

export interface ItineraryActivity {
  id: string;
  title: string;
  category: ActivityCategory;
  time?: string;             // HH:MM optional
  durationMinutes?: number;  // positive integer, optional (e.g., 90)
  notes?: string;
  place?: GeoPoint;          // exact venue pin on map
  documentId?: string;       // optional link to TripDocument.id
  expenseId?: string;        // optional link to Expense.id
}

export interface StopDay {
  id: string;
  title?: string;            // optional day theme e.g. "Asakusa & Shibuya"
  activities: ItineraryActivity[];
}

export interface TripStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  countryCode?: string;
  countryName?: string;
  stay?: GeoPoint;           // optional hotel / base-camp pin
  days: StopDay[];           // ordered trip days spent at this stop
  ideas: ItineraryActivity[];// unscheduled saved places/ideas for this stop
}

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode?: TransportMode;
  departureTime?: string;    // HH:MM optional
  durationMinutes?: number;  // optional manual duration override (minutes)
  carrier?: string;          // e.g., "Shinkansen Nozomi 21", "Eurostar 9014"
  notes?: string;
  documentId?: string;       // optional link to TripDocument.id
  expenseId?: string;        // optional link to Expense.id
}

export interface Trip {
  id: string;
  name: string;
  description: string;
  status: TripStatus;
  startDate?: string;        // YYYY-MM-DD optional; drives derived calendar dates
  endDate?: string;          // fallback end date only when totalDays === 0; otherwise derived
  createdAt?: string;
  updatedAt?: string;
  color: string;
  stops: TripStop[];         // array index IS route order
  legs: RouteLeg[];          // legs between adjacent stops
  unassignedDays?: StopDay[];// used only when stops.length === 0
  notes: string;
  links: TripLink[];
  photos: TripPhoto[];
  packingList: PackingItem[];
  budget: TripBudget;
  documents: TripDocument[];
}
```

### 4.2 Pure Schedule Derivation (`src/app/core/utils/trip-schedule.utils.ts`)
Create a pure, thoroughly unit-tested module `trip-schedule.utils.ts`:

- **`deriveTripSchedule(trip: Trip): DerivedTripSchedule`:**
  - Walks `trip.stops` in array order, flattening every `StopDay` into a sequential 0-based `dayIndex` (`dayNumber = dayIndex + 1`).
  - If `trip.stops.length === 0`, flattens `trip.unassignedDays ?? []` instead.
  - **Calendar date derivation:** If `trip.startDate` is valid (`parseLocalDate`), day `k` gets `date = shiftDateString(trip.startDate, k)`. If `trip.startDate` is unset, `date = undefined` (undated mode: UI shows `Day 1`, `Day 2`…).
  - **Effective trip span:**
    - `totalDays = allDays.length`
    - `totalNights = Math.max(0, totalDays - 1)`
    - `effectiveStartDate = trip.startDate`
    - `effectiveEndDate = trip.startDate && totalDays > 0 ? shiftDateString(trip.startDate, totalDays - 1) : trip.endDate`
  - **Per-stop derived dates & nights:**
    - Let stop `i` start at `startDayIdx` with `count = stop.days.length`.
    - Let `lastOvernightStopIdx` be the **last stop index with `days.length > 0`** (*Design Call:* guarantees `sum(stop.nights) === totalNights` and `lastOvernightStop.departureDate === effectiveEndDate` even when a trailing stop is a `0`-day pass-through).
    - `anchorCoord = stop.stay ?? {name: stop.name, lat: stop.lat, lng: stop.lng}` (used as hub-and-spoke & Day-Path origin).
    - `incomingLeg`: for `i > 0`, finds `trip.legs.find(l => l.fromStopId === stops[i - 1].id && l.toStopId === stop.id)`.
    - `incomingLegChain`: for any stop `i` with `days.length > 0`, collects all consecutive adjacent legs from the previous overnight stop through any intervening `0`-day pass-through stops up to `stops[i]` (e.g., `Tokyo (4d) → Hakone (0d) → Kyoto (4d)` yields `[Tokyo→Hakone, Hakone→Kyoto]` on Kyoto's Transfer Day so no leg disappears from UI, print, or ICS).
    - If `count > 0`:
      - **Before `lastOvernightStopIdx`:** `nights = count`; `arrivalDate = shift(startDate, startDayIdx)`; `departureDate = shift(startDate, startDayIdx + count)` (departs on the next overnight stop's first day!).
      - **At `lastOvernightStopIdx`:** `nights = Math.max(0, count - 1)`; `arrivalDate = shift(startDate, startDayIdx)`; `departureDate = shift(startDate, startDayIdx + count - 1)` (last day is departure home).
    - If `count === 0` (pass-through waypoint): `nights = 0`, `arrivalDate = departureDate = shift(startDate, Math.min(startDayIdx, Math.max(0, totalDays - 1)))` (if `startDate` set and `totalDays > 0`).
  - **Transfer Day flag:** For every stop with `days.length > 0` after the first overnight stop, its **first day** (`stop.days[0]`) is marked `isTransferDay = true` with `fromStop` (previous overnight stop), `toStop = stop`, `transferLeg = incomingLeg`, and `transferLegs = incomingLegChain`.
    - *Design Call (Transfer Day layout & origin-city activities):* The Transfer Transit Card stays pinned at the top of the Transfer Day Card (keeping a single clean `cdkDropList` per day). On the map, intra-day `walk`/`drive` hop pills are suppressed whenever consecutive pinned activities are `> 40 km` apart (avoiding bogus inter-city drive hops if a user logs a morning activity in `fromStop` before departure), and any Transfer Day activity closer to `fromStop.anchorCoord` than `toStop.anchorCoord` connects to `fromStop` in overview hub-and-spoke lines.
  - **Day pacing:** `plannedMinutes = sum(act.durationMinutes ?? 0)` + `(isTransferDay ? sum(transferLegs.map(l => l.durationMinutes ?? 0)) : 0)`.
- **Nearest Stop Helper (`findNearestStop(coords, stops, maxKm = 80)`):**
  - Uses `haversineDistanceKm` against `stop.stay ?? stop` (fallback `stop`), returning the closest `TripStop` within `80 km`, or `null`.

### 4.3 `v3` Storage & Revival (`TripStorageService`, `trip-reviver.utils.ts`, `trip-domain.utils.ts`)
- **`TripStorageService` (`src/app/core/services/trip-storage.service.ts`):**
  - Replace `V2_*` constants with `V3_KEY_PREFIX = 'tripocarto:v3:'`, `V3_META_KEY = 'tripocarto:v3:meta'`, `V3_BUCKETS_KEY = 'tripocarto:v3:buckets'`, `V3_TRIP_KEY_PREFIX = 'tripocarto:v3:trip:'`, `schemaVersion: 3`.
  - Ignore any old `tripocarto:v2:*` keys cleanly; fresh loads seed the enriched `v3` demo trips.
- **`trip-reviver.utils.ts`:**
  - Validate & revive `TripStop` (`days`, `ideas`, `stay`), `RouteLeg` (pruning legs referencing missing stop IDs), `ItineraryActivity` (`category` defaulting to `'activity'`, positive integer `durationMinutes`, `place`, `documentId`, `expenseId`).
  - **Preserve exact activity array order on load** (do NOT call `.sort(compareActivitiesByTime)` inside `reviveActivities`!).
  - `parseTripImportPayload`: requires `v3` structure (`stops` array on trips; `schemaVersion` optional or `3`).
- **`trip-domain.utils.ts`:**
  - `cloneTripAsCopy`: generates fresh IDs for stops, days, activities, ideas, legs, packing, expenses, documents, links, photos, and remaps `RouteLeg.fromStopId/toStopId`, `documentId`, and `expenseId` across stops/days/ideas/legs!
  - Remove obsolete `shiftTripDates` (changing `trip.startDate` shifts the entire derived schedule automatically!).

### 4.4 `TripService` `v3` Mutations (`src/app/core/services/trip.service.ts`)
All destructive or multi-entity operations push a single atomic Undo snapshot (`pushUndoSnapshot`):

- **Stops:**
  - `addStop(tripId, stop: {name, lat, lng, countryCode?, countryName?, stay?}, options?: {initialDays?: number, transportMode?: TransportMode}): TripStop | undefined`
    - Creates the new `TripStop` with `initialDays` empty `StopDay`s (default: `2` days when adding a subsequent stop, or adopts `trip.unassignedDays` if this is the first stop and `unassignedDays` is non-empty, else `2` days).
    - If `stops.length > 0` and `transportMode` is provided, creates the matching `RouteLeg` from the previous last stop to the new stop.
    - Clears `trip.unassignedDays` once adopted into Stop #1.
  - `updateStop(tripId, stopId, patch: Partial<Pick<TripStop, 'name' | 'lat' | 'lng' | 'countryCode' | 'countryName' | 'stay'>>)` (passing `stay: undefined` clears the hotel anchor).
  - `removeStop(tripId, stopId)` — Undo snapshot; removes stop and any `RouteLeg` touching `stopId`.
  - `reorderStops(tripId, previousIndex, currentIndex)` — reorders `trip.stops` (automatically moving each stop's entire `days` and `ideas` with it!), preserves any `RouteLeg` whose `(fromStopId, toStopId)` remains adjacent, and prunes obsolete non-adjacent legs (Undoable!).
  - `setStopDayCount(tripId, stopId, targetCount: number)` — clamps `0..31`:
    - Increasing appends blank `StopDay`s.
    - Decreasing pushes an Undo snapshot, removes trailing `StopDay`s, and **moves any activities from removed days into `stop.ideas`** (never discarding activities!), showing an Undo toast when activities were moved.
  - `addDayToStop(tripId, stopId): StopDay | undefined` — appends 1 blank `StopDay` to `stop.days` and returns it.
  - `addUnassignedDay(tripId): StopDay | undefined` — appends 1 blank `StopDay` to `trip.unassignedDays` (for 0-stop trips).
  - `removeDay(tripId, dayId)` — *Design Call:* Pushes an Undo snapshot; if the day belongs to a `TripStop`, **rescues all activities inside that day into `stop.ideas`** (matching `setStopDayCount`, never discarding activities!) and shows an Undo toast stating how many moved. For `unassignedDays` (0-stop trips with no `stop.ideas`), removes the day inside an Undo snapshot (with inline confirm in UI if non-empty).
  - `updateDayTitle(tripId, dayId, title: string)` — updates optional `StopDay.title`.
- **Route Legs:**
  - `upsertRouteLeg(tripId, fromStopId, toStopId, patch: Partial<Omit<RouteLeg, 'id' | 'fromStopId' | 'toStopId'>>)` — updates existing leg for `(fromStopId, toStopId)` or creates one; if all fields are cleared (`mode`, `departureTime`, `durationMinutes`, `carrier`, `notes`, `documentId`, `expenseId` all empty), removes the empty leg record.
- **Activities & Ideas:**
  - `addActivity(tripId, container: {kind: 'day'; dayId: string} | {kind: 'ideas'; stopId: string}, activity: Omit<ItineraryActivity, 'id'>): ItineraryActivity | undefined`
    - *Design Call (Targeted insertion preserves manual order):* Inside a `'day'`, if `activity.time` is non-empty, insert right before the first existing timed activity whose `time > activity.time` (else append to the end) — never re-sorting the whole array! Untimed items always append to the end.
    - Inside `'ideas'`: appends to `stop.ideas`.
  - `updateActivity(tripId, container, activityId, patch: Partial<Omit<ItineraryActivity, 'id'>>)`
    - Inside a `'day'`: if `patch.time` actually changed to a new non-empty value, remove and re-insert via the same targeted insertion (otherwise keep the item at its exact index so manual drag order is untouched).
  - `sortDayActivitiesByTime(tripId, dayId)` — explicit opt-in helper wired to a subtle `"Sort by time"` button on Day Cards whenever 2+ timed activities are out of clock order (Undoable).
  - `removeActivity(tripId, container, activityId)` — Undo snapshot + toast.
  - `moveActivity(tripId, source: ActivityContainer, target: ActivityContainer, previousIndex: number, currentIndex: number)`
    - Unified drag-and-drop & quick-schedule engine supporting: Day ↔ same Day reorder, Day ↔ different Day (even across Stops!), Ideas ↔ Day, Day ↔ Ideas, and Ideas ↔ Ideas reorder!
    - *Design Call (Preserving metadata on Ideas):* Moving a timed activity into `stop.ideas` **preserves `time` and `durationMinutes`** so reservations/durations are never silently lost while temporarily parked in Ideas (the Ideas tray dims the time tag lightly until rescheduled).
- **Cross-Tab Reference Integrity:**
  - `removeDocument(tripId, docId)` clears matching `documentId` across all `legs`, `stop.days[].activities`, `stop.ideas`, and `unassignedDays`.
  - `removeExpense(tripId, expenseId)` clears matching `expenseId` across all `legs`, `stop.days[].activities`, `stop.ideas`, and `unassignedDays`.
  - `promoteBucketItemToTrip` creates a valid `v3` `TripStop` (with 2 starter `StopDay`s).

---

## 5. Geocoding & Routing Enhancements

### 5.1 `GeocodingService` (`src/app/core/services/geocoding.service.ts`)
1. **Extend `GeocodingResult`:**
   ```ts
   export interface GeocodingResult {
     name: string;
     displayName: string;
     lat: number;
     lng: number;
     country?: string;
     countryCode?: string;
     admin1?: string;
     kind?: 'city' | 'venue';
     suggestedCategory?: ActivityCategory; // inferred from Photon osm_key / osm_value
   }
   ```
   - Map Photon `properties.osm_key` / `osm_value` to `suggestedCategory`:
     - `amenity` in `restaurant|cafe|bar|pub|fast_food|bakery|ice_cream|food_court` → `'food'`
     - `tourism` in `hotel|hostel|motel|guest_house|apartment|chalet|resort` → `'lodging'`
     - `tourism` in `attraction|museum|gallery|viewpoint|artwork|theme_park|zoo|aquarium` or `historic` or `leisure=park|garden` → `'sight'`
     - `railway|aeroway|public_transport` or `amenity=ferry_terminal|bus_station` → `'transit'`
     - Default → `'activity'`.
2. **Add `reverseGeocode(lat: number, lng: number): Observable<GeocodingResult | null>`:**
   - Calls `https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}` (`timeout(10_000)`, `catchError(() => of(null))`).
   - Maps first valid feature (using `name || street || city`), including `suggestedCategory`.
3. **Add `searchAll(query: string, bias?: {lat: number; lng: number}): Observable<GeocodingResult[]>`:**
   - Extracts a private raw Photon search helper (without Open-Meteo fallback) and runs it in parallel with Open-Meteo `searchPlaces` via `forkJoin` (each catching errors to `[]`).
   - Tags Photon results `'venue'` (or `'city'` when `osm_value` is `city|town|village`) and Open-Meteo results `'city'`, deduplicates within `0.1 km`, and returns up to `6` results. (`searchVenues` keeps its existing fallback for venue-only callers.)

### 5.2 Intra-Day Routing (`RoutingService` & `activity-map.utils.ts`)
- Reuse [`RoutingService`](file:///home/antigravity/wenbinwu85/tripocarto/src/app/core/services/routing.service.ts) (`getCachedLegRoute` / `getLegRoute` with `'walk'` when Haversine distance `<= 3 km` and `'drive'` when `> 3 km && <= 120 km`) for:
  1. **Intra-day hop pills** between consecutive geocoded activities in an active/expanded Day Card (displaying instant Haversine walk/drive estimate immediately, upgrading to cached/fetched OSRM duration & distance when available; capped to avoid excessive requests — only fetch OSRM for the currently active day or cached entries!).
  2. **Street-snapped Active Day Path** in `MapComponent`: when `activeItineraryDayId()` is set, segments of the Day Path (`anchorCoord -> act1 -> act2 -> ...`) use cached/fetched OSRM foot/drive coordinates when available, falling back smoothly to straight segments while loading or offline.

---

## 6. UI/UX & Component Architecture

### 6.1 Spatial Layout (`TripDetailsComponent`)

```text
Desktop (>= 1024px):
┌─ Left Rail (400px, z-20) ──────┐  ┌─ Floating Map Search (z-30) ──────────┐  ┌─ Right Dock (z-40) ─┐
│ [← Atlas] Trip Title     [•••][◀] │  │ 🔍 Search city, landmark, or venue…   │  │ [🧳][💰][📄][🔗][🖼][⤢]│
│ Apr 10–24 · 15d · Planned      │  └───────────────────────────────────────┘  └─────────────────────┘
│ [ Journey | Overview ]         │  ┌─ Draft Ghost-Pin Card (when active) ──┐
│ [By Stop|All Days] [Pins]      │  │ 📍 Senso-ji Temple ✎  [Sight ▾]   [×] │
│                                │  │ [+ Stop] [+ Tokyo Ideas] [+ Day 1 ▾]  │
│ ● 1 Tokyo, Japan   Apr10–14 4n │  └───────────────────────────────────────┘
│ │  🏨 Park Hyatt Tokyo  [- 4d +]│
│ │  💡 Ideas (3) ▸ [drag to day]│             Interactive MapLibre Canvas
│ │  ▸ Day 1 · Sat Apr 10  [Map] │       (Routes, Stop Dots, Hotel Pin, Idea Pins,
│ │    09:00 📷 Senso-ji  2h  📍 │        Category Activity Pins, Street Day Path,
│ │       ↳ 🚶 14m · 1.1 km      │        Pulsing Ghost Pin Marker when active)
│ │    11:30 🍴 Tsukiji   1.5h📍 │
│ │    [+ Place or activity… 📍] │
│ ├── 🚆 Shinkansen · 1h 25m ────┤
│ ● 2 Hakone, Japan  Apr14–15 1n │
│ │  ▸ Day 5 · Tokyo → Hakone 🚆 │
│ [+ Search & add next stop…   ] │          [ Telemetry Pill ]      [Basemap] [+/-]
├────────────────────────────────┤
│ [ EN | 🌙 | 🔔 | ⚙ ]           │
└────────────────────────────────┘
```

- **Left Floating Rail (`TripDetailsComponent`):**
  - Width `400px` on `lg`, collapsible to compact top-left pill.
  - **Compact Fixed Header:** `← Atlas` link, Trip Name, status dot, derived date-range & day-count label, overflow `•••` menu (`Edit Trip`, `Duplicate`, `Export .ics`, `Print / PDF`, `Delete Trip` with inline confirm), mobile **`Map`** toggle (`lg:hidden`), and collapse button (`◀`).
  - **2-Segment Rail Switch:** `Journey` (default) | `Overview`.
    - **`Journey`**: renders **`TripJourneyRailComponent`**.
    - **`Overview`**: renders Trip Description, 4-cell mono Stats Strip (`Stops`, `Days`, `Photos`, `Links`), Export `.ics` & Print/PDF buttons, `TripWeatherCardComponent`, and Markdown Notes.
    - *Design Call:* Keep `TripWeatherCardComponent` in `Overview` so the Journey Rail stays uncluttered and avoids spawning multiple weather fetches per stop.
  - **Fixed Bottom Bar (User Decision):** Mounts `<app-header-actions menuPlacement="top-start" />` cleanly separated by `border-t border-slate-900/8 bg-[#f3f0ea]/50 px-3.5 py-2`.
    - **`HeaderActionsComponent` update:** Add `menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end')` (default `'bottom-end'` keeps Dashboard & expanded right drawer unchanged). When `'top-start'`, the Notifications and Settings/Data menus open **upward and rightward** (`bottom-full left-0 mb-2.5`). Do NOT put `overflow-hidden` on the Left Rail `<aside>` outer box (clip rounded corners on the header + scroll body wrappers instead) so upward popovers render cleanly above the footer!
- **Right Floating Utility Dock (5 Tabs):**
  - Holds `Packing`, `Budget`, `Docs`, `Links`, `Photos` (`grid-cols-5`).
  - Collapsed pill contains ONLY the **5 utility tab icons + expand button** (`~224px` wide, `~240px` from right edge), keeping `<app-header-actions />` inside the **expanded** drawer header as well so settings remain reachable even when the left rail is collapsed.
- **Dynamic `mapFitPadding` (`TripDetailsComponent`):**
  - Desktop (`>= 1024px`): `left = isDossierCollapsed() ? 60 : 440`, `top = 92`, `right = isTabsExpanded() ? Math.min(480, width - 456) + 72 : 60`, `bottom = 132`.
  - Mobile (`< 1024px`): `{topLeft: [32, 92], bottomRight: [32, draftPin() ? 240 : 96]}`.
- **Mobile (`< 1024px`) Flow:**
  - Opens to Unified Journey Rail with prominent **`Map`** pill in the header to reveal full-bleed map + Floating Map Search Bar.
  - Focusing a stop/venue/idea or entering **`📍 Pin on map`** automatically collapses the rail into the top-left trip pill; active Ghost Pin renders `TripDraftPinCardComponent` as a sleek bottom sheet (hiding the bottom 5-tab utility dock while open).

### 6.2 Floating Map Search Bar & Ghost-Pin Authoring
1. **`TripMapSearchBarComponent`:**
   - Desktop (`>= 1024px`, right drawer closed): centered cleanly in `lg:left-[432px] lg:right-[256px]` (`max-w-md w-full`).
   - Desktop (`1024px–1279px` when BOTH left rail and expanded right drawer are open): automatically collapses to a circular `🔍` toggle button that opens the search input popover on click, preventing any overlap.
   - Searches via `GeocodingService.searchAll(query, bias)` (biased to active day's stop anchor, else focused stop, else map center). Results show category/city icon, bold title, region/country subtitle.
   - Selecting a result flies the map smoothly (`zoom 12` for city, `15` for venue) and activates `draftPin`.
   - **Targeting Banner:** When `pinTarget` is active (user clicked `📍 Pin on map` from an Activity form OR `"Pin hotel on map"` on a Stop), shows a high-contrast terracotta banner (*"Click map or search to pin venue for Day N [Cancel]"* or *"Click map to pin hotel for [Stop] [Cancel]"*). Clicking the map or selecting a search result populates the target directly and exits targeting mode!

2. **`TripDraftPinCardComponent`:**
   - Docked below the Map Search Bar on desktop (bottom sheet on mobile) while a pulsing terracotta **Ghost Pin** marker sits on the MapLibre canvas at `[lng, lat]`.
   - Editable place name input (reverse-geocoded via `reverseGeocode`, fallback `"Pinned spot"`), compact **Category pill selector** (pre-filled from `suggestedCategory`), subtle coordinates readout, and `×` / `Escape` dismiss.
   - **Action Bar (clear, context-aware choices):**
     1. **`+ Route Stop`** (compact `- [2d] +` days stepper) → calls `addStop`, expands/focuses new Stop Chapter.
     2. **`+ Ideas`** (defaults to nearest stop within `80 km`, else active/selected stop; hidden if 0 stops) → adds to `stop.ideas`, pulses Idea pin on map!
     3. **`+ Activity`** (Day `<select>` defaulting to `activeItineraryDayId()`, else first day of nearest stop, else first day, or `"New Day 1"` if 0 days; optional time & duration) → adds to that day, activates that day so Day Path renders immediately!
     4. **Contextual Hotel shortcut:** When `category === 'lodging'` (and trip has `>= 1` stop), shows a compact **`🏨 Set as [Nearest/Active Stop] Hotel`** button!

### 6.3 Unified Journey Rail (`TripJourneyRailComponent` + Subcomponents)
Decompose cleanly under `src/app/features/trip-details/components/trip-journey-rail/`:
- **`TripJourneyRailComponent`** (orchestrator, toolbar, `cdkDropListGroup` spanning all Days & Stop Ideas, `By Stop` vs `All Days` view, inline bottom Quick-Add Stop bar)
- **`JourneyStopChapterComponent`** (draggable Stop Chapter header, Hotel anchor pill, `- Nd +` day stepper, collapsible Ideas tray, nested Day cards, inline `RouteLeg` connector & editor)
- **`JourneyDayCardComponent`** (shared by `By Stop` and `All Days` views: day header, transfer Transit Card, pacing pill, `On map` toggle, draggable activities with intra-day travel hops, unified Quick-Add / Edit form)

Key behaviors inside the Journey Rail:
- **Stop Chapter Card (`By Stop` default):**
  - Numbered trip-color dot (`1`, `2`, …) highlighted when active on map; Stop Name (click focuses map at zoom 13); subtle subtitle showing Country/Region + activity count (never raw lat/lng).
  - **Derived stay pill & stepper:** Shows `Apr 10–14 · 4n` (dated) or `4 days` (undated) + inline `- [4d] +` stepper (`setStopDayCount`).
  - **Hotel / Stay Base-Camp row:** Shows `🏨 Park Hyatt Tokyo` (clickable to focus at zoom 15, with edit/clear) or compact `+ Set hotel / base` trigger (opens inline Photon lodging search or `📍 Pin on map`).
  - **Collapsible `Ideas (N)` Tray:** Connected `cdkDropList` (`{kind: 'ideas', stopId}`) so you can drag ideas directly onto any Day card or drag activities back into Ideas! Also supports inline `+ Add idea` quick search and a 1-tap `"Schedule → Day ▾"` menu on each idea for touch convenience.
  - **Nested Days + `+ Add day` footer button.**
- **Inline `RouteLeg` Connector & Editor (between Stop `i-1` and Stop `i`):**
  - Pill shows mode icon + carrier/mode + duration & distance (`🚆 Shinkansen · 1h 25m · 75 km` or `+ Add travel leg`).
  - Clicking toggles an inline glass **Leg Editor** right between the chapters: 6 mode pills (`Flight`, `Train`, `Drive`, `Ferry`, `Walk`, `None`), `Departure Time`, `Duration (min)`, `Carrier / Flight #`, `Notes`, and optional `Link Doc ▾` / `Link Expense ▾` selectors.
- **Day Card (`JourneyDayCardComponent`):**
  - Header: `Day 1 · Sat Apr 10` (or `Day 1` when undated), optional editable day subtitle, day pacing pill (`5.5h`), explicit **`On map` / `Show on map`** toggle pill (`activeItineraryDayId`), optional **`Sort by time`** icon button (shown only when 2+ timed activities are out of clock order), `+ Activity`, and `Remove day`.
  - **Transfer Transit Card** (rendered pinned at top of Day 1 of every overnight stop after the first): displays each leg in `transferLegs` (`Tokyo → Hakone · 🚆 Odakyu Romancecar · 09:00 · 1h 25m`, including any legs crossing intervening `0`-day pass-through stops), any linked booking doc pill (click opens lightbox preview!), and an `Edit leg` button opening the exact same Leg Editor!
  - **Activity Rows:** Drag handle, Time badge + duration tag (`09:00 · 2h`), Category icon badge, Title + notes, clickable **Venue Pin chip** (focuses map at zoom 14), optional **Doc chip** (opens lightbox preview or switches to `Docs` tab) and **Expense chip** (switches to `Budget` tab).
  - **Intra-Day Travel Hop Pill** between consecutive pinned activities (`🚶 14m · 1.1 km` / `🚗 18m · 8.4 km`), computed from `RoutingService` cache/fetch (for active day) with instant Haversine fallback; suppressed whenever consecutive activities are `> 40 km` apart.
  - **Unified Quick-Add / Edit Activity Form:**
    - **Primary Unified Input:** *"Search a place or type an activity..."* (`searchVenues` biased to `stop.stay ?? stop`). Picking a venue fills `place`, auto-fills empty `title`, and auto-sets `category` from `suggestedCategory`! Pressing `Enter` saves plain-text activity immediately.
    - **Compact Controls Row:** Category icon selector pills (`sight`, `food`, `lodging`, `transit`, `activity`, `note`), `Time` (`HH:MM`), `Duration` quick chips (`30m`, `1h`, `1.5h`, `2h`, `3h`), **`📍 Pin on map`** toggle, Notes input, and collapsible optional `Link Doc / Expense` chips (shown only when trip has documents or expenses!).
- **`All Days` View (*Design Call*):**
  - Renders the flat chronological sequence of `JourneyDayCardComponent`s, each showing a compact clickable Stop badge (`● 1 Tokyo`, clicking switches to `By Stop` and scrolls to that stop).
  - `0`-day pass-through stops appear as compact inline waypoint chips (`● 2 Nikko · Pass-through · [Edit leg]`) so they remain visible.
  - Stop-level management (drag-reordering stops, `- Nd +` day steppers, hotel editing, and `stop.ideas` trays) lives in `By Stop` view so `All Days` stays uncluttered; inline `RouteLeg` editors remain reachable from Transfer Day Transit Cards (`Edit leg`), and a subtle footer pill (`"View N saved ideas in By Stop"`) links back whenever any stop has ideas.
- **0-Stop Trips / `unassignedDays` (*Design Call*):**
  - When `trip.stops.length === 0`, renders an inviting empty-route banner (`"Search above, click the map, or add your first stop below"`), lists any `trip.unassignedDays` via `JourneyDayCardComponent` (allowing full activity planning before choosing destinations), and provides a **`+ Add day`** button (`addUnassignedDay`). Once the user adds their first Stop, `addStop` automatically adopts `trip.unassignedDays` into Stop #1.
- **Inline Bottom Quick-Add Stop Bar:**
  - Always visible below the last Stop Chapter: search box (*"+ Add next stop — search city or landmark..."*, `GeocodingService.searchAll`) + compact `- 2d +` days stepper + hint *"or click anywhere on the map"*.

### 6.4 Upgraded Map Rendering & Bidirectional Sync (`MapComponent`, `map-layers.ts`, `map-popups.ts`, `activity-map.utils.ts`)
- **New/Updated `MapComponent` inputs & outputs (safe defaults so `DashboardComponent` continues working cleanly):**
  - `inTripDetailMode = input<boolean>(false)`
  - `draftPin = input<{lat: number; lng: number; label?: string} | null>(null)`
  - `pinTargetingMode = input<boolean>(false)` (`cursor: crosshair`)
  - `stopMarkerSelect = output<string>()` (`stopId`)
  - `stopAddActivity = output<string>()` (`stopId`)
  - `activityMarkerSelect = output<{containerKind: 'day' | 'ideas'; containerId: string; activityId: string}>()`
- **Rich Map Markers & Connectors (`activity-map.utils.ts` + `styles.css`):**
  - **Stop Markers (`1`, `2`, …):** Numbered dots at `stop.lat/lng`, routes rendered using `trip.legs` (`flight` geodesic arc, `drive`/`walk` OSRM geometry, `train`/`ferry` smooth line).
  - **Hotel / Stay Markers:** Distinct compact hotel badge (`hotel` icon) at `stop.stay` whenever `stop.stay` is set (`> 0.05 km` from `stop`); serves as the **anchor origin** for that stop's hub-and-spoke lines and Day-Path start!
  - **Typed Activity Venue Pins:** Category-colored pins in overview mode; numbered sequence badges (`1`, `2`, `3`) with category border accent when their Day is active!
  - **Unscheduled Idea Pins:** Subtle dashed-outline diamond/ring markers for geocoded `stop.ideas` (dimmed when a Day Path is active).
  - **Street-Snapped Active Day Path:** Uses OSRM foot/drive coordinates via `RoutingService` for consecutive active-day stops (`<= 3 km` walk, `<= 120 km` drive), falling back immediately to straight segments while loading or offline.
  - **Pulsing Ghost Pin Marker (`.tripocarto-draft-pin`):** Rendered at `draftPin()` while active.
- **In-Trip Popups (`map-popups.ts`):**
  - When `inTripDetailMode` is `true`, `buildTripPopupHtml` replaces *"View Trip →"* with derived stay span, hotel name (if set), activity/idea counts, and two action buttons: **`View in Journey`** (`.js-focus-stop-in-rail`) and **`+ Activity`** (`.js-add-stop-activity`).
  - `buildActivityPopupHtml`: shows category badge, Day N + date + time + duration, place name, notes, and **`View in itinerary`** (`.js-jump-to-activity`) — works for both scheduled activities and Ideas!

### 6.5 Updated Modals & Downstream Consumers
- **`LocationFormModalComponent`** (Stop Details edit modal, opened via Stop Chapter `edit`):
  - Cartographer's Glass theme (`rounded-xl`, `#d95d39`), uses `GeocodingService.searchAll`.
  - Removes `arrivalDate`, `departureDate`, and `transportMode` fields (dates derive from `trip.startDate` + `stop.days`; transport lives on `RouteLeg`).
  - Adds an optional **Hotel / Base Camp (`stay`)** search/clear field right inside the modal!
  - Moves raw `Latitude` and `Longitude` inside a collapsed `<details>` disclosure (*"Coordinates & advanced"*).
- **`TripFormModalComponent`:**
  - Step 1: `name`, `description`, `status`, `color`, `budget`, **`startDate` (optional)**, and optional `endDate` (used only when 0 days are created; shows derived duration when editing an existing trip with days). Removes obsolete `shiftScheduleWithDates` checkbox (changing `startDate` automatically shifts all derived dates!).
  - Step 2 (new trip): initial stop search (`searchAll`) with inline **`- [Nd] +`** days stepper per stop (auto-distributing nights/days when `startDate` & `endDate` were entered in Step 1!) and optional starter packing preset. Removes redundant "Auto-generate itinerary days" checkbox because every initial stop directly owns its `days`!
- **Downstream `v3` Adaptations:**
  - `DashboardComponent` / `DashboardJourneysListComponent` / `DashboardCalendarComponent` / `TripWeatherCardComponent`: read `trip.stops` and `deriveTripSchedule(trip)` (`effectiveStartDate`, `effectiveEndDate`, `totalDays`).
  - `TripPrintSheetComponent`: prints Stops table (with derived dates, nights, hotel, incoming `RouteLeg` carrier/mode/distance) and Day-by-Day Itinerary (with Transfer Transit Cards, category labels, duration, venue, linked document ref, plus Unscheduled Ideas per stop if present).
  - `ics.utils.ts`: uses `deriveTripSchedule(trip)`; exports Trip Span, Stop Stays, **RouteLeg Transit VEVENTs** (with `departureTime` + `durationMinutes`), and **Activity VEVENTs using exact `durationMinutes`** (fallback 60 min).
  - `TripDetailsComponent`: clicking a linked Doc chip on an activity/leg opens `previewDoc` lightbox (if it has an attachment) or switches right drawer to `Docs`; clicking a linked Expense chip opens right drawer to `Budget`.

---

## 7. Enriched Bilingual `v3` Sample Trips (`src/app/core/utils/default-data.utils.ts`)

Both built-in demo trips (in both `en` and `zh-CN`) showcase all `v3` features immediately:

1. **`Japan Adventure` / `日本漫游计划` (`id: '2'`, `planned`, `startDate: '2027-04-10'`, 15 days / 14 nights):**
   - **5 Stops** (each with real city coordinates, pinned `stay` hotel, `days` with rich typed geocoded activities + durations, and `ideas` wishlist items):
     1. `s-tokyo` **Tokyo, Japan** (`4 days`: Apr 10–13; Hotel: *Shinjuku Granbell Hotel*; 3 saved ideas e.g., *Yanaka Ginza*, *Nezu Museum*, *Shimokitazawa*)
     2. `s-hakone` **Hakone, Japan** (`1 day`: Apr 14; Ryokan: *Gora Kadan*; 1 saved idea: *Hakone Venetian Glass Museum*)
     3. `s-kyoto` **Kyoto, Japan** (`4 days`: Apr 15–18; Hotel: *The Celestine Kyoto Gion*; 2 saved ideas: *Philosopher's Path*, *Kinkaku-ji*)
     4. `s-osaka` **Osaka, Japan** (`2 days`: Apr 19–20; Hotel: *Cross Hotel Osaka*; 2 saved ideas: *Shinsekai*, *Kuromon Market*)
     5. `s-kanazawa` **Kanazawa, Japan** (`4 days`: Apr 21–24; Hotel: *KUMU Kanazawa*; 1 saved idea: *21st Century Museum of Contemporary Art*)
   - **4 `RouteLeg`s:**
     - Tokyo → Hakone (`train`, `09:00`, `85 min`, *Odakyu Romancecar*)
     - Hakone → Kyoto (`train`, `10:30`, `140 min`, *Shinkansen Hikari*, linked to JR Pass `TripDocument`)
     - Kyoto → Osaka (`train`, `10:00`, `30 min`, *JR Special Rapid*)
     - Osaka → Kanazawa (`train`, `09:30`, `145 min`, *Thunderbird + Hokuriku Shinkansen*)
   - **~25 typed, duration-tagged, geocoded Activities** (`sight`, `food`, `activity`) plus starter `documents` (JR Rail Pass, teamLab Planets Booking) and `expenses` linked to activities/legs.

2. **`Euro Trip 2023` / `2023 欧洲之行` (`id: '1'`, `past`, `startDate: '2023-06-01'`, 14 days / 13 nights, 3 visited countries `GB`, `FR`, `IT`):**
   - **4 Stops** (each with pinned hotel `stay`, ordered `days`, typed geocoded activities + durations, and `ideas`):
     1. `s-london` **London, UK** (`3 days`, `GB`; Hotel: *Henrietta Hotel Covent Garden*; 2 ideas)
     2. `s-paris` **Paris, France** (`4 days`, `FR`; Hotel: *Hôtel Grand Powers*; 2 ideas)
     3. `s-florence` **Florence, Italy** (`3 days`, `IT`; Hotel: *Hotel Spadai*; 2 ideas)
     4. `s-rome` **Rome, Italy** (`4 days`, `IT`; Hotel: *Chapter Roma*; 2 ideas)
   - **3 `RouteLeg`s:**
     - London → Paris (`train`, `09:31`, `136 min`, *Eurostar 9014*, linked to Eurostar `TripDocument`)
     - Paris → Florence (`flight`, `10:15`, `105 min`, *Air France AF1066*)
     - Florence → Rome (`train`, `10:14`, `96 min`, *Frecciarossa 9527*)
   - **~20 typed, duration-tagged, geocoded Activities** plus starter `documents` (Eurostar Confirmation, Louvre Timed Ticket) & `expenses`.

---

## 8. Left to the Builder

The builder has discretion over:
- Exact internal subcomponent splits, signal state naming, and Tailwind spacing/animation polish within the Cartographer's Glass palette.
- Exact Material Icons chosen per `ActivityCategory` and `TransportMode`.
- Debounce timings (`300–350ms`), keyboard shortcuts (`Escape` to dismiss popovers/Ghost Pin/targeting mode, `Enter` to submit quick-add), and i18n key naming (with strict parity between `en.ts` and `zh-CN.ts`).
- Updating all unit test specs (`*.spec.ts`) to match the `v3` schema and verifying zero lint/test/build errors (`npm run lint`, `npx ng test --watch=false`, `npm run build`).
