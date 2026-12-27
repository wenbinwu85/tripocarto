# Tripocarto Bucket List Full Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overhaul Tripocarto's Bucket Lists into a map-first, filterable wishlist studio inside a wider (`400px`) Atlas left rail with distinct visited/unvisited star map pins, rich additive `tripocarto:v3` metadata, cross-list drag-and-drop, a 3-tier Country Overlay (`Visited` / `Planned` / `Wishlist`), deep `v3` trip bridging (Stop vs. Stop-Idea promotion, Multi-Select → Multi-Stop Trip builder, `"In [Trip]"` links), and an optional In-Trip `★ Bucket` overlay inside `TripDetailsComponent`.

**Architecture:** Additive optional fields on `BucketList` and `BucketListItem` keep existing `tripocarto:v3` localStorage and JSON backups 100% compatible with zero schema bump. `TripService` centralizes wishlist country derivation, cross-list moves, `linkedTripId` cleanup on trip deletion, and atomic Stop / Stop-Idea / Multi-Stop Trip promotion. `DashboardComponent` owns lifted filter, visibility, targeting, and Ghost Pin signals syncing the `400px` rail and `<app-map>`, while `TripDetailsComponent` reuses `<app-map>` and mode-aware popups for its opt-in `★ Bucket` overlay.

