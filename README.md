# Tripocarto (程图)

An interactive travel tracking and trip planning web app built with Angular, Tailwind CSS, MapLibre GL JS v6, OpenFreeMap vector tiles, and Open-Meteo. Available in **English** (`Tripocarto`) and **Simplified Chinese** (`程图`).

## Features

- **Interactive Vector Map**: Explore past trips, planned journeys, and bucket list destinations with HiDPI MapLibre GL JS v6 + OpenFreeMap vector styles (`Bright`, `Liberty`, `Positron`) plus Esri `Satellite`, automatic focus framing, and per-stop weather popups.
- **Trip Planning**: 2-step trip creation wizard with geocoding stop search, auto-generated itinerary days, and starter packing presets. Manage route stops (map-click placement, place search, drag-and-drop reordering), day-by-day itineraries, packing lists, budgets with category donut charts, travel documents, links, photos, and sanitized Markdown notes.
- **Bucket Lists & Calendar**: Organize dream destinations with drag-and-drop sorting, visited progress tracking, one-click trip promotion, and a timezone-safe calendar view.
- **Partitioned v2 Local Storage & Portability**: Per-trip partitioned `localStorage` (`tripocarto:v2:*`) with debounced dirty-key writes, cross-tab sync, live storage health telemetry, undo toast snapshots, and JSON export/import (`Merge` or `Replace`).
- **Bilingual i18n (EN / 程图)**: Instant English / Simplified Chinese switching with lazy-loaded `zh-CN` dictionary and locale-aware date, distance, and weather formatting.

## Architecture

The Angular application under `src/app/` is organized into three layers:

- `src/app/core/`: Domain models (`models/`), singleton services (`services/` — partitioned v2 storage, IndexedDB media store, toast notifications, i18n, weather, geocoding, routing, currency, theme, units, PWA), bilingual dictionaries (`i18n/`), and pure utilities (`utils/` — dates, geo, ICS, Markdown sanitization, form validators, revivers, domain helpers).
- `src/app/shared/components/`: Reusable UI building blocks (`map/` with split layers/popups/types, `modal-shell/`, `header-actions/`, `toast-bar/`, `trip-form-modal/`).
- `src/app/features/`: Lazy-loaded route features:
  - `dashboard/` — Atlas overview with extracted journeys list, bucket lists, calendar views, and bucket list modals.
  - `trip-details/` — Full trip dossier and planner workspace decomposed into focused sub-components (route timeline, weather card, itinerary/packing/budget/documents/links/photos tabs, lightboxes, print sheet, and entity modals).

## Local Development

**Prerequisites:** Node.js `^22.22.3 || ^24.15.0 || >=26.0.0`

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the dev server:
   ```bash
   npm start
   ```
   (Or run `npm run dev` to bind to `0.0.0.0:3000`.)
3. Run checks:
   ```bash
   npm run lint
   npx ng test --watch=false
   npm run build
   ```
