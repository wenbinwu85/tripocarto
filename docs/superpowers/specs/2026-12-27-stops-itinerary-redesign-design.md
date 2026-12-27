# Tripocarto — Stops & Itinerary UX Redesign Specification

**Date:** 2026-12-27
**Status:** Ready for Approval
**Scope:** Trip Details workspace layout, Map-First quick-plotting canvas, Unified Stop-to-Day Journey Rail, Nights-driven Stop ↔ Day synchronization, Geocoding enhancements, Trip Creation Wizard Step 2 polish, and enriched bilingual sample trips.

---

## 1. Intent & Why

In the current Tripocarto implementation, **Route Stops** (`TripRouteTimelineComponent` in the left dossier rail) and **Day-by-Day Activities** (`TripItineraryTabComponent` inside a collapsed right drawer) live in two disconnected UI silos:

- On desktop, stops and activities sit on opposite edges of the screen with one-way highlighting; on mobile (`< 1024px`), they cannot be seen together at all.
- Adding or editing stops forces a full modal (`LocationFormModalComponent`) that exposes raw latitude/longitude inputs, does not chain stay dates from previous stops, does not reverse-geocode map clicks, and buries leg transport mode inside Stop B's edit form.
- Adding activities forces users to navigate two ambiguous location inputs ("Link stop" dropdown + "Pin exact venue" search), resets `locationId` to blank even when the day falls within a stop's stay dates (breaking city-biased venue search), and never auto-fills title or infers the nearest stop from a picked venue.
- Clicking the map always hijacks the user into the "Add Location to Trip" stop modal, even when actively planning a day's itinerary.
- Built-in sample trips have empty itineraries and undated stops, so users never see Tripocarto's existing hub-and-spoke connectors and chronological day-path rendering out of the box.

This redesign unifies **Stops → Legs → Days → Activities** into a single connected planning model where the **Map** is a live quick-plotting canvas and the **Left Rail** is a cohesive, stop-anchored Journey Planner.

---

## 2. Goals, Non-Goals, Anti-Goals & Constraints

