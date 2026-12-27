# Tripocarto — Bucket List Full Overhaul Design Specification

**Date:** 2026-12-27
**Status:** Ready for Approval
**Schema Version:** Additive `tripocarto:v3` (100% backward-compatible with existing `v3` localStorage and JSON backups; no schema version bump)
**Scope:** Wider Dashboard left rail (`400px`), Atlas map-first quick-pin capture & Ghost Pin card, distinct star/bookmark pins & actionable mode-aware popups, rich item metadata (`notes`, `category`, `countryCode`/`countryName`, `priority`, `bestSeason`, `url`, `visitedAt`, `linkedTripId`), filtering/collapsible lists/per-list map toggles/cross-list drag-and-drop, Cartographer's Glass modals, deep `v3` trip bridge (Stop vs. Stop-Idea promotion, Multi-Select → Multi-Stop Trip builder, `"In [Trip]"` links, optional In-Trip `★ Bucket` overlay in `TripDetailsComponent`), 3-tier Country Overlay (`Visited` / `Planned` / `Wishlist`), and enriched bilingual default bucket lists.

---

## 1. Intent & Why

After upgrading Trips and Itineraries to `tripocarto:v3`, Bucket Lists remained an older silo:
- **Disconnected from the map:** Clicking an item doesn't fly the map; bucket pins share the same plain circular dot as trip stops with no visited vs. unvisited state; popups only link to Wikipedia.
- **Modal-heavy, dated authoring:** `BucketListFormModalComponent` uses city-only `searchPlaces`, exposes raw Latitude/Longitude inputs, skips Cartographer's Glass styling, and has no UI for `notes` even though `BucketListItem.notes` is already persisted.
- **Thin organization:** Items cannot be dragged between lists, lists cannot be collapsed or individually toggled on the map, there are no status/category filters, and Dashboard `/` search ignores Bucket Lists.
- **Weak bridge into `v3` trips:** `promoteBucketItemToTrip` drops `countryCode`/`countryName`, cannot save a venue into an existing stop's `stop.ideas` tray, cannot turn multiple picks into a multi-stop trip, shows no linked-trip status, and offers no way to pull nearby wishlist items while planning inside `TripDetailsComponent`.

This overhaul turns Bucket Lists into a first-class, map-first wishlist studio that lives cleanly inside the Atlas (`/`) and feeds directly into `v3` trips and the World Country Overlay — without breaking any existing `v3` data or exports.

---

## 2. Goals, Non-Goals, Anti-Goals & Constraints

