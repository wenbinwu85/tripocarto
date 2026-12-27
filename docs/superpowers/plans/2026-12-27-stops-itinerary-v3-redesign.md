# Tripocarto `v3` Stops & Itinerary Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Tripocarto's stops and itinerary experience on a clean `tripocarto:v3` sequence-first schema with a Map-First Quick-Plotter Canvas, Unified Stop-to-Day Journey Rail (with per-stop Ideas tray, hotel base-camp anchors, first-class `RouteLeg`s, typed duration-aware activities, intra-day OSRM routing, and Doc/Expense links), left-rail bottom `HeaderActions`, and enriched bilingual sample trips.

**Architecture:** Clean breaking upgrade to `tripocarto:v3` where `Trip.stops` owns ordered `days` and `ideas`, `Trip.legs` owns inter-stop `RouteLeg`s, and `deriveTripSchedule(trip)` computes all calendar dates, nights, transfer days, and leg chains purely from optional `trip.startDate`. UI splits cleanly into three map-first surfaces (`TripMapSearchBarComponent`, `TripDraftPinCardComponent`, and `TripJourneyRailComponent` + subcomponents) orchestrated by `TripDetailsComponent` alongside a compact 5-tab right utility dock.

**Tech Stack:** Angular 22 (standalone, `OnPush`, Signals, `@angular/cdk/drag-drop`, `@angular/material/icon`), Tailwind CSS v4 (Cartographer's Glass palette), MapLibre GL JS v6, OpenFreeMap, Open-Meteo, Komoot Photon, OSRM, date-fns v4, Vitest 5 (`@angular/build:unit-test`), ESLint 10.

**Spec:** `docs/superpowers/specs/2026-12-27-stops-itinerary-redesign-design.md`

## Global Constraints

- Clean `tripocarto:v3` cutover: no `v2 -> v3` localStorage migration or legacy JSON import shims; ignore `tripocarto:v2:*` keys cleanly.
- Angular 22 standalone components with `ChangeDetectionStrategy.OnPush`, Signals (`signal`, `computed`, `effect`, `input`, `output`), `@if`/`@for`/`@switch`.
- Tailwind CSS v4 + Cartographer's Glass visual system (`hud-glass`, `Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#d95d39`, `#f3f0ea`, dark mode overrides in `src/styles.css`).
- Strict bilingual parity across `src/app/core/i18n/en.ts` and `src/app/core/i18n/zh-CN.ts` (`TranslationKey`).
- Touch-first ergonomics: `min-h-10` / `min-h-11` targets on coarse pointers, `[cdkDragStartDelay]="{touch: 80, mouse: 0}"`.
- SSR safety: guard all `window`, `document`, `localStorage`, and MapLibre calls behind `isPlatformBrowser`.
- Keep component styles lean (use Tailwind utility classes + global CSS in `src/styles.css`) to stay within `angular.json` budgets (`initial <= 550kB warn / 1MB error`, `anyComponentStyle <= 4kB warn / 8kB error`).
- Do not expose raw Latitude/Longitude inputs in primary quick-add flows (only behind collapsible disclosure in `LocationFormModalComponent`).
- Never discard activities when shrinking/deleting stop days: rescue activities into `stop.ideas` under a single atomic Undo snapshot.
- Never clobber manual drag-and-drop activity order on reload or non-time edits.
- Bootstrap prerequisite: if `node_modules/` is absent, run `npm ci` once before running `ng test`, `ng lint`, or `ng build`.

## Review Focus

1. **0-stop trip (`unassignedDays`) transitioning to Stop #1:** Adding an activity on a brand-new 0-stop trip creates `unassignedDays[0]`; subsequently adding the first Stop via `addStop` must adopt `unassignedDays` into `stops[0].days`, preserve its activities, and clear `unassignedDays`. *(Tested in Tasks 4 & 8)*
2. **Trailing and intermediate `0`-day pass-through stops:** `Tokyo (4d) → Hakone (0d) → Kyoto (4d) → Nikko (0d)` starting `2027-04-10` must derive `totalDays = 8`, `totalNights = 7`, `sum(stop.nights) = 7`, `effectiveEndDate = '2027-04-17'`, `Nikko` clamped to `'2027-04-17'`, and Kyoto's `transferLegs` containing both `[Tokyo→Hakone, Hakone→Kyoto]` across schedule derivation, ICS export, and Print Sheet. *(Tested in Tasks 4 & 5)*
3. **Manual drag order preserved across timed insertion, non-time edits, Ideas parking, and storage reload:** A day ordered `[09:00 A, untimed Coffee, 11:00 B]` must keep `Coffee` in place after editing `A`'s title/venue or reviving from `v3` storage; inserting `10:00 Mid` must place it before `11:00 B` without pushing `Coffee` to the end; moving `09:00 A` into `stop.ideas` must preserve `time` and `durationMinutes`. *(Tested in Task 4)*
4. **Offline Photon failures & dangling Doc/Expense cleanup:** When Photon returns HTTP error/empty results, `reverseGeocode` returns `null` (Ghost Pin falls back to editable `"Pinned spot"` and still commits Stop/Idea/Activity) and `searchAll` still returns Open-Meteo cities; deleting a linked `TripDocument` or `Expense` clears `documentId`/`expenseId` across `legs`, `stops[].days[].activities`, `stops[].ideas`, and `unassignedDays` (restored on Undo). *(Tested in Tasks 1, 4, & 7)*
5. **Upward footer popovers & responsive HUD non-overlap:** `HeaderActionsComponent` with `menuPlacement="top-start"` opens menus upward (`bottom-full left-0 mb-2.5`) inside an unclipped rail footer; at desktop `1100px` with both left rail and expanded right drawer open, `TripMapSearchBarComponent` collapses to its circular `🔍` toggle; on mobile (`390px`) with an active `draftPin`, the bottom 5-tab utility dock hides so it never overlaps the Draft Pin sheet. *(Tested in Tasks 2, 3, & 9)*

---

## File Structure

### Core Layer (`src/app/core/`)
- Modify `src/app/core/models/trip.model.ts`: Replace `Location`/`ItineraryDay` with `v3` `ActivityCategory`, `GeoPoint`, `ItineraryActivity`, `StopDay`, `TripStop`, `RouteLeg`, `Trip`.
- Create `src/app/core/utils/trip-schedule.utils.ts` + `.spec.ts`: Pure `deriveTripSchedule(trip)`, `findNearestStop(coords, stops, maxKm)`, `hasOutOfOrderTimedActivities(activities)`, `formatDurationMinutes(minutes)` helpers.
- Modify `src/app/core/utils/trip-reviver.utils.ts`: `v3` revival (`stops`, `days`, `ideas`, `legs`, `stay`, `unassignedDays`), preserve activity array order on load.
- Modify `src/app/core/utils/trip-domain.utils.ts`: `v3` `cloneTripAsCopy` (fresh IDs + remap `legs`, `documentId`, `expenseId`); remove `shiftTripDates` and `normalizeActivityCoordinates`.
- Modify `src/app/core/utils/geo.utils.ts` + `.spec.ts`: Accept `{lat: number; lng: number}[]` in `calculateRouteDistanceKm` (in array order).
- Modify `src/app/core/utils/country.utils.ts` + `.spec.ts`: Accept `Pick<TripStop, 'name' | 'countryCode' | 'countryName'>`.
- Modify `src/app/core/utils/ics.utils.ts` + `.spec.ts`: Use `deriveTripSchedule(trip)`; export Stop Stays, `RouteLeg` Transit VEVENTs, and Activity VEVENTs using exact `durationMinutes`.
- Modify `src/app/core/utils/activity-map.utils.ts` + `.spec.ts`: Collect typed `ActivityPinItem`s (scheduled + ideas), `HotelPinItem`s (`stop.stay`), overview spokes (with Transfer Day origin-city matching), and active Day-Path segments (accepting optional OSRM geometry map).
- Modify `src/app/core/utils/default-data.utils.ts`: Enriched `v3` bilingual (`en` + `zh-CN`) `Japan Adventure` (5 stops, hotels, 4 legs, ~25 activities, ideas, docs/expenses) and `Euro Trip 2023` (4 stops, hotels, 3 legs, ~20 activities, ideas, docs/expenses).
- Modify `src/app/core/services/geocoding.service.ts` + create `.spec.ts`: Add `kind`, `suggestedCategory`, `reverseGeocode(lat, lng)`, `searchAll(query, bias)` via extracted raw Photon helper.
- Modify `src/app/core/services/trip-storage.service.ts` + `.spec.ts`: Bump to `tripocarto:v3:*` (`schemaVersion: 3`).
- Modify `src/app/core/services/trip.service.ts` + `.spec.ts`: Full `v3` mutations (`addStop`, `updateStop`, `removeStop`, `reorderStops`, `setStopDayCount`, `addDayToStop`, `addUnassignedDay`, `removeDay`, `updateDayTitle`, `upsertRouteLeg`, `addActivity`, `updateActivity`, `sortDayActivitiesByTime`, `removeActivity`, `moveActivity`, dangling Doc/Expense cleanup, `v3` `exportData`/`promoteBucketItemToTrip`).
- Modify `src/app/core/i18n/en.ts` & `src/app/core/i18n/zh-CN.ts`: Complete bilingual keys for all `v3` controls, categories, Journey Rail, Map Search Bar, Ghost Pin Card, Leg Editor, and toasts.

### Shared Layer (`src/app/shared/`)
- Modify `src/app/shared/components/header-actions/header-actions.component.ts` + `.html` + create `.spec.ts`: Add `menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end')`.
- Modify `src/app/shared/components/trip-form-modal/trip-form-modal.component.ts` + `.html` + `.spec.ts`: `v3` Step 1 (optional `startDate`, derived duration, remove `shiftScheduleWithDates`) and Step 2 (`searchAll` initial stops with `- Nd +` day steppers).
- Modify `src/app/shared/components/map/map.types.ts`, `map-layers.ts`, `map-popups.ts`, `map.component.ts`, `map.component.html`, `map.component.spec.ts` + `src/styles.css`: `v3` stops/legs rendering, hotel pins, typed activity pins, idea pins, OSRM street-snapped active Day Path, Ghost Pin marker (`.tripocarto-draft-pin`), `inTripDetailMode` popups & bidirectional outputs.

### Features Layer (`src/app/features/`)
- Modify `src/app/features/dashboard/dashboard.component.ts`, `dashboard-journeys-list.component.ts`, `dashboard-calendar.component.ts`: Read `trip.stops` and `deriveTripSchedule(trip)`.
- Modify `src/app/features/trip-details/components/trip-weather-card/trip-weather-card.component.ts`: Accept `stops: TripStop[]` and use derived dates.
- Modify `src/app/features/trip-details/components/trip-budget-tab/trip-budget-tab.component.ts`: Use `deriveTripSchedule(trip).totalDays` for per-day spend.
- Modify `src/app/features/trip-details/components/trip-print-sheet/trip-print-sheet.component.ts` + `.html` + `.spec.ts`: Render `v3` stops, hotels, legs, transfer cards, categories, durations, doc refs, and stop ideas.
- Modify `src/app/features/trip-details/components/location-form-modal/location-form-modal.component.ts`: Streamlined Stop Details editor (Cartographer's Glass theme, `searchAll`, optional Hotel/Base `stay` field, Lat/Lng behind `<details>`, remove dates/transport).
- Create `src/app/features/trip-details/components/trip-map-search-bar/trip-map-search-bar.component.ts` + `.spec.ts`: Top-center floating Map Search Bar + pin-targeting banner + compact `🔍` collapse mode.
- Create `src/app/features/trip-details/components/trip-draft-pin-card/trip-draft-pin-card.component.ts` + `.spec.ts`: Ghost-Pin Action Card (`+ Route Stop`, `+ Ideas`, `+ Activity`, contextual `Set as Hotel`).
- Create `src/app/features/trip-details/components/trip-journey-rail/journey-day-card.component.ts` + `.html`: Reusable Day Card (transfer transit cards, pacing pill, `On map`, `Sort by time`, intra-day travel hops, draggable activities, unified Quick-Add/Edit form).
- Create `src/app/features/trip-details/components/trip-journey-rail/journey-stop-chapter.component.ts` + `.html`: Draggable Stop Chapter (derived stay pill, `- Nd +` stepper, hotel anchor editor, collapsible `Ideas` tray, nested Day cards, inline `RouteLeg` connector & editor).
- Create `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.ts` + `.html` + `.spec.ts`: Unified Journey Rail (`By Stop` & `All Days` views, 0-stop `unassignedDays` UX, inline bottom Quick-Add Stop bar).
- Modify `src/app/features/trip-details/trip-details.component.ts` + `.html` + `.spec.ts`: Full `v3` workspace integration (left rail `Journey | Overview` + unclipped bottom `HeaderActions`, top-center search & Ghost Pin, compact 5-tab right utility dock, bidirectional map/rail sync, mobile Map↔Journey flow).
- Delete `src/app/features/trip-details/components/trip-route-timeline/` and `src/app/features/trip-details/components/trip-itinerary-tab/`.

---

## Tasks

### Task 1: `GeocodingService` Enhancements (`reverseGeocode`, `searchAll`, `suggestedCategory`)

**Files:**
- Modify: `src/app/core/services/geocoding.service.ts`
- Create: `src/app/core/services/geocoding.service.spec.ts`

**Interfaces:**
- Consumes: `ActivityCategory` (define inline string union `'sight' | 'food' | 'lodging' | 'transit' | 'activity' | 'note'` or import from `trip.model.ts` once Task 4 lands — export `GeocodedActivityCategory` or add `ActivityCategory` to `trip.model.ts` right here in Task 1 so zero churn occurs!)
- Produces:
  - `ActivityCategory` exported from `src/app/core/models/trip.model.ts`
  - `GeocodingResult` extended with `kind?: 'city' | 'venue'` and `suggestedCategory?: ActivityCategory`
  - `GeocodingService.reverseGeocode(lat: number, lng: number): Observable<GeocodingResult | null>`
  - `GeocodingService.searchAll(query: string, bias?: {lat: number; lng: number}): Observable<GeocodingResult[]>`

- [ ] **Step 1: Ensure dependencies are installed**

Run: `test -d node_modules || npm ci`
Expected: Exit code `0`, `node_modules/` present.

- [ ] **Step 2: Export `ActivityCategory` in `src/app/core/models/trip.model.ts` and write failing `geocoding.service.spec.ts`**

Add `export type ActivityCategory = 'sight' | 'food' | 'lodging' | 'transit' | 'activity' | 'note';` to `src/app/core/models/trip.model.ts`.

Create `src/app/core/services/geocoding.service.spec.ts` covering:
- `maps Photon osm_key/osm_value to suggestedCategory` (`amenity=restaurant` → `'food'`, `tourism=hotel` → `'lodging'`, `tourism=museum` → `'sight'`, `railway=station` → `'transit'`, unknown → `'activity'`)
- `reverseGeocode returns mapped GeocodingResult and falls back to null on HTTP error or empty features`
- `searchAll runs raw Photon and Open-Meteo in parallel, tags venue vs city, deduplicates within 0.1 km, caps at 6 results, and still returns Open-Meteo cities when Photon fails`

- [ ] **Step 3: Run spec to verify failure**

Run: `npx ng test --watch=false --include src/app/core/services/geocoding.service.spec.ts`
Expected: FAIL (`reverseGeocode` / `searchAll` not defined).

- [ ] **Step 4: Implement `reverseGeocode`, `searchAll`, and Photon category mapping in `src/app/core/services/geocoding.service.ts`**

Extract private `searchPhotonRaw(query: string, bias?: {lat: number; lng: number}): Observable<GeocodingResult[]>` reading `properties.osm_key` and `properties.osm_value` to set `kind` (`'city'` when `osm_value` is `city | town | village`, else `'venue'`) and `suggestedCategory` per Spec §5.1. Implement `reverseGeocode` hitting `https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}` (`timeout(10_000)`, `catchError(() => of(null))`, fallback name `name || street || city`). Implement `searchAll` using `forkJoin([this.searchPhotonRaw(trimmed, bias), this.searchPlaces(trimmed)])`, tagging Open-Meteo results `kind: 'city'`, deduplicating pairs within `0.1 km` via `haversineDistanceKm`, and slicing to `6`. Keep `searchVenues` delegating to `searchPhotonRaw` with Open-Meteo fallback.

- [ ] **Step 5: Run tests and verify pass**

Run: `npx ng test --watch=false`
Expected: PASS (all existing specs + new `geocoding.service.spec.ts`).

- [ ] **Step 6: Commit**

```bash
git add src/app/core/models/trip.model.ts src/app/core/services/geocoding.service.ts src/app/core/services/geocoding.service.spec.ts
git commit -m "feat(geocoding): add reverseGeocode, searchAll, and OSM category inference"
```

---

### Task 2: `HeaderActionsComponent` Upward Popover Placement (`menuPlacement`)

**Files:**
- Modify: `src/app/shared/components/header-actions/header-actions.component.ts`
- Modify: `src/app/shared/components/header-actions/header-actions.component.html`
- Create: `src/app/shared/components/header-actions/header-actions.component.spec.ts`

**Interfaces:**
- Consumes: Existing `HeaderActionsComponent` services
- Produces: `HeaderActionsComponent.menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end')`

- [ ] **Step 1: Write failing test in `header-actions.component.spec.ts`**

Test:
- Default `menuPlacement()` (`'bottom-end'`) renders Notifications and Profile/Settings popover menus with `top-full right-0 mt-2.5`.
- Setting `menuPlacement` input to `'top-start'` renders both open popover menus with `bottom-full left-0 mb-2.5` (and without `top-full`).

- [ ] **Step 2: Run spec to verify failure**

Run: `npx ng test --watch=false --include src/app/shared/components/header-actions/header-actions.component.spec.ts`
Expected: FAIL (`menuPlacement` input does not exist).

- [ ] **Step 3: Implement `menuPlacement` input and computed popover positioning class**

In `header-actions.component.ts`, add:
- `readonly menuPlacement = input<'bottom-end' | 'top-start'>('bottom-end');`
- `protected readonly popoverPositionClass = computed(() => this.menuPlacement() === 'top-start' ? 'bottom-full left-0 mb-2.5' : 'top-full right-0 mt-2.5');`

Apply `[class]="popoverPositionClass()"` (alongside base classes) on both `[role="menu"]` containers in `header-actions.component.html` (lines 67 and 150).

- [ ] **Step 4: Run full test suite**

Run: `npx ng test --watch=false`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/shared/components/header-actions/
git commit -m "feat(header-actions): support top-start upward popover placement"
```

---

### Task 3: Bilingual `v3` i18n Keys & `TripMapSearchBarComponent`

**Files:**
- Modify: `src/app/core/i18n/en.ts`
- Modify: `src/app/core/i18n/zh-CN.ts`
- Create: `src/app/features/trip-details/components/trip-map-search-bar/trip-map-search-bar.component.ts`
- Create: `src/app/features/trip-details/components/trip-map-search-bar/trip-map-search-bar.component.spec.ts`

**Interfaces:**
- Consumes: `GeocodingService.searchAll`, `GeocodingResult`, `I18nService`
- Produces:
  - Complete bilingual `v3` translation keys in `en.ts` and `zh-CN.ts` (categories `activityCat.*`, Journey Rail `journey.*`, Leg Editor `leg.*`, Map Search `mapSearch.*`, Draft Pin `draftPin.*`, Hotel stay `stay.*`, Ideas `ideas.*`, updated toasts)
  - `TripMapSearchBarComponent` (`selector: 'app-trip-map-search-bar'`):
    - Inputs: `biasCoord = input<{lat: number; lng: number} | null>(null)`, `compact = input<boolean>(false)`, `pinTargetingLabel = input<string | null>(null)`
    - Outputs: `placeSelected = output<GeocodingResult>()`, `cancelTargeting = output<void>()`

- [ ] **Step 1: Add all `v3` translation keys to `en.ts` and `zh-CN.ts`**

Add strictly matched English and Simplified Chinese keys for:
- `activityCat.sight`, `food`, `lodging`, `transit`, `activity`, `note`
- `details.railJourney`, `details.railOverview`, `details.viewMap`, `details.moreActionsAria`
- `journey.viewByStop`, `journey.viewAllDays`, `journey.dayNumber`, `journey.daysCount`, `journey.nightsShort`, `journey.addStopPlaceholder`, `journey.orClickMapHint`, `journey.addDay`, `journey.emptyRoutePrompt`, `journey.showOnMap`, `journey.onMap`, `journey.sortByTime`, `journey.plannedTime`, `journey.passThrough`, `journey.viewSavedIdeas`, `journey.quickAddPlaceholder`, `journey.pinOnMap`, `journey.durationCustom`, `journey.linkDoc`, `journey.linkExpense`, `journey.daySubtitlePlaceholder`, `journey.confirmDeleteDay`
- `ideas.heading`, `ideas.addPlaceholder`, `ideas.empty`, `ideas.scheduleTo`, `ideas.movedToast`
- `stay.setHotel`, `stay.hotelPlaceholder`, `stay.clearHotel`, `stay.pinHotelOnMap`, `stay.setAsHotel`
- `leg.addTravelLeg`, `leg.editLeg`, `leg.departureTime`, `leg.durationMin`, `leg.carrierPlaceholder`, `leg.notesPlaceholder`, `leg.transferTitle`
- `mapSearch.placeholder`, `mapSearch.openSearchAria`, `mapSearch.clearAria`, `mapSearch.noResults`, `mapSearch.targetingVenue`, `mapSearch.targetingHotel`
- `draftPin.pinnedSpot`, `draftPin.nameAria`, `draftPin.addStop`, `draftPin.addToIdeas`, `draftPin.addToDay`, `draftPin.newDayOne`, `draftPin.resolvingPlace`, `draftPin.dismissAria`
- `map.clickToPlot`, `map.viewInJourney`, `map.addActivityHere`, `map.viewInItinerary`, `map.ideaBadge`, `map.hotelBadge`, `toast.setStartDateForIcs`

Verify `i18n.service.spec.ts` passes (enforces strict `en.ts` ↔ `zh-CN.ts` key parity).

- [ ] **Step 2: Write failing `trip-map-search-bar.component.spec.ts`**

Test:
- Debounced input (`>= 2` chars) calls `geocodingService.searchAll(query, biasCoord)` and renders results with kind icon (`location_city` vs `place`).
- Clicking a result emits `placeSelected(result)` and clears the dropdown.
- When `compact` is `true`, renders a circular `🔍` toggle button; clicking it expands the search input popover; `Escape` collapses it.
- When `pinTargetingLabel` is non-null, renders the terracotta targeting status banner with a Cancel button that emits `cancelTargeting`.

- [ ] **Step 3: Run spec to verify failure**

Run: `npx ng test --watch=false --include src/app/features/trip-details/components/trip-map-search-bar/trip-map-search-bar.component.spec.ts`
Expected: FAIL.

- [ ] **Step 4: Implement `TripMapSearchBarComponent`**

Standalone `OnPush` component using Cartographer's Glass (`hud-glass`, `rounded-full` search bar / `rounded-2xl` dropdown, `#d95d39` focus & targeting banner, `host` `Escape` handler, RxJS `Subject` + `debounceTime(300)` + `distinctUntilChanged()` + `switchMap` + `takeUntilDestroyed()`).

- [ ] **Step 5: Run full test suite**

Run: `npx ng test --watch=false`
Expected: PASS (including `i18n.service.spec.ts` and `trip-map-search-bar.component.spec.ts`).

- [ ] **Step 6: Commit**

```bash
git add src/app/core/i18n/ src/app/features/trip-details/components/trip-map-search-bar/
git commit -m "feat(map-search): add v3 i18n keys and TripMapSearchBarComponent"
```

---

### Task 4: `v3` Core Data Model, Pure Schedule Derivation, Storage `v3`, Reviver/Domain/Core Utils, Enriched Demo Trips, and `TripService` `v3`

> **Cutover Note:** This task flips `Trip` from `locations/itinerary` to `stops/legs/unassignedDays` (`v3`). Downstream UI files in `dashboard/`, `shared/`, and `trip-details/` are updated in Tasks 5–9, so verify this task using `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/core/'` (must report **0 errors** in `src/app/core/`), and run full `npx ng test --watch=false` as soon as Task 9 completes the cutover (or after Tasks 5–6+9).

**Files:**
- Modify: `src/app/core/models/trip.model.ts`
- Create: `src/app/core/utils/trip-schedule.utils.ts`
- Create: `src/app/core/utils/trip-schedule.utils.spec.ts`
- Modify: `src/app/core/utils/trip-reviver.utils.ts`
- Modify: `src/app/core/utils/trip-domain.utils.ts`
- Modify: `src/app/core/utils/geo.utils.ts` & `geo.utils.spec.ts`
- Modify: `src/app/core/utils/country.utils.ts` & `country.utils.spec.ts`
- Modify: `src/app/core/utils/ics.utils.ts` & `ics.utils.spec.ts`
- Modify: `src/app/core/utils/activity-map.utils.ts` & `activity-map.utils.spec.ts`
- Modify: `src/app/core/utils/default-data.utils.ts`
- Modify: `src/app/core/services/trip-storage.service.ts` & `trip-storage.service.spec.ts`
- Modify: `src/app/core/services/trip.service.ts` & `trip.service.spec.ts`

**Interfaces:**
- Consumes: `date.utils.ts`, `geo.utils.ts`, `sanitize.utils.ts`, `MediaStorageService`, `ToastService`, `I18nService`
- Produces:
  - `src/app/core/models/trip.model.ts`: `ActivityCategory`, `GeoPoint`, `ItineraryActivity`, `StopDay`, `TripStop`, `RouteLeg`, `Trip`, `ActivityContainer = {kind: 'day'; dayId: string} | {kind: 'ideas'; stopId: string}`
  - `src/app/core/utils/trip-schedule.utils.ts`:
    - `DerivedDaySchedule`, `DerivedStopSchedule`, `DerivedTripSchedule`
    - `deriveTripSchedule(trip: Trip): DerivedTripSchedule`
    - `findNearestStop(coords: {lat: number; lng: number}, stops: readonly TripStop[], maxKm?: number): TripStop | null`
    - `hasOutOfOrderTimedActivities(activities: readonly ItineraryActivity[]): boolean`
    - `formatDurationMinutes(minutes: number, isZh?: boolean): string`
  - `src/app/core/utils/activity-map.utils.ts`:
    - `ActivityPinItem` (supports `containerKind: 'day' | 'ideas'`, `containerId`, `category`, `anchorCoord`), `HotelPinItem`, `ActivityConnectorFeatureCollection`
    - `collectTripActivityPins(trip: Trip): ActivityPinItem[]`
    - `collectTripHotelPins(trip: Trip): HotelPinItem[]`
    - `buildActivityConnectorGeoJson(trip: Trip, activeDayId: string | null, segmentGeometries?: Map<string, [number, number][]>): ActivityConnectorFeatureCollection`
  - `src/app/core/services/trip-storage.service.ts`: `V3_KEY_PREFIX`, `V3_META_KEY`, `V3_BUCKETS_KEY`, `V3_TRIP_KEY_PREFIX` (`schemaVersion: 3`)
  - `src/app/core/services/trip.service.ts`: `addStop`, `updateStop`, `removeStop`, `reorderStops`, `setStopDayCount`, `addDayToStop`, `addUnassignedDay`, `removeDay`, `updateDayTitle`, `upsertRouteLeg`, `addActivity`, `updateActivity`, `sortDayActivitiesByTime`, `removeActivity`, `moveActivity`, `removeTripDocument` (clears dangling `documentId`), `removeTripExpense` (clears dangling `expenseId`), `exportData` (`version: 3`), `promoteBucketItemToTrip` (`v3` `TripStop` with 2 starter days)

- [ ] **Step 1: Replace `trip.model.ts` with `v3` interfaces**

Implement exact interfaces from Spec §4.1 (`ActivityCategory`, `GeoPoint`, `ItineraryActivity`, `StopDay`, `TripStop`, `RouteLeg`, `Trip`, `ActivityContainer`). Remove `Location` and `ItineraryDay`.

- [ ] **Step 2: Write `trip-schedule.utils.ts` and `trip-schedule.utils.spec.ts`**

Implement `deriveTripSchedule(trip)`, `findNearestStop`, `hasOutOfOrderTimedActivities`, `formatDurationMinutes` per Spec §4.2 (including `lastOvernightStopIdx`, `incomingLegChain`, clamped `0`-day pass-through dates, `anchorCoord = stop.stay ?? stop`, `plannedMinutes`, and 0-stop `unassignedDays`).

Pin these exact tests in `trip-schedule.utils.spec.ts`:
- `derives sequential dates, nights, transfer days, and anchorCoord for multi-stop dated trip`
- `derives day numbers without dates for undated trips`
- `handles trailing and intermediate 0-day pass-through stops with clamped dates and rolled-up incomingLegChain` *(Review Focus #2: `Tokyo (4d) → Hakone (0d) → Kyoto (4d) → Nikko (0d)` starting `2027-04-10` → `totalDays: 8`, `totalNights: 7`, `sum(nights) === 7`, `effectiveEndDate: '2027-04-17'`, Nikko date `'2027-04-17'`, Kyoto `transferLegs` has both legs)*
- `derives unassignedDays when stops is empty`
- `findNearestStop uses stay anchor when present and enforces maxKm`

- [ ] **Step 3: Update `geo.utils.ts`, `country.utils.ts`, `trip-reviver.utils.ts`, `trip-domain.utils.ts`, and `TripStorageService` (`v3`)**

- `geo.utils.ts`: `calculateRouteDistanceKm(points: readonly {lat: number; lng: number}[])` sums consecutive Haversine distances in array order; update `geo.utils.spec.ts`.
- `country.utils.ts`: `resolveCountryIsoCode(loc: {name: string; countryCode?: string; countryName?: string})`; update `country.utils.spec.ts`.
- `trip-reviver.utils.ts`: Revive `TripStop`, `StopDay`, `RouteLeg` (pruning legs referencing missing stops), `ItineraryActivity` (`category` default `'activity'`, positive integer `durationMinutes`, valid `GeoPoint` `place`, `documentId`, `expenseId`), `unassignedDays`. **Do NOT sort activities by time inside `reviveActivities`.** Export `compareActivitiesByTime` for opt-in `sortDayActivitiesByTime`. Update `parseTripImportPayload` for `v3` trips (`Array.isArray(raw['stops'])`).
- `trip-domain.utils.ts`: Update `cloneTripAsCopy` to generate fresh IDs and remap `RouteLeg.fromStopId/toStopId`, `documentId`, and `expenseId` across stops/days/ideas/legs/unassignedDays. Remove `shiftTripDates` and `normalizeActivityCoordinates`.
- `trip-storage.service.ts`: Switch keys to `tripocarto:v3:*` and `schemaVersion: 3`; update `trip-storage.service.spec.ts` including a test verifying manual activity array order survives save + reload *(Review Focus #3)*.

- [ ] **Step 4: Update `ics.utils.ts` and `activity-map.utils.ts` (+ specs)**

- `ics.utils.ts`: Use `deriveTripSchedule(trip)`. When `!schedule.effectiveStartDate`, `countTripCalendarEvents` returns `0`. Export Trip Span, Stop Stays (`arrivalDate..departureDate`, `GEO` from `anchorCoord`), `RouteLeg` Transit VEVENTs (using `transferLegs` with `departureTime` + `durationMinutes`, or all-day on transfer day), and Activity VEVENTs using exact `act.durationMinutes ?? 60`. Update `ics.utils.spec.ts` including exact duration end times and `0`-day pass-through rolled-up `RouteLeg` VEVENTs *(Review Focus #2)*.
- `activity-map.utils.ts`:
  - `collectTripHotelPins(trip)`: returns `HotelPinItem[]` for stops where `stop.stay` is `> 0.05 km` from `stop`.
  - `collectTripActivityPins(trip)`: collects geocoded activities from `allDays` (`containerKind: 'day'`, `dayNumber`, `orderInDay`, `category`, `anchorCoord`, plus Transfer Day origin-city anchor check: if `isTransferDay && fromStop` and `dist(act, fromStop.anchor) < dist(act, toStop.anchor)`, set `spokeAnchor = fromStop.anchor`) AND from `stop.ideas` (`containerKind: 'ideas'`, `containerId: stop.id`).
  - `buildActivityConnectorGeoJson(trip, activeDayId, segmentGeometries?)`: builds overview spokes from each pin's `spokeAnchor` (skipping unscheduled ideas when a day is active) and active Day Path chaining `anchorCoord -> act1 -> act2...` using `segmentGeometries?.get(segKey)` when supplied (falling back to straight coordinates). Update `activity-map.utils.spec.ts`.

- [ ] **Step 5: Enrich `default-data.utils.ts` (`en` and `zh-CN` `v3` sample trips)**

Author complete bilingual `v3` data per Spec §7:
- `Japan Adventure` / `日本漫游计划` (`id: '2'`, `planned`, `startDate: '2027-04-10'`): 5 stops (`s-tokyo` 4d, `s-hakone` 1d, `s-kyoto` 4d, `s-osaka` 2d, `s-kanazawa` 4d = 15 days / 14 nights), each with accurate city coordinates, pinned hotel `stay`, `ideas`, 4 detailed `RouteLeg`s, ~25 typed/timed/duration/geocoded activities, starter `documents` (JR Rail Pass linked to Hakone→Kyoto leg; teamLab Planets Ticket linked to activity), and linked `expenses`.
- `Euro Trip 2023` / `2023 欧洲之行` (`id: '1'`, `past`, `startDate: '2023-06-01'`): 4 stops (`s-london` 3d `GB`, `s-paris` 4d `FR`, `s-florence` 3d `IT`, `s-rome` 4d `IT` = 14 days / 13 nights, preserving `totalCountriesVisited() === 3`), pinned hotels, ideas, 3 detailed `RouteLeg`s, ~20 typed/timed/duration/geocoded activities, starter `documents` (Eurostar Ticket linked to London→Paris leg; Louvre Ticket linked to activity), and linked `expenses`.

- [ ] **Step 6: Implement `TripService` `v3` and update `trip.service.spec.ts`**

Implement all methods from Spec §4.4:
- `addStop` (adopts `unassignedDays` when adding first stop!), `updateStop`, `removeStop`, `reorderStops` (preserves adjacent `RouteLeg`s, prunes non-adjacent), `setStopDayCount` (rescues removed days' activities into `stop.ideas` with Undo toast), `addDayToStop`, `addUnassignedDay`, `removeDay` (rescues stop day's activities into `stop.ideas` with Undo), `updateDayTitle`, `upsertRouteLeg`, `addActivity` (targeted time insertion, never full-array sort), `updateActivity` (targeted move only if `time` changed), `sortDayActivitiesByTime`, `removeActivity`, `moveActivity` (unified Day↔Day, Ideas↔Day, Day↔Ideas, Ideas↔Ideas; preserves `time` & `durationMinutes` in `ideas`), `removeTripDocument` & `removeTripExpense` (clear dangling IDs everywhere under Undo), `promoteBucketItemToTrip`, `exportData` (`version: 3`).
- Update `visitedCountryCodes`, `plannedCountryCodes`, `totalCountriesVisited` to iterate `trip.stops`.
- Pin all Review Focus tests in `trip.service.spec.ts`:
  - `adopts unassignedDays into Stop #1 when first stop is added` *(Review Focus #1)*
  - `preserves manual activity drag order across non-time edits and targeted time insertions, and keeps time when moving to ideas` *(Review Focus #3)*
  - `rescues activities into stop.ideas when shrinking days or removing a stop day, reversible via Undo`
  - `clears dangling documentId and expenseId across legs, day activities, ideas, and unassignedDays on deletion and restores on Undo` *(Review Focus #4)*
  - `reorderStops moves stop days with the stop and preserves still-adjacent RouteLegs`

- [ ] **Step 7: Verify zero TypeScript errors across `src/app/core/`**

Run: `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/core/' || echo "CORE_CLEAN"`
Expected: `CORE_CLEAN` (zero TS errors in `src/app/core/`).

- [ ] **Step 8: Commit**

```bash
git add src/app/core/
git commit -m "feat(core): implement v3 sequence-first schema, schedule derivation, storage, and TripService"
```

---

### Task 5: Downstream `v3` Consumers & Updated Trip/Stop Modals

**Files:**
- Modify: `src/app/features/dashboard/dashboard.component.ts`
- Modify: `src/app/features/dashboard/components/dashboard-journeys-list/dashboard-journeys-list.component.ts`
- Modify: `src/app/features/dashboard/components/dashboard-calendar/dashboard-calendar.component.ts`
- Modify: `src/app/features/trip-details/components/trip-weather-card/trip-weather-card.component.ts`
- Modify: `src/app/features/trip-details/components/trip-budget-tab/trip-budget-tab.component.ts`
- Modify: `src/app/features/trip-details/components/trip-print-sheet/trip-print-sheet.component.ts`, `.html`, `.spec.ts`
- Modify: `src/app/shared/components/trip-form-modal/trip-form-modal.component.ts`, `.html`, `.spec.ts`
- Modify: `src/app/features/trip-details/components/location-form-modal/location-form-modal.component.ts`

**Interfaces:**
- Consumes: `Trip`, `TripStop`, `deriveTripSchedule`, `formatDurationMinutes`, `TripService.addStop`/`updateStop`/`addTrip`/`updateTrip`, `GeocodingService.searchAll`/`searchVenues`
- Produces:
  - `TripWeatherCardComponent`: input `stops = input.required<TripStop[]>()` (replaces `sortedLocations`)
  - `LocationFormModalComponent`: inputs `tripId`, `stopId` (edit-stop details modal with `stay` hotel field and collapsible coordinates `<details>`, no dates/transport)
  - `TripFormModalComponent`: Step 1 optional `startDate` & `endDate` (derived duration on edit; no `shiftScheduleWithDates`), Step 2 `searchAll` initial stops with `- Nd +` day steppers

- [ ] **Step 1: Update Dashboard, Weather Card, and Budget Tab for `v3`**

- `dashboard.component.ts`: search `trip.stops.some(s => s.name.toLowerCase().includes(query))`.
- `dashboard-journeys-list.component.ts`: read `trip.stops`, use `deriveTripSchedule(trip)` for duration (`totalDays` even when undated!), distance (`calculateRouteDistanceKm(trip.stops)`), and `effectiveStartDate`.
- `dashboard-calendar.component.ts`: use `deriveTripSchedule(trip)` (`effectiveStartDate`, `effectiveEndDate`).
- `trip-weather-card.component.ts`: rename `sortedLocations` input → `stops = input.required<TripStop[]>()`; derive archive range from `deriveTripSchedule(trip)` (`effectiveStartDate`, `effectiveEndDate`).
- `trip-budget-tab.component.ts`: compute `perDaySpent` using `deriveTripSchedule(current).totalDays || calculateTripDurationDays(current.startDate, current.endDate)`.

- [ ] **Step 2: Update `TripPrintSheetComponent` (+ `.html` + `.spec.ts`)**

Use `deriveTripSchedule(trip)` to render:
- Stops table: `#`, Stop Name + Hotel/Stay subline, Derived Stay Dates & Nights, Incoming `RouteLeg` (mode, carrier, duration, distance), Coordinates.
- Day-by-Day Itinerary: `Day N` + optional date + subtitle, Transfer Transit Cards (`transferLegs`), Activities with category label, time, duration, venue, linked document ref, notes, and an optional per-stop **Saved Ideas** subsection when `stop.ideas.length > 0`.
- Update `trip-print-sheet.component.spec.ts` including a test verifying `0`-day pass-through legs appear in print output *(Review Focus #2)*.

- [ ] **Step 3: Upgrade `TripFormModalComponent` (+ `.html` + `.spec.ts`) and `LocationFormModalComponent`**

- `TripFormModalComponent`:
  - Step 1: Remove `shiftScheduleWithDates` / `startDateDeltaDays` / `updateTripWithScheduleShift`. When editing a trip with `totalDays > 0`, show derived end date/duration summary read-only next to `startDate` (changing `startDate` automatically shifts all derived dates!).
  - Step 2: Switch stop search to `geocodingService.searchAll`. Each initial stop chip has an inline `- [Nd] +` day stepper (auto-splitting `durationDays()` across stops when dates were provided in Step 1, minimum `1` day per initial stop; remove redundant `autoGenerateDays` checkbox). On submit, create trip with `stops` (each populated with `N` `StopDay`s) and `legs: []`.
  - Update `trip-form-modal.component.spec.ts` to cover Step 2 stop day distribution and edit `startDate` behavior.
- `LocationFormModalComponent`:
  - Inputs: `tripId = input.required<string>()`, `stopId = input<string | null>(null)`.
  - Cartographer's Glass styling (`rounded-xl border-slate-900/15 focus:border-[#d95d39] focus:ring-[#d95d39]/20`).
  - Search uses `geocodingService.searchAll`.
  - Remove `arrivalDate`, `departureDate`, `transportMode`.
  - Add optional **Hotel / Base Camp (`stay`)** search (`searchVenues` biased to stop coords) + removable chip.
  - Tuck `lat` / `lng` inside a collapsible `<details>` (*"Coordinates & advanced"*) with a compact read-only coordinate pill above it.

- [ ] **Step 4: Verify zero TypeScript errors across updated directories**

Run: `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/(core|features/dashboard|shared/components/trip-form-modal|features/trip-details/components/(trip-weather-card|trip-budget-tab|trip-print-sheet|location-form-modal))/' || echo "CONSUMERS_CLEAN"`
Expected: `CONSUMERS_CLEAN`.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/dashboard/ src/app/shared/components/trip-form-modal/ src/app/features/trip-details/components/trip-weather-card/ src/app/features/trip-details/components/trip-budget-tab/ src/app/features/trip-details/components/trip-print-sheet/ src/app/features/trip-details/components/location-form-modal/
git commit -m "feat(v3): adapt dashboard, overview cards, print sheet, and trip/stop modals to v3 schema"
```

---

### Task 6: Map `v3` Engine, Typed/Hotel/Idea Markers, Street-Snapped Day Path, Ghost Pin & In-Trip Popups

**Files:**
- Modify: `src/app/shared/components/map/map.types.ts`
- Modify: `src/app/shared/components/map/map-layers.ts`
- Modify: `src/app/shared/components/map/map-popups.ts`
- Modify: `src/app/shared/components/map/map.component.ts`
- Modify: `src/app/shared/components/map/map.component.html`
- Modify: `src/app/shared/components/map/map.component.spec.ts`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `Trip`, `TripStop`, `RouteLeg`, `deriveTripSchedule`, `collectTripActivityPins`, `collectTripHotelPins`, `buildActivityConnectorGeoJson`, `RoutingService`
- Produces:
  - `MapComponent`:
    - Existing inputs preserved + new optional inputs with safe defaults:
      - `inTripDetailMode = input<boolean>(false)`
      - `draftPin = input<{lat: number; lng: number; label?: string} | null>(null)`
      - `pinTargetingMode = input<boolean>(false)`
    - New outputs:
      - `stopMarkerSelect = output<string>()` (`stopId`)
      - `stopAddActivity = output<string>()` (`stopId`)
      - `activityMarkerSelect = output<{containerKind: 'day' | 'ideas'; containerId: string; activityId: string}>()`
      - `centerChange = output<{lat: number; lng: number}>()` (for biasing Map Search Bar when no stop is active)

- [ ] **Step 1: Update `map.types.ts` and `src/styles.css`**

- `map.types.ts`: Update `buildLocationsSignature` to hash `trip.stops` (stop coords + `stay` coords + `legs` modes) so route/marker redraws stay accurate.
- `src/styles.css`: Add clean Cartographer's Glass styles (light + dark mode) for:
  - `.tripocarto-draft-pin` (pulsing terracotta Ghost Pin ring)
  - `.tripocarto-hotel-pin` (compact indigo/obsidian hotel badge)
  - `.tripocarto-idea-pin` (dashed-outline diamond/ring pin for unscheduled ideas)
  - `.tripocarto-activity-pin--sight|food|lodging|transit|activity|note` (category color accents)
  - `.tripocarto-map--targeting` (`cursor: crosshair`)

- [ ] **Step 2: Upgrade `map-popups.ts` for `inTripDetailMode`, Hotels, Ideas & Typed Activities**

- `buildTripPopupHtml(trip, stopSchedule, weatherHtml, i18n, inTripDetailMode)`:
  - When `inTripDetailMode === false` (Dashboard): keeps existing `View Trip →` link.
  - When `inTripDetailMode === true`: hides `View Trip →`, displays derived stay dates/nights, hotel name (if set), activity + idea counts, and two action buttons: `.js-focus-stop-in-rail` (`map.viewInJourney`) and `.js-add-stop-activity` (`map.addActivityHere`).
- `buildActivityPopupHtml(pin, i18n)`: displays category badge, Day N + optional date + time + duration (or `map.ideaBadge` for unscheduled ideas), title, place name, notes, and `.js-jump-to-activity` (`map.viewInItinerary`).
- `buildHotelPopupHtml(stop, i18n)`: concise hotel name, address, and stop name.

- [ ] **Step 3: Upgrade `MapComponent` (`map.component.ts` & `.html`)**

- Read `trip.stops` and `trip.legs` in `buildRouteGeoJson` (matching `leg.fromStopId === from.id && leg.toStopId === to.id` for `mode`).
- Render Stop markers (with `locationId = stop.id`), Hotel markers (`collectTripHotelPins`), Typed Activity & Idea markers (`collectTripActivityPins`, applying category class or `.tripocarto-idea-pin`), and Ghost Pin marker whenever `draftPin()` is non-null.
- Bind popup button listeners on `popup.on('open')`: `.js-focus-stop-in-rail` → `stopMarkerSelect.emit(stop.id)`, `.js-add-stop-activity` → `stopAddActivity.emit(stop.id)`, `.js-jump-to-activity` → `activityMarkerSelect.emit(...)` (closing popup after click).
- **Street-snapped Active Day Path:** When `activeItineraryDayId()` is set, compute consecutive point pairs (`anchorCoord -> act1 -> act2...`) where Haversine distance is `<= 120 km`; use `walk` (`<= 3 km`) or `drive` (`> 3 km`), pass cached `RoutingService` geometries into `buildActivityConnectorGeoJson`, and fetch up to `MAX_UNCACHED_LEGS_PER_SYNC` uncached segments asynchronously (re-syncing `syncActivityConnectorLayers()` on arrival).
- Toggle `.tripocarto-map--targeting` class on map wrapper when `pinTargetingMode()` is `true`; emit `centerChange` on `moveend`.

- [ ] **Step 4: Update `map.component.spec.ts` and verify Map compiles cleanly**

Update `map.component.spec.ts` fixtures to `v3` `Trip` shape and add tests for `buildTripPopupHtml` (`inTripDetailMode: true` vs `false`), `buildActivityPopupHtml` (day vs idea), and `buildLocationsSignature`.

Run: `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/shared/components/map/' || echo "MAP_CLEAN"`
Expected: `MAP_CLEAN`.

- [ ] **Step 5: Commit**

```bash
git add src/app/shared/components/map/ src/styles.css
git commit -m "feat(map): upgrade map for v3 stops, legs, hotel/idea/typed pins, street Day Path, and Ghost Pin"
```

---

### Task 7: `TripDraftPinCardComponent` (Ghost-Pin Quick-Plotter Card)

**Files:**
- Create: `src/app/features/trip-details/components/trip-draft-pin-card/trip-draft-pin-card.component.ts`
- Create: `src/app/features/trip-details/components/trip-draft-pin-card/trip-draft-pin-card.component.spec.ts`

**Interfaces:**
- Consumes: `ActivityCategory`, `DerivedTripSchedule`, `TripStop`, `findNearestStop`, `I18nService`
- Produces:
  - `DraftPinState` interface (`{lat: number; lng: number; name: string; placeName?: string; countryCode?: string; countryName?: string; suggestedCategory?: ActivityCategory; isResolving?: boolean}`)
  - `TripDraftPinCardComponent` (`selector: 'app-trip-draft-pin-card'`):
    - Inputs: `draftPin = input.required<DraftPinState>()`, `schedule = input.required<DerivedTripSchedule>()`, `stops = input.required<TripStop[]>()`, `activeDayId = input<string | null>(null)`
    - Outputs:
      - `addStop = output<{name: string; lat: number; lng: number; countryCode?: string; countryName?: string; initialDays: number}>()`
      - `addIdea = output<{stopId: string; title: string; category: ActivityCategory; place: {name: string; lat: number; lng: number}}>()`
      - `addActivity = output<{dayId: string | null; title: string; category: ActivityCategory; time?: string; durationMinutes?: number; place: {name: string; lat: number; lng: number}}>()`
      - `setStopHotel = output<{stopId: string; stay: {name: string; lat: number; lng: number}}>()`
      - `dismiss = output<void>()`

- [ ] **Step 1: Write `trip-draft-pin-card.component.spec.ts`**

Test:
- Pre-fills editable name from `draftPin.name` and falls back to `draftPin.pinnedSpot` when `name` is empty and `isResolving` is `false` (offline reverse-geocode fallback — *Review Focus #4*).
- Defaults `+ Activity` day select to `activeDayId` if set, else first day of nearest stop (`findNearestStop`), else first day, or `null` (`"New Day 1"`) when trip has 0 days.
- Clicking `+ Route Stop` emits `addStop` with editable name, coords, and stepper `initialDays` (default `2`).
- Clicking `+ Ideas` emits `addIdea` targeting nearest stop (or selected stop) and is hidden when `stops.length === 0`.
- When selected category is `'lodging'` and `stops.length > 0`, displays `Set as [Stop] Hotel` button and emits `setStopHotel`.
- `Escape` key or close button emits `dismiss`.

- [ ] **Step 2: Implement `TripDraftPinCardComponent`**

Standalone `OnPush` glass card (`hud-glass-elevated`, `rounded-2xl`, responsive desktop top card / mobile bottom sheet styling, compact 6-category pill strip, `- [Nd] +` stepper for Stop, stop picker for Ideas, day `<select>` + optional time input for Activity, contextual hotel button).

- [ ] **Step 3: Verify zero TypeScript errors in `trip-draft-pin-card/`**

Run: `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/features/trip-details/components/trip-draft-pin-card/' || echo "DRAFT_PIN_CLEAN"`
Expected: `DRAFT_PIN_CLEAN`.

- [ ] **Step 4: Commit**

```bash
git add src/app/features/trip-details/components/trip-draft-pin-card/
git commit -m "feat(draft-pin): add TripDraftPinCardComponent for map-first Stop/Idea/Activity/Hotel plotting"
```

---

### Task 8: Unified Journey Rail (`JourneyDayCardComponent`, `JourneyStopChapterComponent`, `TripJourneyRailComponent`)

**Files:**
- Create: `src/app/features/trip-details/components/trip-journey-rail/journey-day-card.component.ts` & `.html`
- Create: `src/app/features/trip-details/components/trip-journey-rail/journey-stop-chapter.component.ts` & `.html`
- Create: `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.ts` & `.html`
- Create: `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.spec.ts`

**Interfaces:**
- Consumes: `Trip`, `TripStop`, `RouteLeg`, `ItineraryActivity`, `ActivityCategory`, `ActivityContainer`, `DerivedTripSchedule`, `DerivedStopSchedule`, `DerivedDaySchedule`, `TripService`, `GeocodingService`, `RoutingService`, `I18nService`, `hasOutOfOrderTimedActivities`, `formatDurationMinutes`
- Produces:
  - `PinTargetRequest = {kind: 'activity'; dayId: string; editingActivityId?: string} | {kind: 'hotel'; stopId: string}`
  - `TripJourneyRailComponent` (`selector: 'app-trip-journey-rail'`):
    - Inputs: `trip = input.required<Trip>()`, `schedule = input.required<DerivedTripSchedule>()`, `showActivityPins = input.required<boolean>()`, `activeDayId = input<string | null>(null)`, `highlightedStopIds = input<string[]>([])`, `expandedStopIds = input<ReadonlySet<string>>()`, `highlightedActivityId = input<string | null>(null)`, `capturedPin = input<{target: PinTargetRequest; place: {name: string; lat: number; lng: number}; suggestedCategory?: ActivityCategory; seq: number} | null>(null)`
    - Outputs: `showActivityPinsChange`, `activeDayIdChange`, `toggleStopExpand`, `focusStop`, `focusCoordinate`, `editStopDetails`, `requestMapPin`, `openDocument`, `openExpense`, `stopAdded`

- [ ] **Step 1: Implement `JourneyDayCardComponent` (`.ts` + `.html`)**

Implements Spec §6.3 Day Card contract:
- Header: `Day N` + optional derived date (`Sat Apr 10`), inline-editable day subtitle, pacing pill (`formatDurationMinutes(plannedMinutes)`), explicit **`On map` / `Show on map`** pill button, conditional **`Sort by time`** button (`hasOutOfOrderTimedActivities`), `+ Activity`, and `Remove day` (with inline confirm on non-empty unassigned days; instant rescue-to-ideas + Undo toast on stop days).
- In `All Days` mode: clickable Stop badge (`● 1 Tokyo`) emitting `jumpToStop(stop.id)`.
- Pinned **Transfer Transit Card** (`day.isTransferDay && day.transferLegs.length > 0`): renders each leg (`fromStop → toStop`, mode icon, carrier, departureTime, duration), linked doc chip (click emits `openDocument`), and `Edit leg` button (emitting `editLeg(leg.fromStopId, leg.toStopId)`).
- Draggable activity list (`cdkDropList` with `[cdkDropListData]="{kind: 'day', dayId: day.day.id}"`):
  - Drag handle (`touch-drag-handle`, `cdkDragStartDelay: {touch: 80, mouse: 0}`), category badge, time + duration tag, title + notes, clickable Venue chip (`focusCoordinate` zoom 14), optional Doc chip (`openDocument`) & Expense chip (`openExpense`), `edit` / `delete` buttons.
  - **Intra-day travel hop pill** between consecutive geocoded activities (`<= 40 km` apart; suppresses jumps `> 40 km`): instant Haversine walk (`<= 3 km`) / drive (`> 3 km`) estimate, upgraded via `RoutingService.getCachedLegRoute` (and `getLegRoute` when `isActiveDay()` is true).
- **Unified Quick-Add / Edit Activity Form:**
  - Single search-or-type input (`searchVenues` biased to `stopAnchorCoord`), auto-filling empty `title` and `category` when a venue is picked, showing a removable teal Venue chip once pinned; `Enter` saves plain-text activity.
  - Category icon pills (`sight`, `food`, `lodging`, `transit`, `activity`, `note`), `Time`, duration preset chips (`30m`, `1h`, `1.5h`, `2h`, `3h`), **`📍 Pin on map`** button (emits `requestMapPin` and listens to `capturedPin` to fill venue!), notes input, and optional `Link Doc` / `Link Expense` selects (shown when trip has docs/expenses).

- [ ] **Step 2: Implement `JourneyStopChapterComponent` (`.ts` + `.html`)**

Implements Spec §6.3 Stop Chapter + Inline Leg Editor:
- Inline **RouteLeg Connector Pill** rendered above Stop `i > 0` (shows mode icon, carrier/mode, duration/distance, or `+ Add travel leg`). Clicking opens an inline glass **Leg Editor** right between Stop Chapters: 6 mode pills, `Departure Time`, `Duration (min)`, `Carrier`, `Notes`, `Link Doc ▾`, `Link Expense ▾`, `Save` / `Cancel` calling `tripService.upsertRouteLeg`.
- Draggable Stop Chapter card (`cdkDrag` on stops list):
  - Numbered trip-color dot (with highlight ring when in `highlightedStopIds`), Stop Name (click focuses map zoom 13), Country/Region + activity count subtitle (no raw lat/lng!).
  - Derived stay badge (`Apr 10–14 · 4n` or `4 days` or `Pass-through`) + inline **`- [Nd] +`** stepper (`tripService.setStopDayCount`).
  - Expand/collapse chevron, `Edit details` button (opens streamlined `LocationFormModalComponent`), `Remove stop` button.
  - **Hotel / Base Camp row:** Displays `🏨 [stay.name]` (clickable zoom 15, edit/clear) or `+ Set hotel / base` trigger opening inline Photon search (`searchVenues` biased to stop) + `📍 Pin on map` button.
  - **Collapsible `Ideas (N)` Tray:** Connected `cdkDropList` (`[cdkDropListData]="{kind: 'ideas', stopId: stop.id}"`) so users can drag ideas ↔ days seamlessly! Includes inline `+ Add idea` quick search, subtle dimmed time/duration badge on parked timed items, and a 1-tap `Schedule → Day N ▾` quick-move select for touch users.
  - **Nested Day Cards** (`JourneyDayCardComponent`) + `+ Add day` footer button (`tripService.addDayToStop`).

- [ ] **Step 3: Implement `TripJourneyRailComponent` (`.ts` + `.html`)**

Implements Spec §6.3 Rail Orchestrator:
- Top toolbar: `[By Stop | All Days]` toggle + **`Venue pins`** toggle (`Spokes` / `Day path`) when geocoded pins exist.
- Single outer `cdkDropListGroup` connecting all Day Cards and Stop Ideas Trays; `dropActivity` calls `tripService.moveActivity(trip.id, source, target, previousIndex, currentIndex)`.
- **`By Stop` view:** Outer `cdkDropList` for stop drag-reordering (`tripService.reorderStops`), rendering `JourneyStopChapterComponent` for each derived stop.
- **`All Days` view:** Flat chronological list of `JourneyDayCardComponent`s + inline `0`-day pass-through waypoint chips + footer link (`"View N saved ideas in By Stop"`) when any stop has ideas.
- **0-stop (`trip.stops.length === 0`) view:** Empty-route guidance banner, `JourneyDayCardComponent` for each `unassignedDays` entry, and `+ Add day` button (`tripService.addUnassignedDay`).
- **Inline Bottom Quick-Add Stop Bar:** Search box (`GeocodingService.searchAll`) + `- [2d] +` stepper + *"or click anywhere on the map"* hint; selecting a result calls `tripService.addStop(..., {initialDays})` and emits `stopAdded`.

- [ ] **Step 4: Write `trip-journey-rail.component.spec.ts`**

Test:
- Renders Stop Chapters in `By Stop` view with derived stay spans, hotel anchor, Ideas tray, and nested Day Cards.
- Clicking `+` / `-` on stop stepper calls `setStopDayCount` and rescues removed day activities into `stop.ideas`.
- Clicking inline Leg Connector opens Leg Editor and saves carrier/mode/time to `trip.legs`, reflected immediately in the Transfer Transit Card.
- Switching to `All Days` shows chronological Day Cards with clickable Stop badges, `0`-day pass-through chips, and footer link to saved ideas.
- On a 0-stop trip, renders empty-route prompt, allows adding an unassigned day, and displays its activities *(Review Focus #1)*.

- [ ] **Step 5: Verify zero TypeScript errors in `trip-journey-rail/`**

Run: `npx tsc -p tsconfig.spec.json --noEmit 2>&1 | rg '^src/app/features/trip-details/components/trip-journey-rail/' || echo "JOURNEY_RAIL_CLEAN"`
Expected: `JOURNEY_RAIL_CLEAN`.

- [ ] **Step 6: Commit**

```bash
git add src/app/features/trip-details/components/trip-journey-rail/
git commit -m "feat(journey-rail): implement unified Stop-to-Day Journey Rail, Ideas tray, and inline Leg editor"
```

---

### Task 9: `TripDetailsComponent` Full Integration, Retire Legacy Components & Full Verification

**Files:**
- Modify: `src/app/features/trip-details/trip-details.component.ts`
- Modify: `src/app/features/trip-details/trip-details.component.html`
- Modify: `src/app/features/trip-details/trip-details.component.spec.ts`
- Delete: `src/app/features/trip-details/components/trip-route-timeline/trip-route-timeline.component.ts`
- Delete: `src/app/features/trip-details/components/trip-itinerary-tab/trip-itinerary-tab.component.ts`
- Delete: `src/app/features/trip-details/components/trip-itinerary-tab/trip-itinerary-tab.component.html`

**Interfaces:**
- Consumes: `TripJourneyRailComponent`, `TripMapSearchBarComponent`, `TripDraftPinCardComponent`, `MapComponent`, `HeaderActionsComponent`, `TripWeatherCardComponent`, `TripPrintSheetComponent`, `LocationFormModalComponent`, `TripFormModalComponent`, `GeocodingService.reverseGeocode`, `deriveTripSchedule`, `TripService`
- Produces: Complete `v3` Trip Details experience with zero legacy dead code and full green test/lint/build suite.

- [ ] **Step 1: Delete legacy `trip-route-timeline/` and `trip-itinerary-tab/` directories**

Remove the three superseded files so no stale `v2` references remain in the repository.

- [ ] **Step 2: Rewrite `trip-details.component.ts` & `trip-details.component.html`**

Wire every `v3` surface per Spec §§6.1–6.5:
- **Derived schedule signal:** `readonly schedule = computed(() => current ? deriveTripSchedule(current) : null);`
- **Left Floating Rail (`lg:w-[400px]`):**
  - Remove `overflow-hidden` from the outer `<aside>` so upward-opening `<app-header-actions menuPlacement="top-start" />` popovers in the fixed bottom bar are never clipped (apply rounded/overflow clipping on the top accent/header and scrollable body wrappers).
  - Compact fixed header: `← Atlas`, Trip Name, status dot, derived date range + day count, mobile **`Map`** button (`lg:hidden`), overflow `•••` menu (`Edit Trip`, `Duplicate`, `Export .ics`, `Print / PDF`, `Delete Trip` with inline confirm), and collapse button.
  - 2-segment switch: `railSection = signal<'journey' | 'overview'>('journey')`.
    - `'journey'` → `<app-trip-journey-rail>`
    - `'overview'` → description, 4-cell stats (`Stops`, `Days`, `Photos`, `Links`), Export/Print buttons, `<app-trip-weather-card [stops]="currentTrip.stops">`, Markdown Notes.
  - Fixed bottom bar: `<app-header-actions menuPlacement="top-start" />`.
- **Top-Center Floating Map Search Bar (`<app-trip-map-search-bar>`) & Draft Ghost-Pin Card (`<app-trip-draft-pin-card>`):**
  - Responsive positioning: desktop `lg:left-[432px] lg:right-[256px]` when rail open & drawer closed (adjusting smoothly when collapsed/expanded); pass `[compact]="isSearchBarCompact()"` (`true` when `viewportWidth() >= 1024 && viewportWidth() < 1280 && !isDossierCollapsed() && isTabsExpanded()`).
  - Direct map click:
    - If `pinTarget()` is active: reverse-geocode (or capture coords), emit `capturedPin` into `TripJourneyRailComponent`, clear `pinTarget()`, and on mobile restore the Journey Rail!
    - Else: open `draftPin` with `isResolving: true`, call `geocodingService.reverseGeocode(lat, lng)` (canceling prior request if user clicks again), update `draftPin` with resolved name/country/suggestedCategory (or `isResolving: false` fallback).
  - Search selection: if `pinTarget()` active, capture directly into target; else fly map to coordinate and set `draftPin` immediately (`isResolving: false`).
  - Draft pin actions (`addStop`, `addIdea`, `addActivity`, `setStopHotel`): mutate via `TripService`, clear `draftPin`, expand/scroll to affected stop or activate affected day!
- **Compact Right Floating Utility Dock (5 Tabs):**
  - `DetailTab = 'packing' | 'budget' | 'documents' | 'links' | 'photos'` (`grid-cols-5`).
  - Collapsed dock renders ONLY the 5 utility tab icons + expand button (no `HeaderActions` in collapsed dock; keep `<app-header-actions />` in expanded drawer header).
  - On mobile (`< 1024px`), hide the collapsed bottom 5-tab dock while `draftPin()` is active so the Draft Pin bottom sheet never overlaps it.
- **Bidirectional Map ↔ Rail Sync & Doc/Expense Chips:**
  - `(stopMarkerSelect)` → switches left rail to `'journey'`, expands rail & stop chapter, scrolls `#stop-chapter-<id>` into view.
  - `(stopAddActivity)` → ensures stop has a day (calling `addDayToStop` if 0 days), switches to `'journey'`, expands stop, opens Quick-Add on its first day.
  - `(activityMarkerSelect)` → switches to `'journey'`, expands owning stop, activates day (if day activity), sets temporary `highlightedActivityId`, scrolls into view.
  - `(openDocument)` → opens `previewDoc` lightbox if doc has `mediaId`, else opens right drawer to `'documents'`.
  - `(openExpense)` → opens right drawer to `'budget'`.
  - Dynamic `mapFitPadding` per Spec §6.1 and dynamic `hintText` (`map.clickToPlot` vs targeting label).

- [ ] **Step 3: Rewrite `trip-details.component.spec.ts`**

Cover:
- Focus zoom for Stop Chapter header (`zoom: 13`), Hotel anchor (`zoom: 15`), and Venue Pin chip (`zoom: 14`) while keeping `mapTrips` reference stable.
- Map click drops `draftPin`, triggers `reverseGeocode`, and submitting `+ Route Stop` or `+ Activity` mutates `TripService` and clears `draftPin`.
- Compact search bar triggers at `width = 1100` when both left rail and right utility drawer are open, and mobile (`width = 390`) hides collapsed bottom utility dock when `draftPin` is active *(Review Focus #5)*.
- Left rail footer mounts `<app-header-actions>` with `menuPlacement="top-start"`, while collapsed right utility dock holds 5 tabs without `<app-header-actions>`.

- [ ] **Step 4: Run full verification suite (`lint`, `test`, `build`)**

Run:
```bash
npm run lint
npx ng test --watch=false
npm run build
```
Expected:
- `npm run lint`: 0 errors, 0 warnings.
- `npx ng test --watch=false`: 100% PASS across all spec files.
- `npm run build`: clean production build within `angular.json` bundle budgets.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(trip-details): wire unified v3 Journey Rail, Map-First Quick-Plotter, and retire legacy panels"
```