**Tech Stack:** Angular 22 (standalone, `OnPush`, Signals, `@angular/cdk/drag-drop`, `@angular/material/icon`), Tailwind CSS v4 (Cartographer's Glass palette), MapLibre GL JS v6, Komoot Photon / Open-Meteo (`GeocodingService`), Vitest 5 (`@angular/build:unit-test`), ESLint 10.

**Spec:** `docs/superpowers/specs/2026-12-27-bucket-list-overhaul-design.md`

## Global Constraints

- Additive `tripocarto:v3` schema only: no breaking `v4` bump; existing `v3` localStorage and JSON exports (lacking new optional fields) revive cleanly with zero errors.
- Angular 22 standalone components with `ChangeDetectionStrategy.OnPush`, Signals (`signal`, `computed`, `effect`, `input`, `output`), `@if`/`@for`/`@switch`.
- Tailwind CSS v4 + Cartographer's Glass visual system (`hud-glass`, `hud-glass-elevated`, `Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#d95d39`, `#f3f0ea`, dark-mode overrides verified against `src/styles.css`).
- Strict bilingual parity across `src/app/core/i18n/en.ts` and `src/app/core/i18n/zh-CN.ts` (`TranslationKey`).
- Touch-first ergonomics: `min-h-10` / `min-h-11` targets on coarse pointers, `[cdkDragStartDelay]="{touch: 80, mouse: 0}"`.
- SSR safety: guard all `window`, `document`, `localStorage`, and MapLibre calls behind `isPlatformBrowser`.
- XSS & URL safety: escape all popup HTML interpolations via `escapeHtml` / `sanitizeHexColor` / `encodeURIComponent`; sanitize `item.url` via `sanitizeHttpUrl`.
- Do not expose raw Latitude/Longitude inputs outside a collapsed `<details>` disclosure in primary authoring flows.
- Never trigger camera refit/zoom-out when toggling a list's eye icon, the global `Pins` toggle, the In-Trip `★ Bucket` toggle, checking off `visited`, or adding/removing bucket pins when trips exist.
- `visitedCountryCodes()` and `totalCountriesVisited()` remain strictly derived from `pastTrips()` — checking off a bucket item only removes its country from `wishlistCountryCodes()`.
- Never leave dangling `linkedTripId` values when deleting a trip (clear inside the same Undo snapshot), on import (`post-merge` pruning), or on corrupted-trip reload recovery.
- Keep component styles lean (`anyComponentStyle <= 4kB warn / 8kB error` in `angular.json`).
- Every task finishes with green `npm run lint` and `npx ng test --watch=false`.

## Review Focus

1. **Dangling `linkedTripId` across `deleteTrip` + Undo, `'merge'` imports, and corrupted-trip reload recovery:** Deleting a linked trip clears `linkedTripId` under the same Undo snapshot (Undo restores both); `'merge'` importing a bucket list referencing an already-local trip preserves `linkedTripId` (while `'replace'` or a missing trip prunes it); `TripStorageService.readV3Data()` prunes links targeting a skipped/corrupted trip record. *(Tested in Task 1)*
2. **Trips-only `Visited` countries & `Countries` KPI:** Marking a bucket item visited (e.g., `PE` with no past trip in Peru) removes `'PE'` from `wishlistCountryCodes()` without adding it to `visitedCountryCodes()` or incrementing `totalCountriesVisited()`, and the 3-tier Country Overlay strictly respects priority `visited` (teal) > `planned` (terracotta) > `wishlist` (amber). *(Tested in Tasks 1 & 2)*
3. **Zero camera refit on bucket toggles & XSS-safe bucket popups:** Toggling list visibility, global `Pins`, In-Trip `★ Bucket`, or `visited` never calls `updateFocus()` when trips exist (while a `0`-trip Atlas still frames visible bucket pins); malicious `name`/`notes`/`bestSeason` HTML and `javascript:` `url` values are escaped/rejected in `buildBucketPopupHtml`. *(Tested in Task 2)*
4. **Offline reverse-geocode fallback (incl. `0`-lists auto-create) & filtered-list drag safety:** When `reverseGeocode` returns `null` (offline Photon), `DashboardBucketDraftCardComponent` falls back to `"Pinned spot"` and still commits into an auto-created list when `bucketLists` is empty; activating status/category/search filter or multi-select mode in `DashboardBucketListsComponent` hides drag handles so filtered indices cannot corrupt list order. *(Tested in Tasks 4 & 5)*
5. **Atlas map-click scoping, `View in list` filter recovery & non-overlapping Ghost Pin HUD:** Map clicks on `'journeys'` / `'calendar'` stay passive unless `bucketPinTargetListId` is set; clicking `View in list` switches to `'bucket'`, expands the owning list, and clears blocking status/category filters only if the target item would be hidden; desktop Ghost Pin docks bottom-center clear of `app.html`'s top-right Floating Command Island and collapses the mobile sheet while active. *(Tested in Task 6)*

---

## File Structure

### Core Layer (`src/app/core/`)
- Modify `src/app/core/models/trip.model.ts`: Add `BucketPriority` and optional fields on `BucketListItem` & `BucketList`.
- Modify `src/app/core/utils/date.utils.ts`: Export `formatLocalDate(date: Date): string` (reusing existing `formatYmd` helper).
- Modify `src/app/core/utils/trip-reviver.utils.ts`: Extend `reviveBucketList(raw, validTripIds?)` with validation for all new fields; keep `parseTripImportPayload` preserving `linkedTripId` for post-merge pruning.
- Modify `src/app/core/services/trip-storage.service.ts` & `.spec.ts`: Prune dangling `linkedTripId`s inside `readV3Data()` against recovered `trips`.
- Modify `src/app/core/utils/default-data.utils.ts`: Enrich EN & zh-CN default bucket lists (`bl1`: `b1`, `b2`, `b4`; `bl2`: `b3`, `b5`).
- Modify `src/app/core/i18n/en.ts` & `src/app/core/i18n/zh-CN.ts`: Add matched bilingual keys for filters, metadata, priorities, draft card, popups, multi-select, In-Trip toggle, Wishlist legend, and toasts.
- Modify `src/app/core/services/trip.service.ts` & `.spec.ts`: Add `wishlistCountryCodes`, `toggleBucketListItemVisited`, `moveBucketListItem`, `promoteBucketItemToStopIdea`, `createTripFromBucketItems`, post-merge `linkedTripId` pruning in `importData`, `deleteTrip` cleanup + Undo, updated `addBucketList`/`updateBucketList`/`addBucketListItem`/`updateBucketListItem`/`promoteBucketItemToTrip`.

### Shared Map Layer (`src/app/shared/components/map/` & `src/styles.css`)
- Modify `src/styles.css`: Distinct `.tripocarto-bucket-wrapper` / `.tripocarto-bucket-pin` (`--visited`, `--highlighted`, light & dark basemap variants).
- Modify `src/app/shared/components/map/map.types.ts`: Export `BucketItemRef`, `BucketItemPromoteEvent`, `BucketPopupOptions`; hash `visited`, `priority`, `list.color` in `buildLocationsSignature`; ignore `bucketLists` in `buildCameraStopsSignature` when `trips.length > 0`.
- Modify `src/app/shared/components/map/map-layers.ts`: 3-tier `renderCountryOverlayOnMap(map, data, visited, planned, wishlist, isDark)`.
- Modify `src/app/shared/components/map/map-popups.ts`: Mode-aware, escaped `buildBucketPopupHtml(list, item, i18n, options?)`.
- Modify `src/app/shared/components/map/map.component.ts`, `.html`, `.spec.ts`: New inputs/outputs, camera-refit signature fix, star/diamond markers, lightweight highlight effect, popup listeners, 3rd `Wishlist` legend pill.

### Features Layer (`src/app/features/`)
- Modify `src/app/features/dashboard/components/bucket-list-modal/bucket-list-modal.component.ts` + create `.spec.ts`: Cartographer's Glass theme, `TRIP_COLOR_SWATCHES`, optional `description`.
- Modify `src/app/features/dashboard/components/bucket-list-form-modal/bucket-list-form-modal.component.ts` + create `.spec.ts`: Cartographer's Glass theme, `searchAll`, `notes`, `category`, `priority`, `bestSeason`, `url`, collapsed `<details>` coordinates.
- Create `src/app/features/dashboard/components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component.ts` + `.spec.ts`: Bottom-center / mobile-sheet Ghost Pin quick-save card.
- Modify `src/app/features/dashboard/components/dashboard-bucket-lists/dashboard-bucket-lists.component.ts` + create `.html` & `.spec.ts` (+ minimal binding sync in `dashboard.component.ts`/`.html`): Inline `searchAll` Quick-Add bar, status/category/`Select` toolbar, outer `cdkDropListGroup`, collapsible lists + map eye toggle, compact 2-line cards, Smart Promotion panel, sticky Multi-Select Action Bar.
- Modify `src/app/features/dashboard/dashboard.component.ts`, `.html`, + create `.spec.ts`: `md:w-[400px]` rail, `mapFitPadding` left inset `436`, lifted filter/visibility/targeting/draft signals, live map↔rail filter sync, `View in list` recovery, Escape priority, `DestroyRef` cleanup.
- Modify `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.ts`, `.html`, `.spec.ts`: Optional `★ Bucket` toolbar pill.
- Modify `src/app/features/trip-details/trip-details.component.ts`, `.html`, `.spec.ts`: Optional In-Trip unvisited bucket overlay + `(bucketItemPromote)` handling.

---

## Tasks

### Task 1: Additive `v3` Bucket Model, Revival, Storage Recovery, Bilingual i18n Keys, Enriched Defaults & `TripService` Mutations

**Files:**
- Modify: `src/app/core/models/trip.model.ts`
- Modify: `src/app/core/utils/date.utils.ts`
- Modify: `src/app/core/utils/trip-reviver.utils.ts`
- Modify: `src/app/core/services/trip-storage.service.ts`
- Modify: `src/app/core/services/trip-storage.service.spec.ts`
- Modify: `src/app/core/utils/default-data.utils.ts`
- Modify: `src/app/core/i18n/en.ts`
- Modify: `src/app/core/i18n/zh-CN.ts`
- Modify: `src/app/core/services/trip.service.ts`
- Modify: `src/app/core/services/trip.service.spec.ts`

**Interfaces:**
- Consumes: `ActivityCategory`, `resolveCountryIsoCode`, `sanitizeHttpUrl`, `reorderArray`, `createBlankDays`
- Produces:
  - `src/app/core/utils/date.utils.ts`:
    - `export function formatLocalDate(date: Date): string` (delegates to existing internal `formatYmd(date)`)
  - `src/app/core/models/trip.model.ts`:
    - `export type BucketPriority = 'high' | 'normal' | 'someday';`
    - Extended `BucketListItem` (`visitedAt?`, `category?`, `countryCode?`, `countryName?`, `priority?`, `bestSeason?`, `url?`, `linkedTripId?`)
    - Extended `BucketList` (`description?: string`)
  - `src/app/core/utils/trip-reviver.utils.ts`:
    - `export function reviveBucketList(raw: unknown, validTripIds?: ReadonlySet<string>): BucketList | null`
    - `export function pruneDanglingBucketTripLinks(lists: BucketList[], validTripIds: ReadonlySet<string>): {lists: BucketList[]; changed: boolean}`
  - `src/app/core/services/trip.service.ts`:
    - `wishlistCountryCodes: Signal<string[]>`
    - `addBucketList(name: string, color: string, description?: string): BucketList | undefined`
    - `updateBucketList(id: string, name: string, color: string, description?: string): void`
    - `addBucketListItem(listId: string, item: Omit<BucketListItem, 'id' | 'addedAt'>): BucketListItem | undefined`
    - `updateBucketListItem(listId: string, updatedItem: BucketListItem): void`
    - `toggleBucketListItemVisited(listId: string, itemId: string): void`
    - `moveBucketListItem(fromListId: string, toListId: string, previousIndex: number, currentIndex: number): void`
    - `deleteTrip(id: string): void` (also clears matching `linkedTripId` inside same Undo snapshot)
    - `promoteBucketItemToTrip(listId: string, itemId: string, targetTripId?: string): Trip | undefined`
    - `promoteBucketItemToStopIdea(listId: string, itemId: string, tripId: string, stopId: string): ItineraryActivity | undefined`
    - `createTripFromBucketItems(selections: {listId: string; itemId: string}[], options?: {name?: string; daysPerStop?: number}): Trip | undefined`

- [ ] **Step 1: Write failing unit tests in `trip-storage.service.spec.ts` and `trip.service.spec.ts`**

In `src/app/core/services/trip-storage.service.spec.ts`, add tests:
- `revives legacy v3 bucket lists without new optional fields and persists enriched v3 fields cleanly` (verifies `url: 'javascript:alert(1)'` stripped, `countryCode: 'pe'` uppercased to `'PE'`, invalid `priority`/`category` dropped, `visitedAt` cleared when `visited: false`, `description` preserved).
- `prunes dangling linkedTripId when a referenced trip record is corrupted or missing on reload` *(Review Focus #1)*.

In `src/app/core/services/trip.service.spec.ts`, add tests:
- `computes wishlistCountryCodes strictly from unvisited items excluding visited/planned without modifying totalCountriesVisited` *(Review Focus #2: seed `PE` unvisited, `JP` planned, `FR` past; verify `wishlistCountryCodes()` is `['PE']`; toggle `PE` visited; verify `wishlistCountryCodes()` is `[]`, `visitedCountryCodes()` excludes `'PE'`, and `totalCountriesVisited()` stays `3`)*.
- `toggleBucketListItemVisited sets visitedAt when marking visited and clears it when unmarking`.
- `moveBucketListItem reorders within a list and moves items across two lists atomically`.
- `promoteBucketItemToTrip copies countryCode/countryName and sets linkedTripId; deleteTrip clears linkedTripId and Undo restores both` *(Review Focus #1)*.
- `promoteBucketItemToStopIdea appends typed activity to stop.ideas and links item to trip under Undo`.
- `createTripFromBucketItems builds ordered multi-stop planned v3 trip, links all selected items, and formats default names for 1, 2, and 3+ items`.
- `importData preserves linkedTripId referencing an existing local trip on merge mode and prunes dangling linkedTripId on replace mode` *(Review Focus #1)*.
- Update `trip.service.spec.ts` / `trip-storage.service.spec.ts` only if any existing default-bucket assertion checks exact item counts (`bl1` now has 3 items, `bl2` has 2 items; list count stays `2`).

- [ ] **Step 2: Run focused specs to verify failure**

Run: `npx ng test --watch=false --include src/app/core/services/trip-storage.service.spec.ts --include src/app/core/services/trip.service.spec.ts`
Expected: FAIL (missing new fields/methods).

- [ ] **Step 3: Implement model, date helper, reviver, storage pruning, bilingual i18n keys, enriched defaults, and `TripService` mutations**

- `date.utils.ts`: export `formatLocalDate(date: Date): string` wrapping existing internal `formatYmd(date)`.
- `trip.model.ts`: add `BucketPriority`, extended optional fields on `BucketListItem` and `BucketList` per Spec §4.1.
- `trip-reviver.utils.ts`: validate `description`, `visitedAt` (`YYYY-MM-DD` regex and `visited === true`), `category` (`VALID_ACTIVITY_CATEGORIES`), `priority` (`'high' | 'normal' | 'someday'`), `countryCode` (trimmed uppercase), `countryName`, `bestSeason`, `url` (`sanitizeHttpUrl`), `linkedTripId`; export `pruneDanglingBucketTripLinks`. Do **not** pass `validTripIds` inside `parseTripImportPayload`, and wrap `.map(raw => reviveBucketList(raw))` (not bare `.map(reviveBucketList)`) so the array index is not passed as `validTripIds`.
- `trip-storage.service.ts`: inside `readV3Data()`, compute `validTripIds = new Set(trips.map(t => t.id))` and call `.map(raw => reviveBucketList(raw, validTripIds))`.
- `default-data.utils.ts`: enrich `createDefaultBucketLists` in both `en` and `zh-CN` per Spec §6 (`bl1`: `b1`, `b2`, `b4`; `bl2`: `b3`, `b5`).
- `en.ts` & `zh-CN.ts`: add matched bilingual keys for:
  - `map.legendWishlist` (`'Wishlist {count}'`), `map.bucketMarkVisited`, `map.bucketVisitedLabel`, `map.bucketViewInList`, `map.bucketPlanTrip`, `map.bucketAddAsStop`, `map.bucketAddToIdeas` (`'+ Save to {stop} Ideas'`), `map.bucketClickToSave`
  - `bucket.quickAddPlaceholder`, `bucket.pinOnMap`, `bucket.targetingHint`, `bucket.filterAll`, `bucket.filterUnvisited`, `bucket.filterVisited`, `bucket.filterCategoryAria`, `bucket.allCategories`, `bucket.selectMode`, `bucket.doneSelecting`, `bucket.selectedCount`, `bucket.planTripAction`, `bucket.tripNamePlaceholder`, `bucket.clearSelection`, `bucket.showOnMapAria`, `bucket.hideOnMapAria`, `bucket.collapseListAria`, `bucket.expandListAria`, `bucket.inTripBadge`, `bucket.addAsStop`, `bucket.addToIdeas`, `bucket.noMatches`, `bucket.openLinkAria`, `bucket.priorityHigh`, `bucket.priorityNormal`, `bucket.prioritySomeday`, `bucket.defaultListName`, `bucket.defaultTripPair` (`'{first} & {second}'`), `bucket.defaultTripMulti` (`'{first} + {count} more'`), `bucket.pinBadge` (`'Bucket'`)
  - `bucketModal.descriptionLabel`, `bucketModal.descriptionPlaceholder`, `bucketModal.customColorAria`
  - `bucketItemModal.categoryLabel`, `bucketItemModal.priorityLabel`, `bucketItemModal.bestSeasonLabel`, `bucketItemModal.bestSeasonPlaceholder`, `bucketItemModal.urlLabel`, `bucketItemModal.urlPlaceholder`, `bucketItemModal.notesLabel`, `bucketItemModal.notesPlaceholder`, `bucketItemModal.urlInvalid`
  - `toast.addedBucketIdea` (`'Saved "{item}" to {stop} ideas'`), `toast.savedToBucketList` (`'Saved "{item}" to {list}'`), `toast.createdMultiStopTrip` (`'Created "{name}" with {count} stops'`) (reuse existing `toast.removedItem` for removals)
- `trip.service.ts`: implement every method & signal listed in `Interfaces` above using immutable updates and single `pushUndoSnapshot` calls on destructive/multi-entity mutations (`deleteTrip`, `promoteBucketItemToTrip`, `promoteBucketItemToStopIdea`, `createTripFromBucketItems`). Note: in `deleteTrip`, clear matching `linkedTripId` values via `this.updateBucketLists(...)` (which already persists via `this.storage.scheduleBucketListsSave(next)`) when any item's `linkedTripId === id`. In `importData`, run `pruneDanglingBucketTripLinks` against merged `tripIds` (`'merge'`) or incoming `tripIds` (`'replace'`).

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS (including `i18n.service.spec.ts` parity check).

- [ ] **Step 5: Commit**

```bash
git add src/app/core/
git commit -m "feat(bucket-core): add additive v3 bucket metadata, storage recovery, i18n, and TripService bridge"
```

---

### Task 2: Distinct Bucket Map Pins, Actionable Mode-Aware Popups, 3-Tier Country Overlay & Camera Stability

**Files:**
- Modify: `src/styles.css`
- Modify: `src/app/shared/components/map/map.types.ts`
- Modify: `src/app/shared/components/map/map-layers.ts`
- Modify: `src/app/shared/components/map/map-popups.ts`
- Modify: `src/app/shared/components/map/map.component.ts`
- Modify: `src/app/shared/components/map/map.component.html`
- Modify: `src/app/shared/components/map/map.component.spec.ts`

**Interfaces:**
- Consumes: `BucketList`, `BucketListItem`, `Trip`, `findNearestStop`, `sanitizeHttpUrl`, Task 1 i18n keys
- Produces:
  - `src/app/shared/components/map/map.types.ts`:
    - `export interface BucketItemRef { listId: string; itemId: string; }`
    - `export interface BucketItemPromoteEvent { listId: string; itemId: string; action: 'new-trip' | 'add-stop' | 'add-idea'; stopId?: string; }`
    - `export interface BucketPopupOptions { inTripDetailMode: boolean; linkedTripName?: string; nearestStopId?: string; nearestStopName?: string; }`
  - `src/app/shared/components/map/map-popups.ts`:
    - `export function buildBucketPopupHtml(list: BucketList, item: BucketListItem, i18n: I18nService, options?: BucketPopupOptions): string`
  - `src/app/shared/components/map/map-layers.ts`:
    - `export function renderCountryOverlayOnMap(map: MapLibreGL.Map, data: Record<string, unknown>, visited: string[], planned: string[], wishlist: string[], isDark: boolean): void`
  - `src/app/shared/components/map/map.component.ts`:
    - New inputs: `wishlistCountryCodes = input<string[]>([])`, `highlightedBucketItemKey = input<string | null>(null)`
    - New outputs: `bucketItemSelect = output<BucketItemRef>()`, `bucketItemToggleVisited = output<BucketItemRef>()`, `bucketItemPromote = output<BucketItemPromoteEvent>()`

- [ ] **Step 1: Update and add failing tests in `map.component.spec.ts`**

Add/update tests covering:
- `buildCameraStopsSignature` ignores `bucketLists` when `trips` is non-empty and tracks them when `trips` is empty *(Review Focus #3 — expand the existing test at line 845, whose title mentions bucket coords without yet asserting them)*.
- `buildLocationsSignature` changes when bucket item `visited`, `priority`, or `list.color` changes.
- `buildBucketPopupHtml` in Atlas mode (`inTripDetailMode: false`) renders `Mark visited`/`Visited`, `View in list`, `Plan trip`, and Wikipedia; in In-Trip mode (`inTripDetailMode: true`) renders `+ Add as Stop` and `+ Save to [Stop] Ideas` (when `nearestStopId`/`nearestStopName` provided); escapes `<script>` in `name`, `notes`, `bestSeason`, and drops `javascript:` `url` *(Review Focus #3)*.
- `renderCountryOverlayOnMap` applies 3-tier priority expression (`visited` teal > `planned` terracotta > `wishlist` amber) and hides overlay when all three arrays are empty *(Review Focus #2)*.
- `MapComponent` renders `.tripocarto-bucket-pin` markers (`--visited` and `--highlighted` toggled without recreating markers) and does **not** call `fitBounds` when `bucketLists` changes while `trips` is non-empty *(Review Focus #3)*.

- [ ] **Step 2: Run focused map spec to verify failure**

Run: `npx ng test --watch=false --include src/app/shared/components/map/map.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement pin styles, `map.types.ts`, `map-layers.ts`, `map-popups.ts`, and `MapComponent`**

- `src/styles.css`: add light + `.tripocarto-map--dark` styles for `.tripocarto-bucket-wrapper` (`44×44px` on `pointer: coarse`), `.tripocarto-bucket-pin` (rounded diamond/bookmark-star silhouette with `--bucket-color`), `.tripocarto-bucket-pin--visited` (muted opacity + crisp check badge), `.tripocarto-bucket-pin--highlighted` (focus ring). Keep popup category badges/buttons dark-mode safe.
- `map.types.ts`: export `BucketItemRef`, `BucketItemPromoteEvent`, `BucketPopupOptions`; include `visited`, `priority`, `list.color` in `buildLocationsSignature`; in `buildCameraStopsSignature`, only serialize `bucketLists` when `trips.length === 0`.
- `map-layers.ts`: extend `renderCountryOverlayOnMap` with `wishlist: string[]` using nested MapLibre `case` (`visited` teal `#0d9488`/`#14b8a6` op `0.24`/`0.30` > `planned` terracotta `#d95d39`/`#e06a46` op `0.20`/`0.26` > `wishlist` amber `#d97706`/`#f59e0b` op `0.15`/`0.22`).
- `map-popups.ts`: update `buildBucketPopupHtml` per Spec §5.5 (escaping all text, checking `sanitizeHttpUrl(item.url)`, rendering mode-aware action buttons `.js-bucket-toggle-visited`, `.js-bucket-view-in-list`, `.js-bucket-promote`, `.js-bucket-add-stop`, `.js-bucket-add-idea`).
- `map.component.ts` & `.html`:
  - Add new inputs/outputs (`wishlistCountryCodes`, `highlightedBucketItemKey`, `bucketItemSelect`, `bucketItemToggleVisited`, `bucketItemPromote`); store `bucketKey` (`${list.id}:${item.id}`) + `pinEl` on marker entries so a lightweight `effect()` toggles `.tripocarto-bucket-pin--highlighted` without rebuilding markers.
  - Render `.tripocarto-bucket-wrapper` / `.tripocarto-bucket-pin` (with `star` icon, optional check badge when `item.visited`).
  - Build `BucketPopupOptions` using `inTripDetailMode: this.inTripDetailMode()`, `linkedTripName` (lookup in `this.trips()` by `item.linkedTripId`), and — when in trip detail mode with a focused trip containing stops — `nearestStop = findNearestStop(item, focusedTrip.stops, 80) ?? focusedTrip.stops[0]`.
  - Bind popup action buttons on `popup.on('open')` (removing popup before emitting).
  - Pass `currentTrips.length === 0 && !inDetail ? currentBucketLists : []` into `buildCameraStopsSignature(...)` at line 300.
  - Pass `this.wishlistCountryCodes()` to `renderCountryOverlayOnMap` at line 828 and track `this.wishlistCountryCodes()` in the country-overlay effect.
  - In `map.component.html`, render the 3rd `Wishlist {count}` dot (amber `bg-amber-600`) inside the telemetry legend when `wishlistCountryCodes().length > 0`.

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS.

- [ ] **Step 5: Commit**

```bash
git add src/styles.css src/app/shared/components/map/
git commit -m "feat(map): add star bucket pins, mode-aware popups, 3-tier country overlay, and camera stability"
```

---

### Task 3: Upgraded Cartographer's Glass Bucket Modals (`BucketListModalComponent` & `BucketListFormModalComponent`)

**Files:**
- Modify: `src/app/features/dashboard/components/bucket-list-modal/bucket-list-modal.component.ts`
- Create: `src/app/features/dashboard/components/bucket-list-modal/bucket-list-modal.component.spec.ts`
- Modify: `src/app/features/dashboard/components/bucket-list-form-modal/bucket-list-form-modal.component.ts`
- Create: `src/app/features/dashboard/components/bucket-list-form-modal/bucket-list-form-modal.component.spec.ts`

**Interfaces:**
- Consumes: `TRIP_COLOR_SWATCHES`, `GeocodingService.searchAll`, `TripService.addBucketList`/`updateBucketList`/`addBucketListItem`/`updateBucketListItem`, `BucketList`, `BucketListItem`, `BucketPriority`, `ActivityCategory`
- Produces: Upgraded modals preserving existing inputs/outputs (`BucketListModalComponent`: `list`, `closeModal`; `BucketListFormModalComponent`: `listId`, `item`, `closeModal`)

- [ ] **Step 1: Write failing unit specs for both modals**

- `bucket-list-modal.component.spec.ts`:
  - Renders `TRIP_COLOR_SWATCHES` buttons; clicking a swatch updates form `color`.
  - Saves optional `description` via `addBucketList` / `updateBucketList`.
  - Inline delete confirmation deletes the list and emits `closeModal`.
- `bucket-list-form-modal.component.spec.ts`:
  - Uses `geocodingService.searchAll` (debounced, cancelable), fills `name`, `lat`, `lng`, `countryCode`, `countryName`, and pre-selects `category` from `suggestedCategory`.
  - Saves `notes`, `category`, `priority`, `bestSeason`, and sanitized `url` (rejects `javascript:` URL with inline error).
  - Keeps `lat` / `lng` inputs inside a collapsed `<details>` element by default with a read-only coords pill above it.
  - Pre-populates existing metadata on edit and preserves `visited`/`visitedAt`/`linkedTripId`.

- [ ] **Step 2: Run focused modal specs to verify failure**

Run: `npx ng test --watch=false --include src/app/features/dashboard/components/bucket-list-modal/bucket-list-modal.component.spec.ts --include src/app/features/dashboard/components/bucket-list-form-modal/bucket-list-form-modal.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Upgrade `BucketListModalComponent` and `BucketListFormModalComponent`**

Apply Cartographer's Glass theme (`rounded-xl border-slate-900/15 focus:border-[#d95d39] focus:ring-2 focus:ring-[#d95d39]/20`, dark-mode safe surfaces matching `src/styles.css`, `min-h-10` mobile touch targets). In `BucketListFormModalComponent`, use `cancelSearch$` + `timer(300)` inside `switchMap` (matching `TripMapSearchBarComponent` hygiene) and validate optional `url` with an inline `http:`/`https:` validator. Keep `lat`/`lng` strictly inside `<details>`.

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/dashboard/components/bucket-list-modal/ src/app/features/dashboard/components/bucket-list-form-modal/
git commit -m "feat(bucket-modals): upgrade list and item modals to Cartographer's Glass with rich metadata"
```

---

### Task 4: Atlas Ghost-Pin Quick-Save Card (`DashboardBucketDraftCardComponent`)

**Files:**
- Create: `src/app/features/dashboard/components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component.ts`
- Create: `src/app/features/dashboard/components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component.spec.ts`

**Interfaces:**
- Consumes: `ActivityCategory`, `BucketPriority`, `BucketList`, `I18nService`
- Produces:
  - `export interface BucketDraftPinState { lat: number; lng: number; name: string; countryCode?: string; countryName?: string; suggestedCategory?: ActivityCategory; isResolving?: boolean; }`
  - `DashboardBucketDraftCardComponent` (`selector: 'app-dashboard-bucket-draft-card'`):
    - Inputs: `draftPin = input.required<BucketDraftPinState>()`, `bucketLists = input.required<BucketList[]>()`, `defaultListId = input<string | null>(null)`
    - Outputs:
      - `saveToList = output<{listId: string | null; name: string; lat: number; lng: number; countryCode?: string; countryName?: string; category?: ActivityCategory; priority: BucketPriority; notes?: string}>()`
      - `createTrip = output<{listId: string | null; name: string; lat: number; lng: number; countryCode?: string; countryName?: string; category?: ActivityCategory; priority: BucketPriority; notes?: string}>()`
      - `dismiss = output<void>()`

- [ ] **Step 1: Write failing `dashboard-bucket-draft-card.component.spec.ts`**

Test:
- Shows resolving spinner/placeholder when `isResolving: true` and falls back to `draftPin.pinnedSpot` when `name` is empty and `isResolving: false`, still emitting `saveToList` with `"Pinned spot"` *(Review Focus #4)*.
- Handles `bucketLists: []` cleanly (emits `listId: null` so parent auto-creates a default list — *Review Focus #4*).
- Defaults target list `<select>` to `defaultListId()` when present, else `bucketLists[0].id`.
- Preserves user-edited name/category/priority/notes when reverse-geocoding finishes at the same coordinates; resets fields when coordinates change for a new pin.
- `+ New Trip` emits `createTrip` with all captured fields; `Escape` (respecting `event.defaultPrevented`) and close button emit `dismiss`.
- Zero raw Latitude/Longitude `<input>` fields exist.

- [ ] **Step 2: Run focused spec to verify failure**

Run: `npx ng test --watch=false --include src/app/features/dashboard/components/dashboard-bucket-draft-card/dashboard-bucket-draft-card.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `DashboardBucketDraftCardComponent`**

Standalone `OnPush` glass card (`hud-glass-elevated`, `rounded-2xl`, dark-mode safe surfaces verified against `src/styles.css`, `min-h-10` mobile touch targets, `flex-wrap` action row so narrow widths never clip). Guard `(document:keydown.escape)` with `if (event.defaultPrevented) return; event.preventDefault();`.

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/dashboard/components/dashboard-bucket-draft-card/
git commit -m "feat(bucket-draft): add DashboardBucketDraftCardComponent for Atlas Ghost-Pin quick saving"
```

---

### Task 5: Bucket Studio Left Rail (`DashboardBucketListsComponent`)

**Files:**
- Modify: `src/app/features/dashboard/components/dashboard-bucket-lists/dashboard-bucket-lists.component.ts`
- Create: `src/app/features/dashboard/components/dashboard-bucket-lists/dashboard-bucket-lists.component.html`
- Create: `src/app/features/dashboard/components/dashboard-bucket-lists/dashboard-bucket-lists.component.spec.ts`
- Modify (minimal binding sync only): `src/app/features/dashboard/dashboard.component.ts`
- Modify (minimal binding sync only): `src/app/features/dashboard/dashboard.component.html`

**Interfaces:**
- Consumes: `BucketList`, `BucketListItem`, `Trip`, `ActivityCategory`, `GeocodingService.searchAll`, `GeocodingResult`, `findNearestStop`, `I18nService`
- Produces (`DashboardBucketListsComponent`, `selector: 'app-dashboard-bucket-lists'`):
  - Inputs: `bucketLists` (filtered for display), `allBucketLists` (unfiltered, for target-list dropdown & totals), `plannedTrips`, `allTrips` (for `"In [Trip]"` lookup across planned + past trips), `statusFilter = input<'all' | 'unvisited' | 'visited'>('all')`, `categoryFilter = input<ActivityCategory | 'all'>('all')`, `searchQuery = input<string>('')`, `hiddenListIds = input<ReadonlySet<string>>(new Set())`, `collapsedListIds = input<ReadonlySet<string>>(new Set())`, `highlightedItemKey = input<string | null>(null)`, `pinTargetListId = input<string | null>(null)`
  - Outputs: `statusFilterChange`, `categoryFilterChange`, `toggleListVisibility` (`listId`), `toggleListCollapse` (`listId`), `requestMapPin` (`listId`), `focusItem` (`{listId, item}`), `createList`, `editList` (`BucketList`), `addItem` (`listId`), `editItem` (`{listId, item}`), `removeItem` (`{listId, itemId}`), `toggleVisited` (`{listId: string; itemId: string}`), `moveItem` (`{fromListId, toListId, previousIndex, currentIndex}`), `promoteToNewTrip` (`{listId, itemId}`), `promoteToStop` (`{listId, itemId, tripId}`), `promoteToStopIdea` (`{listId, itemId, tripId, stopId}`), `createTripFromSelection` (`{selections: {listId: string; itemId: string}[]; name?: string}`), `quickAddPlace` (`{listId: string | null; result: GeocodingResult}`)

- [ ] **Step 1: Write failing `dashboard-bucket-lists.component.spec.ts`**

Test:
- Inline `searchAll` Quick-Add bar calls `geocodingService.searchAll`, cancels pending debounce on Escape/clear, and emits `quickAddPlace` with target list ID on selection; `📍 Pin on map` emits `requestMapPin`.
- Status pills and category `<select>` emit `statusFilterChange` / `categoryFilterChange`.
- Drag handles render when unfiltered and not in multi-select mode, and are **hidden** when `statusFilter !== 'all'`, `categoryFilter !== 'all'`, `searchQuery` non-empty, or multi-select active *(Review Focus #4)*.
- Cross-list `cdkDropListDropped` emits `moveItem` with `{fromListId, toListId, previousIndex, currentIndex}`.
- List header emits `toggleListCollapse` and `toggleListVisibility` (eye icon reflects `hiddenListIds`).
- Item row renders `id="bucket-item-<id>"`, category icon, high-priority badge, `bestSeason`, sanitized external link, 1-line `notes`, and `"In [Trip]"` link pill when `linkedTripId` matches an entry in `allTrips`.
- Inline Smart Promotion panel shows `+ New Trip`, `+ Stop`, and `+ Idea → [Stop ▾]` defaulting to `findNearestStop(item, trip.stops, 80)` or `trip.stops[0]`, emitting `promoteToStopIdea`.
- Multi-Select mode checks items across two lists, shows sticky action bar with count + optional trip name input, and clicking `Plan Trip (2)` emits `createTripFromSelection`.

- [ ] **Step 2: Run focused spec to verify failure**

Run: `npx ng test --watch=false --include src/app/features/dashboard/components/dashboard-bucket-lists/dashboard-bucket-lists.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `DashboardBucketListsComponent` (`.ts` + `.html`) and minimal `DashboardComponent` binding sync**

Split template to `dashboard-bucket-lists.component.html`. Use one outer `cdkDropListGroup` spanning all list cards (`[cdkDropListData]="list.id"`). Use `afterNextRender` for zoneless focus, `cancelSearch$` + `timer(300)` inside `switchMap` for Quick-Add search, `RouterLink` for `"In [Trip] ↗"` pills, `sanitizeHttpUrl` on external link anchors, dark-mode safe classes verified against `src/styles.css`, and `min-h-10` mobile touch targets.
Update only the `<app-dashboard-bucket-lists>` bindings in `dashboard.component.html:249-261` (and `toggleVisited` signature in `dashboard.component.ts:195` to call `tripService.toggleBucketListItemVisited`) so Task 5 type-checks cleanly; full `400px` rail, lifted filters, and Ghost Pin wiring happen in Task 6.

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/dashboard/components/dashboard-bucket-lists/ src/app/features/dashboard/dashboard.component.ts src/app/features/dashboard/dashboard.component.html
git commit -m "feat(bucket-rail): build map-first Bucket Studio with quick-add, filters, cross-list drag, and multi-select"
```

---

### Task 6: Dashboard Atlas Integration (`DashboardComponent` — `400px` Rail, Live Filter Sync, Ghost Pin & Map Wiring)

**Files:**
- Modify: `src/app/features/dashboard/dashboard.component.ts`
- Modify: `src/app/features/dashboard/dashboard.component.html`
- Create: `src/app/features/dashboard/dashboard.component.spec.ts`

**Interfaces:**
- Consumes: `TripService` (Task 1), `MapComponent` (Task 2), `BucketListModalComponent` / `BucketListFormModalComponent` (Task 3), `DashboardBucketDraftCardComponent` (Task 4), `DashboardBucketListsComponent` (Task 5), `GeocodingService.reverseGeocode`
- Produces: Complete Atlas Bucket Studio integration on `/`

- [ ] **Step 1: Write failing `dashboard.component.spec.ts`**

Test:
- Desktop rail width class is `md:w-[400px]` and `mapFitPadding().topLeft[0]` is `436` when expanded.
- `filteredBucketLists()` and `visibleBucketLists()` sync `bucketStatusFilter`, `bucketCategoryFilter`, and `tripService.searchQuery()` to `<app-map [bucketLists]>` when `activeSection() === 'bucket'`, while `'journeys'` / `'calendar'` pass all non-hidden lists (respecting global `Pins` toggle).
- Clicking map on `'journeys'` or `'calendar'` does NOT open `dashboardDraftPin` unless `bucketPinTargetListId` is set; clicking map on `'bucket'` opens `dashboardDraftPin` and calls `reverseGeocode`; clicking map with `bucketPinTargetListId` opens `dashboardDraftPin` pre-targeted to that list and clears targeting mode *(Review Focus #5)*.
- Submitting `saveToList` with `listId: null` (empty workspace) auto-creates a default list via `addBucketList` and saves the item.
- `bucketItemSelect` (`View in list`) switches to `'bucket'`, expands collapsed list, clears blocking status/category filters only if the item would be hidden, and highlights the item *(Review Focus #5)*.
- Escape cancels `bucketPinTargetListId` before `dashboardDraftPin`, respecting `event.defaultPrevented`.
- Mobile (`390px`) collapses rail sheet while `dashboardDraftPin` is open and keeps `dashboardDraftPin` visible *(Review Focus #5)*.

- [ ] **Step 2: Run focused spec to verify failure**

Run: `npx ng test --watch=false --include src/app/features/dashboard/dashboard.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `DashboardComponent` wiring (`.ts` + `.html`)**

- Widen left rail to `md:w-[400px]` and update `mapFitPadding` left inset from `412` to `436` (keeping rail mounted or safely preserving transient state during mobile pin targeting/draft pin).
- Wire lifted signals (`bucketStatusFilter`, `bucketCategoryFilter`, `hiddenBucketListIds`, `collapsedListIds`, `bucketPinTargetListId`, `dashboardDraftPin`, `highlightedBucketItemKey`, `focusedBucketCoord`) and `DestroyRef` cleanup (`reverseGeoSub`, `highlightTimer`).
- Bind `[focusedCoordinate]`, `[draftPin]`, `[pinTargetingMode]`, `[hintText]`, `[wishlistCountryCodes]`, `[highlightedBucketItemKey]`, `(mapClick)`, `(bucketItemSelect)`, `(bucketItemToggleVisited)`, `(bucketItemPromote)` on `<app-map>`.
- Mount `<app-dashboard-bucket-draft-card>` bottom-center on desktop (`md:fixed md:bottom-16 md:left-[432px] md:right-4 md:z-30 md:flex md:justify-center pointer-events-none` with `pointer-events-auto` on the card) and as a bottom sheet on mobile (`fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40`), collapsing the mobile rail sheet when active.
- Guard all `window` / `document` calls with `isPlatformBrowser`.

- [ ] **Step 4: Run full lint and test suite**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/dashboard/dashboard.component.ts src/app/features/dashboard/dashboard.component.html src/app/features/dashboard/dashboard.component.spec.ts
git commit -m "feat(dashboard): widen Atlas rail to 400px and wire live Bucket Studio, filters, and Ghost Pin"
```

---

### Task 7: In-Trip `★ Bucket` Overlay (`TripJourneyRailComponent` & `TripDetailsComponent`) & Final Full Verification

**Files:**
- Modify: `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.ts`
- Modify: `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.html`
- Modify: `src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.spec.ts`
- Modify: `src/app/features/trip-details/trip-details.component.ts`
- Modify: `src/app/features/trip-details/trip-details.component.html`
- Modify: `src/app/features/trip-details/trip-details.component.spec.ts`

**Interfaces:**
- Consumes: `TripService.bucketLists`/`promoteBucketItemToTrip`/`promoteBucketItemToStopIdea`, `MapComponent` (`bucketLists`, `bucketItemPromote`)
- Produces:
  - `TripJourneyRailComponent` optional inputs/output: `showBucketOverlay = input<boolean>(false)`, `hasUnvisitedBucketItems = input<boolean>(false)`, `showBucketOverlayChange = output<boolean>()`
  - `TripDetailsComponent` opt-in `★ Bucket` overlay wired end-to-end

- [ ] **Step 1: Add failing tests in `trip-journey-rail.component.spec.ts` and `trip-details.component.spec.ts`**

- `trip-journey-rail.component.spec.ts`: hides `★ Bucket` toggle when `hasUnvisitedBucketItems()` is `false`; renders it beside `Venue pins` when `true`, reflects `aria-pressed`, and emits `showBucketOverlayChange`.
- `trip-details.component.spec.ts`: defaults `showBucketOverlay` to `false` (`[bucketLists]` empty); toggling ON passes only unvisited bucket items (dropping empty lists); `bucketItemPromote` with `action: 'add-stop'` adds stop via `promoteBucketItemToTrip` and expands it; `action: 'add-idea'` appends to `stop.ideas` via `promoteBucketItemToStopIdea` and expands target stop; switching routed `tripId` resets `showBucketOverlay` to `false`.

- [ ] **Step 2: Run focused specs to verify failure**

Run: `npx ng test --watch=false --include src/app/features/trip-details/components/trip-journey-rail/trip-journey-rail.component.spec.ts --include src/app/features/trip-details/trip-details.component.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `★ Bucket` toggle and `TripDetailsComponent` overlay wiring**

- `trip-journey-rail.component.ts` & `.html`: add compact amber-accented `★ Bucket` pill beside `Venue pins` (dark-mode safe classes, `min-h-9 sm:min-h-7`).
- `trip-details.component.ts` & `.html`: add `showBucketOverlay = signal(false)`, `hasUnvisitedBucketItems = computed(...)`, `visibleTripBucketLists = computed(...)` (filtering out visited items & empty lists when `showBucketOverlay()` is `true`), reset `showBucketOverlay` in the routed `tripId` effect, bind `[bucketLists]="visibleTripBucketLists()"` and `(bucketItemPromote)="onBucketItemPromote($event)"` on `<app-map>`, and forward `showBucketOverlay` / `hasUnvisitedBucketItems` / `showBucketOverlayChange` on `<app-trip-journey-rail>`.

- [ ] **Step 4: Run full verification suite (`lint`, `test`, and component-style/budget check)**

Run: `npm run lint && npx ng test --watch=false`
Expected: `All files pass linting.` and 100% PASS across all test files.
(Note: if `npm run build` fails solely on sandbox Google Fonts HTTP 400 in untouched `src/index.html`, note it transparently — do not modify `src/index.html` or `angular.json`.)

- [ ] **Step 5: Commit**

```bash
git add src/app/features/trip-details/
git commit -m "feat(trip-details): add opt-in In-Trip Bucket overlay with one-click Stop and Idea pull-in"
```