### Goals
1. **Unified Stop-to-Day Journey Rail (Approach A):** Merge Route Stops and Day-by-Day Itinerary into one left-hand workspace with `By Stop` (default chapter view) and `All Days` (chronological view) modes, while moving secondary dossier metadata (`Stats`, `Weather`, `Notes`, `Export/Print`) cleanly into a left-rail `Overview` view and keeping `Packing`, `Budget`, `Docs`, `Links`, `Photos` in the collapsed right 5-tab utility dock.
2. **Map-First Quick-Plotter Canvas (Approach C):** Add a top-center Floating Map Search Bar and an interactive Ghost-Pin workflow on map click / search selection so users can plot either a **Route Stop** or a **Day Activity** directly on the map without modal interruptions.
3. **Nights-Driven Stop ↔ Day Sync + Flexible `stopId` Fallback (Model #1):** Chain stop stay dates automatically via inline nights steppers, auto-sync missing itinerary days, surface overlap days as `Stop A → Stop B` transfer days, and support undated stops/days cleanly via an optional `stopId` on `ItineraryDay`.
4. **Unified Activity Quick-Add & Auto-Linking:** Replace dual "Link stop + Pin venue" controls with one smart "Place or Activity" quick-add input that auto-inherits the day's stop, biases venue search to that stop's coordinates, sets Title + Venue Pin + Stop Link in one pick, auto-infers nearest stop (within `80 km`), and provides a `Pin on map` targeting mode.
5. **Enriched Bilingual Sample Trips:** Upgrade both built-in sample trips (`Euro Trip 2023` / `2023 欧洲之行` and `Japan Adventure` / `日本漫游计划`) with realistic multi-stop routes, chained stay dates, varied transport modes, and geocoded daily activities in both `en` and `zh-CN`.

### Non-Goals
- No backend persistence, authentication, or paid Maps/Places APIs (remain 100% client-side using MapLibre GL JS v6, OpenFreeMap, Open-Meteo, Komoot Photon, and OSRM).
- No redesign of the Dashboard Atlas view, Bucket Lists feature, or the internals of Packing, Budget, Documents, Links, and Photos tabs.
- No breaking changes to `tripocarto:v2` localStorage key partitioning, JSON export/import format, `.ics` export, or Print/PDF Dossier.

### Anti-Goals
- Breaking existing saved trips or JSON imports where stops have no dates or itinerary days lack `stopId`.
- Overlapping or cramped floating HUD panels on laptop (`1280px`) or mobile (`< 1024px`) viewports.
- Exposing raw Latitude/Longitude inputs in primary quick-add flows.
- Silently reverting a user's manual drag-and-drop activity order when they edit an activity's title, notes, or venue (or reload the page).

### Technical Constraints
- Angular 22 standalone components, `ChangeDetectionStrategy.OnPush`, Signals (`signal`, `computed`, `effect`, `input`, `output`), `@if`/`@for`/`@switch`.
- Tailwind CSS v4 + Cartographer's Glass visual system (`hud-glass`, `Fraunces` serif, `Plus Jakarta Sans`, `JetBrains Mono`, terracotta `#d95d39`, warm parchment `#f3f0ea`, dark-mode compatibility via `styles.css`).
- Strict bilingual parity across `src/app/core/i18n/en.ts` and `src/app/core/i18n/zh-CN.ts` (`TranslationKey`).
- Touch-first ergonomics (`min-h-10` / `min-h-11` targets on coarse pointers, `cdkDragStartDelay: {touch: 80, mouse: 0}`).
- SSR safety (`isPlatformBrowser` guards around DOM, `window`, `localStorage`, and MapLibre).

---

## 3. Approaches Considered

| Approach | Summary | Tradeoff | Decision |
|---|---|---|---|
| **A. Unified Stop-to-Day Journey Rail** | Merge Stops and Itinerary into one left-hand Stop → Leg → Day → Activity hierarchy; keep 5 utility tabs in right dock. | Largest Trip Details layout restructure, but eliminates the left/right split on both desktop and mobile and gives the map more room. | **Selected (merged with C)** |
| **B. Synchronized Two-Pane Studio** | Keep left Stops rail + right 6-tab drawer, open Itinerary by default, wire bidirectional selection/filtering. | Smaller layout diff, but Stops and Activities stay split on opposite sides of desktop and remain mutually exclusive on mobile. | Rejected |
| **C. Map-First Quick-Plotter Canvas** | Add a floating top-center Map Search Bar and reverse-geocoded Ghost Pin (`+ Route Stop` / `+ Add to Day N`) directly over the map. | Best spatial authoring feel, but relies on graceful fallback when reverse geocoding is offline and still needs a strong list rail for keyboard editing. | **Selected (merged with A)** |

**Chosen Architecture:** **Map-First Quick-Plotter Canvas (C) + Unified Stop-to-Day Journey Rail (A)** backed by **Model #1 (Nights-driven sync + flexible `stopId` fallback)**.

---

## 4. Data Model & Domain Logic (100% Backward-Compatible)

### 4.1 Model Extension (`src/app/core/models/trip.model.ts`)
- Add optional `stopId?: string` to `ItineraryDay`:
  ```ts
  export interface ItineraryDay {
    id: string;
    date: string; // YYYY-MM-DD
    stopId?: string; // Explicit chapter assignment for undated stops / manual placement
    activities: ItineraryActivity[];
  }
  ```
- Existing fields on `Location` (`arrivalDate`, `departureDate`, `transportMode`, `countryCode`, `countryName`, `order`) and `ItineraryActivity` (`time`, `title`, `description`, `locationId`, `placeName`, `lat`, `lng`) remain unchanged.

### 4.2 Persistence, Revival & Cleanup
- **`src/app/core/utils/trip-reviver.utils.ts`**:
  - `reviveItinerary`: preserve trimmed non-empty `stopId`.
  - `reviveActivities`: **remove** the unconditional `.sort(compareActivitiesByTime)` call on load so saved manual drag-and-drop order survives page reloads.
- **`src/app/core/utils/trip-domain.utils.ts`**:
  - `cloneTripAsCopy`: remap `day.stopId` through `locationIdMap` alongside `act.locationId`.
- **`src/app/core/services/trip.service.ts`**:
  - `removeLocation`: in addition to clearing `act.locationId === locationId`, also clear `day.stopId === locationId` on every itinerary day (inside the existing Undo snapshot).

### 4.3 Stop ↔ Day Resolution (`src/app/core/utils/journey-structure.utils.ts`)
Create a pure, unit-tested utility module `journey-structure.utils.ts` that derives the structured journey view from any `Trip`:

1. **Per-day stop resolution (`resolveDayStopContext(day, sortedLocations)`):**
   - **Rule 1 — Date-range match (primary when stops have dates):** Find all `Location`s in route `order` where `loc.arrivalDate` is set and `isDateInTripRange(dayDate, loc.arrivalDate, loc.departureDate)` is `true`.
     - **1 match (`loc`):** `kind = 'stay'`, `chapterStopId = loc.id`, `primaryStop = loc`, `matchedStops = [loc]`.
     - **2+ matches:**
       - If consecutive stops `fromStop` (departing on `day.date`) and `toStop` (arriving on `day.date`) overlap on this handoff date: `kind = 'transfer'`, `fromStop`, `toStop`, `transportMode = toStop.transportMode`, `chapterStopId = toStop.id`, `primaryStop = toStop`, `matchedStops = allMatched`.
       - *Design Call (Chapter placement for transfer days):* In `By Stop` view, a transfer day renders **once** as the **first day of the destination stop (`toStop`) chapter** (where the traveler sleeps that night) with a prominent `Stop A → Stop B · [Transport]` banner, avoiding duplicate day cards while Stop A's header still shows its full `Apr 10–14 · 4 nights` span.
       - For arbitrary multi-stop date overlaps, assign `chapterStopId` to the latest-arriving matched stop in route order while keeping all matched stops in `matchedStops` (so all highlight on the map).
   - **Rule 2 — Explicit `day.stopId` fallback:** If no stop date range matches `day.date`, check if `day.stopId` matches an existing `Location`. If so: `kind = 'assigned'`, `chapterStopId = loc.id`, `primaryStop = loc`, `matchedStops = [loc]`.
   - **Rule 3 — Unassigned:** Otherwise `kind = 'unassigned'`, `chapterStopId = null`, `primaryStop = null`, `matchedStops = []`. These days render cleanly in an **Unassigned Days** section at the bottom of `By Stop` view with a 1-click `"Assign to stop ▾"` picker.

2. **Default Stop for New Activity on a Day (`resolveDefaultStopForDay(day, sortedLocations)`):**
   1. `resolveDayStopContext(day, sortedLocations).primaryStop`
   2. Last activity's `locationId` in `day.activities` (if valid)
   3. If `sortedLocations.length === 1`, that single stop
   4. Otherwise `undefined`.

3. **Nearest Stop Inference for Geocoded Venues (`findNearestStop(coords, sortedLocations, maxKm = 80)`):**
   - Uses `haversineDistanceKm`. When a user adds a geocoded activity (via Map Search, Ghost Pin, or Activity Quick-Add) and has no manually chosen `locationId`, automatically links to the nearest stop within `80 km`. If `> 80 km` (or trip has 0 stops), leaves `locationId` unset and offers a subtle non-blocking action chip/toast to optionally add it as a route stop.
   - *Design Call (Quick-Add `stopTouched` rule):* In Activity Quick-Add, track whether the user has manually changed the pre-selected `Stop: ▾` override pill (`stopTouched`). If `stopTouched` is `false` and the user picks a geocoded venue (e.g., *Shinjuku Station* on a `Tokyo → Hakone` transfer day), nearest-stop inference within `80 km` updates the linked stop to the closer route stop (`Tokyo`). Once the user explicitly picks a stop in the pill (`stopTouched = true`), their manual choice always wins.

### 4.4 Nights-Driven Sync & Activity Mutations (`TripService`)
Add/update the following methods in `src/app/core/services/trip.service.ts`:

- **`addLocation` return value:** Return the newly created `Location | undefined` (backward-compatible for callers ignoring the return value) so the UI can immediately expand, focus, and scroll to the new Stop Chapter.
- **Smart Date Chaining helper (`suggestNewStopDates(trip, nights = 2)`):**
  - If the last stop has a `departureDate`, set `arrivalDate = lastStop.departureDate`.
  - Else if `trip.locations.length === 0` and `trip.startDate` is set, set `arrivalDate = trip.startDate`.
  - Else leave `arrivalDate`/`departureDate` undefined (undated trip).
  - When `arrivalDate` is resolved: if `trip.endDate` exists and `remainingNights >= 0`, default `nights` to `Math.min(defaultNights, remainingNights)` (or `defaultNights` if `arrivalDate` is already at/past `trip.endDate`, extending stay cleanly); `departureDate = shiftDateString(arrivalDate, nights)`.
- **`setStopNights(tripId, locationId, nights)`:**
  - Clamp `nights` to integer `0..31` (`0` = pass-through / day-trip stop where `departureDate = arrivalDate`).
  - Push a single atomic Undo snapshot before mutating.
  - Before mutating dates, classify each existing `ItineraryDay` via `resolveDayStopContext(day, sortedLocations)` to capture its pre-mutation `chapterStopId`.
  - Resolve `arrivalDate`: keep stop's existing `arrivalDate`; if missing, derive from previous stop's `departureDate`, else `trip.startDate`, else today's local `YYYY-MM-DD`.
  - Compute `newDeparture = shiftDateString(arrivalDate, nights)` and `delta = differenceInCalendarDays(newDeparture, oldDeparture)` (when `oldDeparture` existed).
  - **Downstream stop cascade:** Identify `cascadedStopIds` — starting from the next stop in `order`, while a stop's `arrivalDate` seamlessly chained off the prior stop's previous `departureDate` (i.e. `next.arrivalDate === priorOldDeparture`), shift both `arrivalDate` and `departureDate` by `delta` (preserving its night count) and add it to `cascadedStopIds`.
  - **Downstream itinerary day shift (User Decision):** For every existing `ItineraryDay` whose pre-mutation `chapterStopId` is in `cascadedStopIds` (including transfer days, whose `chapterStopId` is `toStop.id`, so they stay attached to their destination stop), shift `day.date` by `delta`.
  - **Non-destructive collision handling on shrink (`delta < 0`):** If shifting a cascaded day `D` to `targetDate` collides with an existing non-cascaded day `E` at `targetDate`:
    - If `E.activities.length === 0`, replace empty `E` with `D`.
    - Else if `D.activities.length === 0`, keep `E` and drop empty `D`.
    - Else (both have activities), append `D.activities` after `E.activities` into `targetDate` so no activity is ever lost (the entire ripple is reversible via the single atomic Undo snapshot).
  - **Trip date sync & missing day creation:** Extend `trip.endDate` if the latest stop `departureDate` now exceeds it (and if `trip.startDate` was unset and derived, set `trip.startDate` and `trip.endDate`). Ensure every calendar date across each affected stop's `arrivalDate..departureDate` (capped at 31 newly generated days per call) has an `ItineraryDay` entry sorted chronologically, clearing stale `stopId` on newly date-covered days. Never delete non-empty days.
- **`addDayToStop(tripId, stopId): ItineraryDay | null`:**
  - If stop has `arrivalDate`/`departureDate`: increment its nights by `+1` via `setStopNights` logic and return the newly created `ItineraryDay` for the new `departureDate` (or next date if `nights` was `0`).
  - If stop is undated: pick next sequential date (`lastItineraryDay.date + 1`, else `trip.startDate`, else today's local `YYYY-MM-DD`), create `ItineraryDay` with `stopId`, and return it.
- **`assignDayToStop(tripId, dayId, stopId: string | undefined)`:**
  - Updates `day.stopId` on the target day (used for undated stops and unassigned days).
- **`addLocation` with optional auto-day sync (`syncDays?: boolean`):**
  - When adding a stop with `arrivalDate`/`departureDate` and `syncDays: true`, create any missing `ItineraryDay` entries within that stay range (capped at 31 days).
- **Activity Time-Sort & Cross-Day Drag Fixes:**
  - `addItineraryActivity`: insert in chronological order via `compareActivitiesByTime` **only when `newActivity.time` is non-empty**; append untimed activities to the end of `day.activities` so existing manual ordering is preserved.
  - `updateItineraryActivity`: re-sort via `compareActivitiesByTime` **only when the trimmed `time` value actually changed**; editing title, notes, stop link, or venue keeps manual drag order intact.
  - `reorderItineraryActivities`: when moving an activity from `sourceDay` to `targetDay`, if the activity has **no venue coordinates** (`lat === undefined`) and its `locationId` was either empty or matched `sourceDay`'s resolved primary stop, update `locationId` to `targetDay`'s resolved primary stop (if any). Activities with explicit venue coordinates keep their real geographic stop link.
  - *Design Call (Reordering stops via drag-and-drop):* `reorderLocations` continues updating stop `order` without auto-mutating custom stay dates, avoiding accidental date destruction if a user experiments with route order.

---

## 5. Geocoding Enhancements (`src/app/core/services/geocoding.service.ts`)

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
     kind?: 'city' | 'venue'; // Optional badge hint in search dropdowns
   }
   ```
2. **Add `reverseGeocode(lat: number, lng: number): Observable<GeocodingResult | null>`:**
   - Calls `https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}` with `HTTP_TIMEOUT_MS` (`10_000`).
   - Maps the first valid GeoJSON feature into `GeocodingResult` (using `name || street || city`, `city/state/country`, `countrycode`).
   - Fails gracefully to `of(null)` when offline or empty (Ghost Pin card falls back cleanly to an editable `"Pinned spot"` / `"标记地点"` placeholder + coordinates).
3. **Add `searchAll(query: string, bias?: {lat: number; lng: number}): Observable<GeocodingResult[]>`:**
   - Queries a raw Komoot Photon helper (extracted from `searchVenues`, without its internal Open-Meteo fallback) and Open-Meteo (`searchPlaces`) in parallel via `forkJoin` (each catching errors to `[]`), tags results accurately as `'venue'` vs `'city'`, merges & deduplicates entries within `0.1 km` (preferring richer Photon metadata or city matches when exact), and returns up to `6` results. (`searchVenues` keeps its existing Open-Meteo fallback for venue-only callers.)
   - Powers both the **Top-Center Floating Map Search Bar** and the **Inline Stop Quick-Add** (fixing the current bug where `LocationFormModalComponent` promises *"Search city or landmark..."* while only calling city-only Open-Meteo search!).

---

## 6. UI/UX & Component Architecture

### 6.1 Desktop & Mobile Spatial Layout (`TripDetailsComponent`)

```text
Desktop (>= 1024px):
┌─ Left Rail (400px, z-20) ──────┐  ┌─ Floating Map Search (z-30) ──────────┐  ┌─ Right Dock (z-40) ─┐
│ [← Atlas] Trip Title     [•••][◀] │  │ 🔍 Search city, landmark, or venue…   │  │ [🧳][💰][📄][🔗][🖼][⤢]│
│ Apr 10–24 · 15d · Planned      │  └───────────────────────────────────────┘  └─────────────────────┘
│ [ Journey | Overview ]         │  ┌─ Draft Ghost-Pin Card (when active) ──┐
│ [By Stop|All Days] [Pins] [+Day]│  │ 📍 Senso-ji Temple ✎   35.71, 139.80  │
│                                │  │ [+ Route Stop (-2n+)] [+ Day 1 ▾] [×] │
│ ● 1 Tokyo, Japan   Apr10–14 4n │  └───────────────────────────────────────┘
│ │  ▸ Day 1 · Sat Apr 10  [Map] │
│ │    09:00 Senso-ji   📍       │             Interactive MapLibre Canvas
│ │    [+ Place or activity… 📍] │       (Routes, Stop Dots, Spokes / Day Chain,
│ ├── 🚆 Train · 75 km (click) ──┤        Pulsing Ghost Pin Marker when active)
│ ● 2 Hakone, Japan  Apr14–15 1n │
│ │  ▸ Day 5 · Tokyo → Hakone 🚆 │
│ [+ Search & add next stop…   ] │          [ Telemetry Pill ]      [Basemap] [+/-]
├────────────────────────────────┤
│ [ EN | 🌙 | 🔔 | ⚙ ]           │
└────────────────────────────────┘
```

- **Left Floating Rail (`TripDetailsComponent`):**
  - Widened slightly from `380px` to `400px` on `lg` for comfortable nested Day cards without feeling tight.
  - **Compact Fixed Header:** `← Atlas` link, Trip Name, status dot, compact date-range label, overflow menu button (`•••` containing `Edit Trip`, `Duplicate`, `Export .ics`, `Print / PDF`, `Delete Trip` with inline confirm), mobile **`Map`** quick-toggle pill (`lg:hidden`), and collapse button (`◀`).
  - **2-Segment Rail Switch:** `Journey` (default) | `Overview`.
    - **`Journey`**: renders the new **`TripJourneyRailComponent`** (stops, legs, days, activities).
    - **`Overview`**: renders Trip Description, 4-Cell Mono Stats Strip (`Stops`, `Days`, `Photos`, `Links`), Export `.ics` & Print/PDF buttons, `TripWeatherCardComponent`, and Markdown Notes section.
    - *Design Call (Compact Weather in Journey):* Keep `TripWeatherCardComponent` in `Overview` (preventing extra API calls on every stop card), and link from Overview or stop map popups so the Journey Rail remains fast, focused, and scannable.
  - **Fixed Bottom Bar (User Decision):** Houses `<app-header-actions menuPlacement="top-start" />` (language, theme, upcoming trips bell, settings/backup, offline badge) cleanly separated by `border-t border-slate-900/8 bg-[#f3f0ea]/50 px-3.5 py-2`.
    - *Design Call (`HeaderActionsComponent` upward popovers):* Add an optional `menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end')` input (default `'bottom-end'` preserves Dashboard & expanded right drawer behavior). When `'top-start'`, the Notifications and Settings/Data popovers open **upward and rightward** (`bottom-full left-0 mb-2.5`). Ensure the Left Rail `<aside>` does not clip upward-opening footer popovers (apply rounded/overflow clipping only to the top bar and scrollable body, not the footer wrapper).
- **Right Floating Utility Dock (5 Tabs):**
  - Remove `'itinerary'` from `tabDefinitions`, leaving 5 tabs: `Packing`, `Budget`, `Docs`, `Links`, `Photos` in a 5-column tab bar (`grid-cols-5`).
  - Remove `<app-header-actions />` from the **collapsed** dock pill so the collapsed dock contains ONLY the **5 utility tab icons + expand button** (`~224px` wide, `~240px` from the right edge including `right-4`). Keep `<app-header-actions />` inside the expanded drawer header as well so settings remain reachable even when the left rail is collapsed.
  - Stays collapsed (`isTabsExpanded = false`) by default so the map canvas stays unobstructed while planning.
- **Dynamic `mapFitPadding` (`TripDetailsComponent`):**
  - Desktop (`>= 1024px`):
    - `leftPadding = isDossierCollapsed() ? 60 : 440`
    - `topPadding = 92` (clears the floating Map Search Bar)
    - `rightPadding = isTabsExpanded() ? Math.min(480, width - 456) + 72 : 60`
    - `bottomPadding = 132`
  - Mobile (`< 1024px`): `{topLeft: [32, 92], bottomRight: [32, draftPin() ? 220 : 96]}`.
- **Mobile (`< 1024px`) Flow:**
  - Opening a trip shows the Unified Journey Rail with a clear **`Map`** pill button in the top header; tapping `Map` collapses the rail into the compact top-left pill and reveals the full-bleed map + Floating Map Search Bar.
  - Tapping any Stop focus button, Venue pin chip, or **`📍 Pin on map`** automatically collapses the rail so the user immediately sees/taps the map, with a 1-tap trip pill to return to the Journey Rail.
  - When a Ghost Pin is active on mobile, `TripDraftPinCardComponent` renders as a bottom floating sheet above safe-area-inset-bottom, temporarily hiding the bottom 5-tab utility dock to avoid overlap.

### 6.2 Floating Map Search Bar & Ghost-Pin Authoring
Create two focused components under `src/app/features/trip-details/components/`:

1. **`TripMapSearchBarComponent`:**
   - Floating `hud-glass` search pill positioned top-center in the open map zone:
     - Desktop (`>= 1024px`, right drawer closed): centered cleanly in `lg:left-[432px] lg:right-[256px]` (`max-w-md w-full`), giving generous room at both `1024px` (`~336px`) and `1280px` (`~592px`).
     - Desktop (`1024px–1279px` when BOTH left rail and expanded right drawer are open, leaving narrow center space): collapse gracefully to a circular `🔍` icon toggle that expands into the search input popover on click, preventing any HUD overlap.
     - Left rail collapsed / `xl+` widths expand into the full search pill accordingly.
   - Searches via `GeocodingService.searchAll(query, bias)` where `bias` uses the active day's primary stop, else active focused stop, else map center.
   - Results show icon (`location_city` for `'city'`, `place` for `'venue'`), bold name, subtle region/country subtitle.
   - Selecting a result emits `(placeSelected)` → flies the map to `{lat, lng, zoom: kind === 'city' ? 12 : 15}` and activates `draftPin` with the result's metadata already populated (no extra reverse-geocode request needed).
   - **Targeting Banner:** When `pinTargetDay` is active (user clicked `📍 Pin on map` inside a day's activity form), displays a terracotta status pill: *"Click map or search to pin venue for Day N · Sat Apr 10 [Cancel]"*. Clicking the map or selecting a search result immediately fills that activity's `placeName`/`lat`/`lng` (and `title` if empty) and exits targeting mode!

2. **`TripDraftPinCardComponent`:**
   - Appears whenever `draftPin()` is non-null (from either direct map click or Map Search Bar selection) while a matching pulsing terracotta **Ghost Pin** marker sits on the MapLibre canvas at `[lng, lat]`.
   - Contents:
     - Editable place name input (shows subtle loading indicator while `reverseGeocode` is in flight; falls back cleanly to `"Pinned spot"` if offline) + muted coordinate tag (`35.715, 139.797`) + close `×` button (`Escape` dismisses).
     - **Two clear action blocks (side-by-side on desktop, stacked compactly on mobile):**
       1. **`+ Route Stop`**: inline `- [N]n +` nights stepper (prefilled using `suggestNewStopDates`, or toggleable to undated) + primary button **`Add Stop`** → calls `tripService.addLocation(..., { syncDays: true })`, clears draft pin, expands/scrolls to the new Stop Chapter, and focuses it.
       2. **`+ Activity`**: compact Day `<select>` (defaults to `activeItineraryDayId()`, else the day matching nearest stop, else first day, or `"New Day 1"` if trip has 0 days) + optional time input (`HH:MM`) + button **`Add to Day`** → creates Day 1 if needed, adds the geocoded activity (inheriting day stop or nearest stop within `80 km`), activates that day so the Day Path renders immediately, clears draft pin, and shows an Undo-able or confirmation toast!

### 6.3 Unified Journey Rail (`TripJourneyRailComponent`)
Replaces the separated `TripRouteTimelineComponent` + `TripItineraryTabComponent` inside `TripDetailsComponent` (decomposed cleanly into focused child components if helpful, e.g., `TripJourneyRailComponent` + `JourneyDayCardComponent` so each file stays concise and maintainable):

- **Rail Toolbar:**
  - Segmented toggle: **`By Stop`** (default) | **`All Days`**.
  - **`Venue pins`** toggle pill (showing active map mode: `Spokes` vs `Day path`) when `geocodedActivityCount() > 0`.
  - **`Generate Xd`** pill when `missingItineraryDayCount() > 0`.
  - **`+ Day`** quick button (opens compact inline date input; pre-suggests next date after last itinerary day or `trip.startDate`).
- **Stop Chapter Card (in `By Stop` view):**
  - Wrapped in `cdkDropList` / `cdkDrag` (`[cdkDragStartDelay]="{touch: 80, mouse: 0}"`) for route stop reordering via drag handle.
  - **Header:**
    - Numbered trip-color badge (`1`, `2`, …) with active highlight ring when `highlightedStopIds()` includes this stop.
    - Stop Name (clickable to focus map at zoom 13) + subtle subtitle showing **Country / Region** (or activity count `"4 activities"`, NOT raw lat/lng!).
    - **Stay & Nights Control:**
      - If dated: shows compact range (`Apr 10–14`) + inline `- 4n +` stepper buttons (`setStopNights`).
      - If undated: shows compact `+ Set nights` chip (clicking sets default `2n` chained from prior stop / `trip.startDate` and syncs days!).
    - Collapse/expand chevron (all chapters expanded by default for trips with `<= 4` stops; or expandable individually), `Edit` button (opens streamlined `LocationFormModalComponent`), and `Delete` button.
  - **Nested Days Container:**
    - Renders all days whose `chapterStopId === loc.id` using `JourneyDayCardComponent`.
    - Empty state inside a stop with 0 days: subtle prompt with **`+ Add day to [Stop]`** and **`+ Quick activity`** (which auto-creates a day for that stop).
    - Footer action: **`+ Add day`** (`addDayToStop(trip.id, loc.id)`).
- **Inline Leg Connector Pill (between Stop `i-1` and Stop `i`):**
  - Displays current transport icon + label (or `"Add travel mode"`) + OSRM/Haversine leg metric (`370 km` or `2h 15m · 180 km`).
  - Clicking toggles an inline 6-chip horizontal picker (`Flight`, `Train`, `Drive`, `Ferry`, `Walk`, `None`) directly between the two Stop Chapters — 1 click updates `loc.transportMode` immediately!
- **Day Card (`JourneyDayCardComponent`, shared by both `By Stop` and `All Days` views):**
  - **Header:**
    - Day label (`Day 1 · Sat Apr 10`), plus:
      - On transfer days: prominent **`Tokyo → Kyoto · 🚆`** pill.
      - In `All Days` view (or unassigned days): stop pill (`📍 Tokyo` or `"Assign stop ▾"` selector).
    - Explicit interactive **`On map` / `Show on map`** toggle pill button (`map` icon, terracotta active state) to toggle `activeItineraryDayId` — making the chronological Day Path immediately discoverable!
    - **`+ Activity`** pill button and **`Remove day`** icon button.
  - **Activities List (`cdkDropList` connected across all days via outer `cdkDropListGroup`):**
    - Drag handle, Time badge (`09:00` or `--:--`), Activity Title + optional description.
    - Clickable **Venue Pin pill** (teal tint, `pin_drop` icon) that focuses the map at zoom 14.
    - Linked Stop pill is shown **only** when the activity's `locationId` differs from its enclosing Stop Chapter (in `By Stop` view) or always in `All Days` view — eliminating redundant clutter.
    - Edit (`edit`) & Delete (`delete`) actions.
  - **Unified Quick-Add / Edit Activity Form:**
    - **Row 1 (Primary Unified Input):** *"Search a place or type an activity..."* (`searchVenues` biased to the day's resolved stop coordinates!).
      - Typing + pressing `Enter` saves a plain-text activity (auto-linked to the day's stop).
      - Picking a search suggestion immediately populates `placeName`, `lat`, `lng`, **and auto-fills `title` with `result.name` if title is empty** (or sets both in one unified field!), plus auto-inherits the day's stop (or nearest stop within `80 km`).
      - Once a venue is pinned, shows a crisp removable teal Venue chip above/below the title input so the user can freely customize the activity title (e.g., *"Sunset at Senso-ji Temple"*) while keeping the venue pin!
    - **Row 2 (Compact Secondary Controls):**
      - Time input (`type="time"`), compact Notes input, **`📍 Pin on map`** button (enters map targeting mode for this day), and a small **`Stop: Tokyo ▾`** override pill (pre-selected automatically, collapsed visually to a subtle chip/select).
    - **Row 3:** `Cancel` and `Save` buttons.
- **Inline Bottom Quick-Add Stop Bar:**
  - Always visible at the bottom of `By Stop` view: search box (*"+ Add next stop — search city or landmark..."*) using `GeocodingService.searchAll`, plus compact nights stepper (`2n`) and subtle hint *"or click anywhere on the map"*. Selecting a result adds the stop immediately with chained dates + synced days!

### 6.4 Bidirectional Map Sync (`MapComponent` & `map-popups.ts`)
- Add optional inputs/outputs on `MapComponent` (all safe defaults so `DashboardComponent` is unaffected):
  - `inTripDetailMode = input<boolean>(false)`
  - `draftPin = input<{lat: number; lng: number; label?: string} | null>(null)`
  - `pinTargetingMode = input<boolean>(false)` (applies `cursor: crosshair` to map canvas)
  - `stopMarkerSelect = output<string>()` (`locationId`)
  - `stopAddActivity = output<string>()` (`locationId`)
  - `activityMarkerSelect = output<{dayId: string; activityId: string}>()`
- **Ghost Pin Marker:** Rendered via MapLibre `Marker` with custom pulsing terracotta ring CSS (`.tripocarto-draft-pin`) whenever `draftPin()` is non-null; cleanly removed when `draftPin()` resets to `null`.
- **Upgraded In-Trip Popups (`map-popups.ts`):**
  - When `inTripDetailMode` is `true`, `buildTripPopupHtml` replaces the redundant *"View Trip →"* link with stop stay dates, activity count, and two inline action buttons bound safely via class selectors (matching existing `.js-view-trip-link` pattern):
    - `.js-focus-stop-in-rail` → **`View in Journey`** (emits `stopMarkerSelect(loc.id)` → opens left rail to `Journey`, expands Stop Chapter, scrolls it into view)
    - `.js-add-stop-activity` → **`+ Activity`** (emits `stopAddActivity(loc.id)` → opens Quick-Add on that stop's first day, creating one if needed)
  - `buildActivityPopupHtml`: adds `.js-jump-to-activity` (**`View in itinerary`**) emitting `activityMarkerSelect({dayId, activityId})` → opens left rail to `Journey`, activates that day, scrolls to and briefly highlights the activity row.
  - Dynamic map telemetry hint: switches cleanly between `"Click map to plot stop or activity"` (normal) and `"Click map to pin venue for Day N"` (targeting mode).

### 6.5 Streamlined `LocationFormModalComponent` & `TripFormModalComponent` Step 2
- **`LocationFormModalComponent`** (retained solely for editing full stop details via the Stop Chapter's `edit` button):
  - Update input/focus styling from legacy `border-slate-300 / focus:ring-blue-500` to Cartographer's Glass (`rounded-xl border-slate-900/15 focus:border-[#d95d39] focus:ring-[#d95d39]/20`).
  - Switch search box to `GeocodingService.searchAll` so landmarks & venues work as advertised.
  - Move `Latitude` and `Longitude` inputs inside a collapsed `<details>` / toggle disclosure (*"Coordinates & advanced"*), displaying a compact read-only coordinate badge when collapsed.
  - Hide `Arrival Transport` dropdown when editing Stop #1 (`order === 0`).
  - *Design Call (Manual date override):* Saving changed `arrivalDate`/`departureDate` in `LocationFormModalComponent` remains a single-stop override via `updateLocation` (no automatic downstream cascading), preserving an escape hatch for intentional date gaps, sleeper trains, or manual overlaps. Users who want chained shifting use the inline `- [N]n +` nights stepper on the Stop Chapter.
- **`TripFormModalComponent` Step 2:**
  - When `startDate` and `endDate` are filled in Step 1 and the user adds `initialStops` in Step 2, attach an inline nights stepper per stop (auto-splitting trip nights sensibly as stops are added, editable inline) and chain `arrivalDate`/`departureDate` on creation — so newly created trips open immediately with populated Stop Chapters!

---

## 7. Enriched Built-In Sample Trips (`src/app/core/utils/default-data.utils.ts`)

Both built-in demo trips (in both `en` and `zh-CN`) will be enriched with multi-stop routes, chained stay dates, varied transport modes, and realistic geocoded activities (`lat`, `lng`, `placeName`, `locationId`) while preserving existing IDs and test invariants (`Japan Adventure` keeps `id: '2'`, `startDate: '2027-04-10'`, `endDate: '2027-04-24'`, `l4` Tokyo, `l5` Kyoto; `Euro Trip 2023` keeps `id: '1'`, `status: 'past'`, countries `GB`/`FR`/`IT` so `totalCountriesVisited()` remains `3`, `l1` London, `l2` Paris, `l3` Rome):

1. **`Japan Adventure` / `日本漫游计划` (`2027-04-10` → `2027-04-24`, planned):**
   - **5 Stops (chained stay dates):**
     1. `l4` Tokyo (`2027-04-10` → `2027-04-14`, 4n)
     2. `l6` Hakone (`2027-04-14` → `2027-04-15`, 1n, `train`)
     3. `l5` Kyoto (`2027-04-15` → `2027-04-19`, 4n, `train`)
     4. `l7` Osaka (`2027-04-19` → `2027-04-21`, 2n, `train`)
     5. `l8` Kanazawa (`2027-04-21` → `2027-04-24`, 3n, `train`)
   - **Rich Itinerary Days & Geocoded Activities** (~22–26 realistic timed activities across key stay & transfer days, e.g., Senso-ji Temple, Tsukiji Outer Market, Shibuya Sky, Meiji Jingu, teamLab Planets, Hakone Open-Air Museum, Lake Ashi Torii Gate, Fushimi Inari Taisha, Kiyomizu-dera, Arashiyama Bamboo Grove, Nishiki Market, Osaka Castle, Dotonbori, Kenroku-en Garden, Higashi Chaya District), showcasing hub-and-spoke lines, numbered Day Paths, and `Stop A → Stop B` transfer days immediately on first load.

2. **`Euro Trip 2023` / `2023 欧洲之行` (`2023-06-01` → `2023-06-14`, past):**
   - **4 Stops (chained stay dates, 3 visited countries GB/FR/IT):**
     1. `l1` London (`2023-06-01` → `2023-06-04`, 3n, `GB`)
     2. `l2` Paris (`2023-06-04` → `2023-06-08`, 4n, `FR`, `train` — Eurostar)
     3. `l9` Florence (`2023-06-08` → `2023-06-11`, 3n, `IT`, `flight`)
     4. `l3` Rome (`2023-06-11` → `2023-06-14`, 3n, `IT`, `train`)
   - **Rich Itinerary Days & Geocoded Activities** (~18–22 realistic timed activities across stay & transfer days, e.g., Tower of London, Borough Market, British Museum, Eiffel Tower, Louvre Museum, Montmartre / Sacré-Cœur, Musée d'Orsay, Uffizi Gallery, Ponte Vecchio, Duomo di Firenze, Colosseum, Vatican Museums, Trevi Fountain, Trastevere).

### Existing Test Impacts to Account For
- `src/app/core/services/trip.service.spec.ts` (`persists, updates, clears, and duplicates itinerary activity venue coordinates`, ~L710): assumes Trip `'2'` starts with an empty itinerary — update that spec to run against a freshly created test trip.
- `src/app/features/trip-details/trip-details.component.spec.ts`: update selectors/assertions to reflect that the Unified Journey Rail renders stops and itinerary days directly in the left rail (without toggling `activeTab('itinerary')` on the right drawer), and add tests covering Ghost Pin, nights sync, and Stop ↔ Day interaction.

---

## 8. Left to the Builder

The builder has discretion over:
- Internal component decomposition of the Unified Journey Rail (e.g., splitting `JourneyDayCardComponent` and/or `JourneyStopChapterComponent` for clean readability and `OnPush` change detection).
- Exact Tailwind spacing, icon selection from Material Icons, micro-animation timing, and smooth scroll-into-view behavior (`scrollIntoView({behavior: 'smooth', block: 'nearest'})`).
- Debounce timings (`300–350ms`), keyboard shortcuts (`Escape` to dismiss Ghost Pin / targeting mode, `Enter` to submit quick-add), and exact i18n key naming (with strict parity between `en.ts` and `zh-CN.ts`).
- Whether `TripRouteTimelineComponent` and `TripItineraryTabComponent` are cleanly retired and replaced or adapted in place, provided dead code is removed and all tests/lint/build pass (`npm run lint`, `npx ng test --watch=false`, `npm run build`).