### Goals
1. **Map-First Quick Capture on the Atlas:** Inline `searchAll` Quick-Add bar inside the Bucket tab plus click-anywhere-on-map Ghost Pin (`reverseGeocode` → editable `DashboardBucketDraftCardComponent` anchored bottom-center on desktop / bottom sheet on mobile, clear of `app.html`'s top-right Floating Command Island).
2. **Distinct Pins, Bidirectional Sync & Actionable Popups:** Dedicated star/diamond markers (distinguishing unvisited, visited, and highlighted), click-item-to-fly-map, per-list map visibility eye toggle, and mode-aware popups (`Mark visited`, `View in list`, `Plan trip`, Wikipedia on Atlas; `+ Add as Stop`, `+ Save to [Stop] Ideas`, Wikipedia inside Trip Details).
3. **Rich Wishlist Metadata & Organization:** Unlock `notes` in the UI alongside optional `category`, `countryCode`/`countryName`, `priority` (`high | normal | someday`), `bestSeason`, `url`, `visitedAt`, and `linkedTripId`; add `All | Unvisited | Visited` + category filters, global Dashboard `/` search integration, collapsible lists, cross-list CDK drag-and-drop, and upgraded Cartographer's Glass modals (`TRIP_COLOR_SWATCHES`, `searchAll`, Lat/Lng tucked behind `<details>`).
4. **Seamless `v3` Trip Bridge:** Smart promotion (`+ New Trip`, `+ Stop`, or `+ Idea → [Stop]`), Multi-Select → **Plan Multi-Stop Trip**, `"In [Trip] ↗"` link pill on promoted items, and an optional **`★ Bucket`** overlay toggle inside `TripJourneyRailComponent` / `TripDetailsComponent`.
5. **3-Tier Country Discovery:** Derive `wishlistCountryCodes` from unvisited bucket items (`visited` teal > `planned` terracotta > `wishlist` amber) across `renderCountryOverlayOnMap` and the map legend.
6. **Wider Atlas Left Rail:** Increase Dashboard left rail width from `md:w-[376px]` to `md:w-[400px]` (matching `TripDetailsComponent`) so filter controls, 2-line wishlist cards, tags, and inline promotion buttons breathe cleanly.
7. **Enriched Bilingual Default Bucket Lists:** Seed `Dream Destinations` / `心愿目的地` and `Weekend Getaways` / `周末短途游` (`en` and `zh-CN`) with `category`, `countryCode`, `countryName`, `priority`, `bestSeason`, and `notes`.

### Non-Goals
- No breaking `v4` schema bump; every new field on `BucketList` and `BucketListItem` is optional inside `tripocarto:v3`.
- No backend sync, user accounts, or paid Maps/Places APIs.
- No separate `/bucket` full-page route.
- No automatic/silent mutation of `item.visited` when a linked trip flips status from `'planned'` to `'past'` (users retain explicit control via the visited toggle).

### Anti-Goals
- Overlapping or colliding with `app.html`'s top-right Floating Command Island (`768px–1280px` desktop or `< 768px` mobile).
- Exposing raw Latitude/Longitude inputs outside a collapsed `<details>` disclosure in primary authoring flows.
- Triggering camera zoom-out/refit when toggling the In-Trip `★ Bucket` overlay, checking off `visited`, or toggling a list's eye icon.
- Leaving dangling `linkedTripId` values when a trip is deleted (must clear under the same Undo snapshot).

### Technical Constraints
- Angular 22 standalone components, `ChangeDetectionStrategy.OnPush`, Signals (`signal`, `computed`, `effect`, `input`, `output`), `@if`/`@for`/`@switch`.
- Tailwind CSS v4 + Cartographer's Glass visual system (`hud-glass`, `hud-glass-elevated`, `Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`, `#d95d39`, `#f3f0ea`, dark-mode overrides verified against `src/styles.css`).
- Strict bilingual parity across `src/app/core/i18n/en.ts` and `src/app/core/i18n/zh-CN.ts` (`TranslationKey`).
- Touch-first ergonomics (`min-h-10` / `min-h-11` targets on coarse pointers, `[cdkDragStartDelay]="{touch: 80, mouse: 0}"`).
- SSR safety (`isPlatformBrowser` guards around `window`, `document`, `localStorage`, and MapLibre).
- XSS & URL safety: escape all popup HTML interpolations with `escapeHtml` / `sanitizeHexColor` / `encodeURIComponent`; sanitize `item.url` via `sanitizeHttpUrl`.
- Stay within `angular.json` budgets (`anyComponentStyle <= 4kB warn / 8kB error`; lean Tailwind utility markup).

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **A. Context-Aware Atlas Bucket Studio + In-Trip Overlay** | Upgrade Bucket Lists inside the wider (`400px`) Atlas left rail with bottom-center Ghost Pin capture, rich metadata, cross-list drag, multi-select trip builder, 3-tier country overlay, and optional `★ Bucket` overlay inside `TripDetailsComponent`. | Slightly denser than a dedicated route (mitigated by `400px` rail + compact 2-line cards + edit modal), but preserves the unified single-Atlas mental model and avoids header collision. | **Selected** |
| **B. Dedicated `/bucket` Full-Workspace Route** | Separate `/bucket` route mirroring `/trip/:id` with top-center search bar and right detail drawer. | Maximum room for 50+ items, but splits the Atlas across two routes and breaks side-by-side viewing of trips + wishlist pins. | Rejected |
| **C. Streamlined In-Place Refresh** | Upgrade Dashboard Bucket tab with `searchAll`, `notes`, distinct pins, cross-list drag, and Stop-vs-Idea promotion only. | Smaller diff, but omits multi-select trip building, in-trip pull-in overlay, and 3-tier Wishlist country discovery. | Rejected |

---

## 4. Additive `v3` Data Model, Revival & `TripService` Mutations

### 4.1 Domain Interfaces (`src/app/core/models/trip.model.ts`)

```ts
export type BucketPriority = 'high' | 'normal' | 'someday';

export interface BucketListItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  addedAt: Date;
  visited?: boolean;
  visitedAt?: string;          // YYYY-MM-DD, set when marked visited, cleared when unmarked
  notes?: string;
  category?: ActivityCategory; // reuses 'sight' | 'food' | 'lodging' | 'transit' | 'activity' | 'note'
  countryCode?: string;        // ISO 3166-1 alpha-2 uppercase (e.g., 'PE', 'GR')
  countryName?: string;
  priority?: BucketPriority;   // defaults to 'normal' when omitted
  bestSeason?: string;         // short free-text tag e.g. "Apr–Oct", "Autumn"
  url?: string;                // sanitized http(s) inspiration link
  linkedTripId?: string;       // optional reference to Trip.id created/linked via promotion
}

export interface BucketList {
  id: string;
  name: string;
  color: string;
  description?: string;
  items: BucketListItem[];
}
```

### 4.2 Revival & Import Integrity (`src/app/core/utils/trip-reviver.utils.ts`)
- Extend `reviveBucketList(raw: unknown, validTripIds?: ReadonlySet<string>): BucketList | null`:
  - Revives `description?: string` on `BucketList`.
  - Revives all new optional fields on `BucketListItem`:
    - `visitedAt`: trimmed string if non-empty and valid `YYYY-MM-DD` (only kept when `visited === true`).
    - `category`: must belong to `VALID_ACTIVITY_CATEGORIES`, else `undefined`.
    - `priority`: must belong to `VALID_BUCKET_PRIORITIES` (`'high' | 'normal' | 'someday'`), else `undefined`.
    - `countryCode`: trimmed uppercase string (valid 2-letter ISO code or non-empty trimmed fallback via existing pattern).
    - `countryName`, `bestSeason`, `notes`: trimmed non-empty strings.
    - `url`: sanitized via `sanitizeHttpUrl`.
    - `linkedTripId`: trimmed non-empty string; when `validTripIds` is provided and `!validTripIds.has(linkedTripId)`, prune to `undefined`.
  - Existing `v3` backups lacking these optional fields revive cleanly with zero errors.
- *Design Call (Import & Reload Integrity):* Inside `parseTripImportPayload`, do **not** pass `validTripIds` into `reviveBucketList` so `'merge'` imports never silently drop a valid link to an already-existing local trip. Instead, prune dangling `linkedTripId`s:
  - In `TripService.importData(rawJson, mode)` **after** combining local + incoming trips (`mode === 'merge'`) or against incoming trips only (`mode === 'replace'`).
  - In `TripStorageService.readV3Data()` against the recovered `trips` set (in case a single trip entry is missing or corrupted on disk).

### 4.3 `TripService` Signals & Mutations (`src/app/core/services/trip.service.ts`)
- **New `computed` signal:**
  - `wishlistCountryCodes = computed<string[]>`: gathers ISO alpha-2 codes from **unvisited** items (`!item.visited`) across all `bucketLists()` via `resolveCountryIsoCode(item)`, excluding any code already in `visitedCountryCodes()` or `plannedCountryCodes()`.
  - `visitedCountryCodes()` and `totalCountriesVisited()` remain **strictly derived from `pastTrips()`** (user decision): checking off a bucket item simply removes its country from `wishlistCountryCodes()` without marking that country visited or incrementing the `Countries` KPI.
- **Updated/New list & item mutations:**
  - `addBucketList(name: string, color: string, description?: string): BucketList | undefined` — returns the newly created `BucketList` (used when Quick-Save auto-creates a list on an empty workspace).
  - `updateBucketList(id: string, name: string, color: string, description?: string): void`
  - `addBucketListItem(listId: string, item: Omit<BucketListItem, 'id' | 'addedAt'>): BucketListItem | undefined` — normalizes optional `notes`, `countryCode`, `countryName`, `bestSeason`, `url` (`sanitizeHttpUrl`), `category`, `priority`, `visitedAt` (if `visited === true`), `linkedTripId`; returns created item so UI can focus/highlight it.
  - `updateBucketListItem(listId: string, updatedItem: BucketListItem): void` — sanitizes `url`, normalizes strings, keeps/clears `visitedAt` consistently with `visited`.
  - `toggleBucketListItemVisited(listId: string, itemId: string): void` — flips `visited`; sets `visitedAt = formatLocalDate(new Date())` when becoming `true`, clears `visitedAt` when becoming `false`.
  - `moveBucketListItem(fromListId: string, toListId: string, previousIndex: number, currentIndex: number): void` — handles both same-list reordering and cross-list moves in a single immutable update (`reorderArray` within one list; splice-remove + splice-insert across two lists).
- **Dangling reference cleanup on trip deletion:**
  - `deleteTrip(id: string)` — inside the existing single `pushUndoSnapshot`, also clears `linkedTripId: undefined` on any `BucketListItem` whose `linkedTripId === id` (persisting via `scheduleBucketListsSave` when modified). Undo restores both the deleted trip and all cleared `linkedTripId` links atomically.
- **Deep `v3` Trip Bridge mutations:**
  - `promoteBucketItemToTrip(listId: string, itemId: string, targetTripId?: string): Trip | undefined`
    - When `targetTripId` is provided: pushes an atomic Undo snapshot, calls stop addition preserving `countryCode` and `countryName` (default `initialDays = 2`), sets `linkedTripId = targetTripId` on the bucket item, shows toast with Undo.
    - When `targetTripId` is omitted: pushes an atomic Undo snapshot, creates a new planned `v3` `Trip` with 1 starter `TripStop` (`name`, `lat`, `lng`, `countryCode`, `countryName`, `days: createBlankDays(2)`, `ideas: []`), sets `linkedTripId = created.id` on the bucket item, shows toast, returns `created`.
  - `promoteBucketItemToStopIdea(listId: string, itemId: string, tripId: string, stopId: string): ItineraryActivity | undefined`
    - Pushes an atomic Undo snapshot, appends a typed `ItineraryActivity` (`title: item.name`, `category: item.category ?? 'sight'`, `notes: item.notes`, `place: {name: item.name, lat: item.lat, lng: item.lng}`) to `stop.ideas`, sets `linkedTripId = tripId` on the bucket item, shows toast with Undo.
  - `createTripFromBucketItems(selections: {listId: string; itemId: string}[], options?: {name?: string; daysPerStop?: number}): Trip | undefined`
    - Deduplicates `selections` by `${listId}:${itemId}`, resolves valid items in selection order, clamps `daysPerStop` (`1..14`, default `2`), pushes an atomic Undo snapshot, creates a single planned `v3` `Trip` with one `TripStop` per item (preserving `countryCode`/`countryName`, `legs: []`, combined bulleted notes when items carry notes), sets `linkedTripId = created.id` on every selected item, shows toast, and returns `created`.
    - Default trip name if omitted: single item uses short name (`split(/[,，]/)[0]`), 2 items join with `" & "`, 3+ items use `"{First} + {N-1} more"` (localized via i18n).

---

## 5. UI/UX & Component Architecture

### 5.1 Wider Dashboard Left Rail & Map Sync (`DashboardComponent`)

```text
Desktop (>= 768px):
┌─ Atlas Left Rail (400px, z-30) ──────────┐   ┌─ Floating Command Island (app.html, z-50) ─┐
│ [Explore] Tripocarto        [+ New] [◀]  │   │ [/ Search…] [All|Plan|Past] [Pins][Globe]  │
│  Past | Planned | Bucket | Countries     │   └────────────────────────────────────────────┘
│ [Journeys | Bucket (12) | Calendar]      │
│ [+ Search city/place to save…   [▼] 📍]  │                 Interactive MapLibre Canvas
│ [All|Unvisited|Visited] [Cat ▾] [Select] │       (Trips, Star Bucket Pins, 3-Tier Country Fill,
│                                          │        Pulsing Ghost Pin when capturing)
│ ▾ ● Dream Destinations [6] [👁][✎][+]    │
│   ⋮⋮ □ ★ Machu Picchu   [High] [↗]      │   ┌─ Bucket Ghost-Pin Card (bottom-center) ────┐
│        Sight · Apr–Oct · "Inca Trail…"   │   │ 📍 Kyoto Station  ✎   [Sight▾] [High▾] [×] │
│   ⋮⋮ ☑ Santorini        [In Trip ↗]     │   │ [List: Dream Destinations ▾] [+ Save][Trip]│
│ ▸ ● Weekend Getaways [4]   [👁][✎][+]    │   └────────────────────────────────────────────┘
│ ──────────────────────────────────────── │          [ Telemetry + 3-Tier Legend ]  [Controls]
│ [ 3 selected · Plan Trip (3) · Clear ]   │
└──────────────────────────────────────────┘
```

- **Rail width:** Widen Dashboard left rail from `md:w-[376px]` to `md:w-[400px]`, updating desktop `mapFitPadding.topLeft[0]` from `412` to `436` (and mobile bottom padding adjusts when `dashboardDraftPin()` is open).
- **Ephemeral Atlas Bucket UI State (`DashboardComponent`):**
  - `hiddenBucketListIds = signal<ReadonlySet<string>>(new Set())` — toggled by each list's eye icon.
  - `collapsedListIds = signal<ReadonlySet<string>>(new Set())` — per-list expand/collapse state.
  - `bucketStatusFilter = signal<'all' | 'unvisited' | 'visited'>('all')` — lifted to `DashboardComponent` so map pins and rail stay synchronized (user decision).
  - `bucketCategoryFilter = signal<ActivityCategory | 'all'>('all')` — lifted to `DashboardComponent`.
  - `bucketPinTargetListId = signal<string | null>(null)` — targeting mode when user clicks **`📍 Pin on map`** inside the Bucket tab (`pinTargetingMode = bucketPinTargetListId() !== null`).
  - `dashboardDraftPin = signal<BucketDraftPinState | null>(null)` — active Ghost Pin preview card on the Atlas.
  - `highlightedBucketItemKey = signal<string | null>(null)` — `${listId}:${itemId}` used for temporary row/pin highlight & scroll sync.
- **Map & Rail Filter Sync (`DashboardComponent`):**
  - `filteredBucketLists = computed(...)`: applies `bucketStatusFilter()`, `bucketCategoryFilter()`, and `tripService.searchQuery()` (matching `name`, `notes`, `countryName`, `bestSeason`, and parent `list.name`).
  - `visibleBucketLists = computed(...)`: excludes `hiddenBucketListIds()`. When `activeSection() === 'bucket'`, filters items using `filteredBucketLists()` so status, category, and `/` search filters apply live to **both** the rail and Atlas map pins (user decision). On `'journeys'` / `'calendar'`, `<app-map>` shows all items from non-hidden lists (respecting the global `Pins` toggle).
  - Clicking **`View in list`** on a map popup switches `activeSection` to `'bucket'`, expands the owning list if collapsed, clears conflicting status/category filters only if the target item would be hidden, and scrolls `#bucket-item-<id>` into view.
- **Map-Click Rule on Dashboard:**
  - Clicking the map triggers capture when `activeSection() === 'bucket'` OR `bucketPinTargetListId() !== null` (keeps clicking passive on `'journeys'` / `'calendar'` unless targeting).
  - *Design Call (`📍 Pin on map` UX):* Clicking the map opens/updates `dashboardDraftPin` (`isResolving: true`), calls `geocodingService.reverseGeocode(lat, lng)` (canceling any prior in-flight request via `Subscription` teardown), and updates editable `name`/`countryCode`/`countryName`/`suggestedCategory` (or `isResolving: false` fallback). When `bucketPinTargetListId()` was set, the card opens **pre-targeted** to that list (and targeting mode exits cleanly so the user can review/edit name, category, priority, and notes before saving).
- **Escape Priority (`DashboardComponent`):** Honors `event.defaultPrevented`; closes `bucketPinTargetListId` before `dashboardDraftPin`, keeping `HeaderActions` and child overlays independent.
- **Route Switch / `tripId` Cleanup:** Tear down `reverseGeoSub` and highlight timer via `DestroyRef`.
- **Global Search Bar Integration:** `app.html`'s `/` search bar (`tripService.searchQuery()`) filters trips across all tabs and filters bucket list items (both rail and Atlas map pins) when on the Bucket tab.

### 5.2 `DashboardBucketDraftCardComponent` (Atlas Ghost-Pin Card)
New standalone `OnPush` component under `src/app/features/dashboard/components/dashboard-bucket-draft-card/`:
- **Placement:**
  - Desktop (`>= 768px`): docked **bottom-center** over the open map area (`md:fixed md:bottom-16 md:left-[432px] md:right-4 md:flex md:justify-center`), avoiding any collision with `app.html`'s top-right Floating Command Island (`z-50`).
  - Mobile (`< 768px`): sleek bottom sheet (`fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40`), automatically collapsing the Dashboard mobile sheet while open so the Ghost Pin remains visible.
- **Controls:**
  - Editable name input (spinner while `isResolving`, falls back to `draftPin.pinnedSpot` when empty and offline).
  - Read-only monospace coordinate pill + optional `countryName` badge (zero raw Lat/Lng inputs).
  - Target List `<select>` (defaults to `bucketPinTargetListId` if set, else last-used list, else first list; if 0 lists exist, displays default list name and auto-creates it via `addBucketList` on save).
  - Compact 6-category pill strip (`sight`, `food`, `lodging`, `transit`, `activity`, `note`, pre-filled from `suggestedCategory`).
  - Compact Priority selector (`high`, `normal`, `someday`) + optional 1-line Notes input.
  - Action buttons: **`+ Save to List`** (saves item, clears `dashboardDraftPin`, highlights row in Bucket tab) and **`+ New Trip`** (saves item and immediately promotes it to a new `v3` trip, navigating to `/trip/:id`).
  - Close (`×`) button and `Escape` key handler (guarding `event.defaultPrevented`).

### 5.3 Upgraded `DashboardBucketListsComponent` (Left Rail Studio)
- **Top Inline Quick-Add Bar:**
  - `GeocodingService.searchAll` autocomplete (debounced 300ms, cancelable `switchMap` matching `TripMapSearchBarComponent` hygiene, showing `location_city` vs `place` icons).
  - Target list selector (compact `<select>` when 2+ lists exist) + **`📍 Pin on map`** toggle button (sets `bucketPinTargetListId` and collapses mobile sheet).
  - Selecting a search result immediately adds the `BucketListItem` (preserving `countryCode`, `countryName`, `category: result.suggestedCategory`), emits `focusItem`, and clears the input.
- **Compact Filter & Mode Bar:**
  - Segmented status filter: **`All | Unvisited | Visited`** (controlled by `DashboardComponent`'s `bucketStatusFilter` input/output so map pins stay in sync).
  - Compact category `<select>` (all categories + `All`, controlled by `bucketCategoryFilter`).
  - **`Select`** toggle button entering/exiting Multi-Select mode (also hides drag handles while checkboxes are active so touch taps never mis-trigger drags).
- **Collapsible Lists & Cross-List Drag-and-Drop:**
  - Single outer `cdkDropListGroup` spanning all rendered list cards (`[cdkDropListData]="list.id"`), allowing drag-and-drop within a list and across lists via `tripService.moveBucketListItem`.
  - When a filter or search query is active, hide drag handles (preventing misleading filtered-index reorder bugs) while keeping cross-list drag fully active in unfiltered view.
  - List header: collapse chevron (`aria-expanded`), color dot, `list.name` (optional muted `list.description` tooltip/subline when expanded), count badge, visited ratio progress bar, **Map Eye toggle** (`visibility`/`visibility_off`), Edit list button, and `+ Add` button (opens upgraded `BucketListFormModalComponent`).
- **Compact 2-Line Item Card (`id="bucket-item-{{ item.id }}"`):**
  - Line 1: Drag handle (`cdkDragStartDelay: {touch: 80, mouse: 0}`) *or* checkbox (in multi-select mode), visited toggle button (checked box + strikethrough name), clickable item name (flies map to `[lng, lat]` at `zoom: 14` for venue categories or `13` otherwise; sets highlight ring), high-priority dot/badge (`priority === 'high'`), and action buttons (`Plan/Promote`, `Edit`, `Remove` — always visible on touch, hover-reveal on fine pointers).
  - Line 2 (rendered only when metadata exists): category icon badge, `bestSeason` chip, external `url` icon link (`target="_blank" rel="noopener noreferrer"`), 1-line truncated `notes`, and **`In [Trip] ↗`** link pill (routerLink to `/trip/:linkedTripId` when that trip exists).
- **Inline Smart Promotion Panel (toggled by `flight_takeoff`):**
  - **`+ New Trip`** pill (calls `promoteBucketItemToTrip(listId, itemId)` and navigates to the new trip).
  - For each planned trip:
    - **`+ Stop`** button (`promoteBucketItemToTrip(listId, itemId, trip.id)`).
    - When the trip has `>= 1` stop: **`+ Idea → [Stop ▾]`** control (defaulting the stop select to `findNearestStop(item, trip.stops, 80)` or `trip.stops[0]`), calling `promoteBucketItemToStopIdea(listId, itemId, trip.id, stopId)`.
- **Sticky Multi-Select Action Bar:**
  - Shown at the bottom of the Bucket Studio while `isMultiSelectMode()` is `true` and `selectedItems.length > 0` (also reachable cleanly with 1+ selected items): displays `"{count} selected"`, editable inline trip name input (optional, pre-filled with suggested name), **`Plan Trip ({count})`**, and **`Clear`**. Submitting calls `createTripFromBucketItems` and navigates to `/trip/:id`.

### 5.4 Upgraded Modals (`BucketListModalComponent` & `BucketListFormModalComponent`)
- **`BucketListModalComponent`:**
  - Cartographer's Glass theme (`rounded-xl`, `#d95d39` focus ring, dark-mode safe surfaces verified against `src/styles.css`, `min-h-10` mobile touch targets).
  - Adds curated **`TRIP_COLOR_SWATCHES`** button strip alongside the custom color picker input.
  - Adds optional **`description`** input (`maxLength(200)`).
- **`BucketListFormModalComponent`:**
  - Cartographer's Glass theme, dark-mode safe surfaces, `min-h-10` mobile touch targets.
  - Upgrades search from `searchPlaces` to **`GeocodingService.searchAll`** (populating `name`, `lat`, `lng`, `countryCode`, `countryName`, and auto-suggesting `category`).
  - Adds **`notes`** textarea, **6-category pill strip** (with clear/unset option), **Priority selector** (`high | normal | someday`), **`bestSeason`** text input, and inspiration **`url`** input (validated/sanitized via `http(s)`).
  - Tucks raw `lat` and `lng` inputs inside a collapsed **`<details>`** (*"Coordinates & advanced"*) with a compact read-only coordinate pill above it (matching `LocationFormModalComponent`).

### 5.5 Distinct Map Markers, Actionable Popups & 3-Tier Country Overlay
- **Global Pin Styles (`src/styles.css`, light + dark basemap variants):**
  - `.tripocarto-bucket-wrapper` (`44×44px` coarse-pointer tap target) containing `.tripocarto-bucket-pin` (rounded diamond/bookmark-star silhouette with `star` Material icon, colored via `--bucket-color` with crisp white/slate border halo).
  - `.tripocarto-bucket-pin--visited`: muted opacity + crisp check indicator badge (`check`).
  - `.tripocarto-bucket-pin--highlighted`: glowing focus ring matching the rail highlight.
- **Mode-Aware `buildBucketPopupHtml` (`src/app/shared/components/map/map-popups.ts`):**
  - Escapes every dynamic string via `escapeHtml` / `sanitizeHexColor` / `sanitizeHttpUrl` / `encodeURIComponent`.
  - Displays item name, list color pill, optional category badge + priority pill + `bestSeason` tag, truncated `notes` (`line-clamp`), optional external link (`url`), and linked trip chip.
  - **Atlas Mode (`inTripDetailMode === false`):**
    - `.js-bucket-toggle-visited` (**Mark visited** / **Visited**)
    - `.js-bucket-view-in-list` (**View in list**)
    - `.js-bucket-promote` (**Plan trip**)
    - Wikipedia link (`travel_explore`)
  - **In-Trip Mode (`inTripDetailMode === true`):**
    - `.js-bucket-add-stop` (**+ Add as Stop**)
    - `.js-bucket-add-idea` (**+ Save to [Stop] Ideas**, rendered when focused trip has `>= 1` stop, picking `findNearestStop` within `80 km` or `stops[0]`)
    - Wikipedia link
- **New `MapComponent` Inputs / Outputs (safe defaults):**
  - `wishlistCountryCodes = input<string[]>([])`
  - `highlightedBucketItemKey = input<string | null>(null)`
  - `bucketItemSelect = output<{listId: string; itemId: string}>()`
  - `bucketItemToggleVisited = output<{listId: string; itemId: string}>()`
  - `bucketItemPromote = output<{listId: string; itemId: string; action: 'new-trip' | 'add-stop' | 'add-idea'; stopId?: string}>()`
- **Camera Stability & Signature Split (`map.types.ts` + `map.component.ts`):**
  - *Design Call (No jarring camera refits):* `buildCameraStopsSignature(currentTrips, currentTrips.length === 0 && !inDetail ? currentBucketLists : [])` only tracks `bucketLists` when the Atlas has zero trips (so initial framing of a wishlist-only Atlas still works). Once trips exist — on both Atlas and Trip Details — toggling a list's eye icon, the global `Pins` toggle, the In-Trip `★ Bucket` toggle, checking off `visited`, or adding/removing bucket pins redraws markers cleanly **without** resetting zoom or calling `updateFocus()`. Initial load and explicit `recenterView()` still include visible bucket pins when framing bounds. (Update the old `map.component.spec.ts` bucket-invalidation assertion to match.)
  - `buildLocationsSignature` hashes bucket item `id`, `lat`, `lng`, `visited`, `priority`, and `list.color` so marker styles redraw cleanly when toggling visited or changing list colors.
  - `highlight` styling updates via a dedicated lightweight effect without clearing/recreating markers or refitting the camera.
- **3-Tier Country Overlay (`map-layers.ts` + `map.component.html`):**
  - `renderCountryOverlayOnMap(map, data, visited, planned, wishlist, isDark)`:
    - Priority order: **`visited`** (teal `#0d9488` / dark `#14b8a6`, opacity `0.24` / `0.30`) > **`planned`** (terracotta `#d95d39` / dark `#e06a46`, opacity `0.20` / `0.26`) > **`wishlist`** (amber `#d97706` / dark `#f59e0b`, opacity `0.15` / `0.22`).
    - Updates `map.component.html` telemetry legend to display the 3rd **`Wishlist {count}`** dot when `wishlistCountryCodes().length > 0`.

### 5.6 In-Trip Bucket Overlay (`TripDetailsComponent` + `TripJourneyRailComponent`)
- Add optional inputs/outputs on `TripJourneyRailComponent`:
  - `showBucketOverlay = input<boolean>(false)`
  - `hasUnvisitedBucketItems = input<boolean>(false)`
  - `showBucketOverlayChange = output<boolean>()`
- Render a compact **`★ Bucket`** pill toggle beside **`Venue pins`** in `TripJourneyRailComponent`'s toolbar when `hasUnvisitedBucketItems()` is `true` (default `false` so the trip map stays focused unless opted in).
- When `showBucketOverlay()` is `true`, `TripDetailsComponent` passes unvisited bucket lists (dropping empty lists) to `<app-map [bucketLists]="visibleTripBucketLists()">` and handles `(bucketItemPromote)`:
  - `action === 'add-stop'` → `tripService.promoteBucketItemToTrip(listId, itemId, currentTrip.id)` (expands newly added stop in rail).
  - `action === 'add-idea'` → `tripService.promoteBucketItemToStopIdea(listId, itemId, currentTrip.id, stopId)` (expands target stop so the user sees the new Idea immediately).

---

## 6. Enriched Bilingual Default Bucket Lists (`src/app/core/utils/default-data.utils.ts`)

Upgrade both locales (`en` and `zh-CN`) in `createDefaultBucketLists`:
1. **`Dream Destinations` / `心愿目的地`** (`bl1`, `#d97706`, description: *"Iconic places to visit someday"* / *"梦想打卡的世界级目的地"*):
   - `b1` **Machu Picchu, Peru** / **马丘比丘，秘鲁** — `PE`, `category: 'sight'`, `priority: 'high'`, `bestSeason: 'May–Sep'` / `'5–9月'`, `notes` about booking Inca Trail / citadel permits early.
   - `b2` **Santorini, Greece** / **圣托里尼，希腊** — `GR`, `category: 'sight'`, `priority: 'normal'`, `bestSeason: 'Sep–Oct'` / `'9–10月'`, `notes` about Oia sunset & shoulder season.
   - `b4` **Banff National Park, Canada** / **班夫国家公园，加拿大** — `CA`, `category: 'activity'`, `priority: 'high'`, `bestSeason: 'Jun–Sep'` / `'6–9月'`, `notes` about Moraine Lake & shuttle reservations.
2. **`Weekend Getaways` / `周末短途游`** (`bl2`, `#0d9488`, description: *"Easy 2–3 day escapes"* / *"轻松出发的 2–3 天短途旅行"*):
   - `b3` **Lake Tahoe, CA** / **太浩湖，加州** — `US`, `category: 'activity'`, `priority: 'normal'`, `bestSeason: 'Jul–Sep / Jan–Mar'` / `'7–9月 / 1–3月'`, `notes` about Emerald Bay & ski weekends.
   - `b5` **Savannah, GA** / **萨凡纳，佐治亚州** — `US`, `category: 'food'`, `priority: 'someday'`, `bestSeason: 'Mar–May'` / `'3–5月'`, `notes` about historic squares & Lowcountry dining.

*(All existing test assertions referencing `bl1`, `bl2`, `b1`, `b2`, `b3` remain compatible; check `trip-storage.service.spec.ts` and `trip.service.spec.ts` for any count assertions.)*

---

## 7. Left to the Builder

- Exact internal component splits (e.g., whether the inline promotion panel or multi-select bar inside `DashboardBucketListsComponent` becomes its own tiny child component) and signal names.
- Exact Material Icons chosen per `BucketPriority` and list header controls.
- Exact debounce timings (`300ms`), highlight auto-clear timeout (`~2.2s`), and `en.ts` / `zh-CN.ts` key naming (with strict parity between locales).
- Exact Tailwind spacing, transitions, and `styles.css` dark-mode selectors matching existing Cartographer's Glass tokens.
- Unit tests across `trip-reviver.utils`, `trip.service.spec.ts`, `map-layers` / `map-popups` / `map.component.spec.ts`, `dashboard-bucket-lists`, `dashboard-bucket-draft-card`, `bucket-list-modal`, `bucket-list-form-modal`, `dashboard.component`, and `trip-details.component.spec.ts` (including verifying zero camera refit on `★ Bucket` toggle and zero dangling `linkedTripId` after `deleteTrip` + Undo restoration).
