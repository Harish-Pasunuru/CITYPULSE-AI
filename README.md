# CITYPULSE AI

**Predict Risks. Simulate Impacts. Protect Cities.**

CITYPULSE AI is a browser-based urban intelligence command centre. It combines a transparent urban-waterlogging
simulation on a procedural 3D city, live weather from Open-Meteo, recorded USGS earthquake monitoring, explainable
infrastructure recommendations, synchronised before/after comparisons, scenario management, reports, and a guided
hackathon presentation mode. The core demonstration works fully offline and needs no login and no API key.

> **Honesty statement.** Every simulated number in this application is an illustrative output of a representative
> 5×5 zone model with synthetic parameters. The 3D city is procedurally generated. Live weather is an external
> forecast. Earthquake data is a recorded catalogue feed. CITYPULSE AI is not an official flood, earthquake or
> evacuation warning system. Each module labels which kind of data it shows.

---

## Quick start

Requirements: Node.js 22.12 or newer (the Node 22 LTS line; `.nvmrc` pins the major version), npm 10+, and no database.
PostgreSQL is optional and is used only by the optional `/api/health` database probe.

```bash
npm ci                            # reproducible install from the committed package-lock.json
cp .env.example .env.local        # optional: set DATABASE_URL if you want the health probe
npm run dev                       # http://localhost:3000
```

Other scripts:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server (Next.js) |
| `npm run build` | Production build |
| `npm run start` | Run the production build locally |
| `npm run lint` | ESLint (flat config, Next.js core web vitals + React hooks rules) |
| `npm run typecheck` | `tsc --noEmit` with strict TypeScript |
| `npm run test` | Vitest unit tests (62 tests, see `TEST_REPORT.md`) |

The phased roadmap for real geographic data, mobile location access, location-based weather and geography-based
3D simulation is tracked in `DEVELOPMENT_PROGRESS.md`.

### Optional database

The core application does not require a database. Cities, scenarios, preferences, caches and the last live
responses are stored in the browser under versioned LocalStorage envelopes (`src/lib/storage.ts`), so nothing is
lost when the optional database is absent.

`src/db/index.ts` initialises a PostgreSQL pool lazily: importing the module never connects and never throws.
`GET /api/health` reports the database's real state:

- no `DATABASE_URL` → HTTP 200 with `{ "ok": true, "database": { "configured": false, "status": "not-configured" } }`;
- configured and reachable → HTTP 200 with `"status": "connected"` after a real `select 1`;
- configured but unreachable → HTTP 500 with `"status": "failed"` and the underlying connection error.

The health route never reports a connection it did not perform. `npx drizzle-kit push` applies `src/db/schema.ts`
(currently an empty schema, because all user data lives in the browser).

## Deploy on Vercel

1. Import the repository in Vercel. The framework preset is Next.js and `vercel.json` sets the install and build commands.
2. `DATABASE_URL` is optional. Add it only if you want the health route to probe PostgreSQL; the build and the
   application run without it.
3. No other secrets are needed. The weather and earthquake proxies call public endpoints without keys.

## Premium upgrade (latest iteration)

This iteration upgrades the existing application in place; the simulation engine, data integrations and
storage formats are unchanged.

- **Dashboard** (`src/views/CommandCenter.tsx`): compact five-column KPI strip with animated counters, a fitted
  isometric city preview, an interactive plan map, a rainfall profile, a risk-distribution donut plus depth-class
  bars, a richer weather card with a 7-day strip, recommendations, conservation status and notifications.
- **3D city** (`src/components/city3d/buildCity.ts`, `CityScene.tsx`): nine building categories with pitched/dome/flat
  roofs, stepped crowns, podiums, L-shaped wings, balconies, rooftop tanks, AC units, solar panels and entrances;
  lane markings and footpaths on every street; signals and zebra crossings; two flyovers with rails; open stormwater
  channels; lake banks and park paths; ~40 animated vehicles. `Sky`, fog and a day/night mode with lit windows and
  streetlights. Rain particles, drifting cloud decks and splash rings follow the scenario clock.
- **Water**: transparent physical material with ripple normals, two opacity bands, smooth level transitions, and a
  clearly labelled ×10 draw scale (true depths are always shown in the panels and legend).
- **Viewport** (`CityViewport.tsx`): compact, collapsible floating panels (info strip, camera toolbar, quality,
  day/night, legend, layers). In fullscreen only these small panels remain, `pointer-events-none` wrappers let orbit,
  pan, zoom and picking work on the whole canvas, and Escape exits.
- **Simulator**: collapsible left/right panels, mobile control sheets, rain status, richer inspection.
- **Comparison**: three modes — two synchronised canvases (shared camera bus), split slider, or single-viewport
  toggle for low-performance devices — with before/after labels, delta table, vulnerability and road tables.
- **Advisor**: each suggestion now shows a model-measured effect (engine re-run with only that intervention),
  contributing parameters, priority, assumptions and an "Apply to scenario" action.
- **Cities**: representative plan map (depth / elevation / base), national schematic overview, 7-day forecast.
- **Earthquakes**: time-window filter and an explicitly educational distance view. No prediction claims.
- **Notifications**: derived severity labels and an unread filter. **Settings**: 3D day/night preference.
- **Persistence**: the selected city, view and sidebar state are stored in a versioned session envelope, so a refresh
  returns to the same city. Default city remains Hyderabad.
- **Motion**: Framer Motion page transitions and ambient CSS lighting, all disabled or simplified under reduced motion.
- **Tests**: 62 unit tests — the 58 existing suites plus four covering optional database configuration
  (`src/__tests__/database.test.ts`). Browser audit results are in `TEST_REPORT.md`.

## Architecture

```
src/
  app/                    Next.js App Router entry, favicon (icon.svg), global styles, API proxies
    api/weather           Server proxy for Open-Meteo (validated, 10-min cache, 8 s timeout)
    api/earthquakes       Server proxy for the USGS M4.5+ 7-day GeoJSON feed (5-min cache)
    api/health            Optional database probe (Drizzle + Postgres; no database required)
  lib/                    Pure domain logic (no React)
    simulation/zones.ts   Deterministic 5×5 zone generator (seeded PRNG, 10 city profiles)
    simulation/engine.ts  Centralised waterlogging engine, fixed 5-min steps, conservation checks
    simulation/presets.ts Rain presets, parameter limits, zod validation schemas
    risk.ts               Configurable depth / road-access / vulnerability classification
    recommendations.ts    Explainable rule-based advisor and intervention builder
    scenarios.ts          Scenario schema, validation, CSV/JSON import & export, summaries
    reports.ts            Report model built from the same engine results
    storage.ts            Versioned LocalStorage envelopes ({ schemaVersion, savedAt, data })
    preferences.ts        User preference schema with per-field recovery
    schemas.ts            zod schemas for every external response and cache entry
    api.ts                Client API service: timeout, cancellation, validation, honest status
    demo.ts               Bundled offline snapshots (Open-Meteo + USGS), labelled with capture date
    cities.ts             10 city presets (coordinates, DEM elevation, synthetic means)
  store/appStore.ts       Single Zustand store (city, parameters, timeline, selection, layers, scenarios,
                          preferences, data states, notifications, toasts, presentation)
  hooks/useSimulation.ts  Memoised simulation bundle shared by every module (no duplicate calculations)
  components/
    city3d/buildCity.ts   Pure procedural geometry (buildings, roads, trees, vehicles, bridges, ponds)
    city3d/CityScene.tsx  React Three Fiber scene with InstancedMesh, clipping for comparison, camera rig
    city3d/CityViewport   Canvas shell: camera toolbar, layers, legend, intro, WebGL fallback, screenshot
    ui/                   Buttons, sliders, toggles, dropdowns, tabs, dialogs, toasts, data cards
    charts/Charts.tsx     Reusable SVG line chart, heat grid, schematic map, bar rows
    layout/               App shell, command palette, notifications, settings
    presentation/         Guided hackathon demonstration (real features, presenter notes)
  views/                  Command Center, 3D Simulator, Before/After, Advisor, Earthquakes,
                          Cities & Map, Scenarios, Reports, Model & Data
  data/                   Offline snapshots (weather-snapshot.json, usgs-snapshot.json)
  __tests__/              Vitest suites (engine, risk, recommendations, storage, scenarios, APIs)
```

### Key decisions

- **Framework.** The brief describes a React + Vite project. This codebase runs on the provided Next.js 16 App
  Router template (React 19, TypeScript, Tailwind v4, Drizzle, PostgreSQL), which the platform builds and starts, and
  which deploys to Vercel. The UI is client-rendered React, and heavy 3D and comparison modules are lazy-loaded with
  `next/dynamic`. A separate Vite build was not added, to keep one codebase and one toolchain.
- **State.** One Zustand store holds all shared state. Simulation results are *derived*, not stored: `useSimulationBundle`
  computes baseline and scenario results once per unique input and caches them, so the dashboard, charts, 3D scene,
  advisor, comparison, scenarios and reports read identical numbers.
- **Engine independence.** `runSimulation` is a pure function with no React or Three.js imports. It is deterministic,
  validates inputs with zod (negative values throw), and checks water balance at every step.
- **Data honesty.** Every external value is validated with zod. Connection status shows `connected` only after a
  validated success. Failures fall back to cached live data (`cached`) or to the bundled dated snapshot (`demo`, or
  `offline` / `api-unavailable` when the request failed with no cache). Each data card shows its source, last successful
  update, origin and refresh action.
- **Persistence.** Scenarios, preferences and the last live responses are stored in LocalStorage under versioned
  envelopes. Invalid entries are skipped with a notification, and valid entries still load.
- **3D.** The city is generated procedurally (no external 3D assets). Buildings, roads, trees and vehicles use
  `InstancedMesh`, and the zone grid drives terrain, water depth, risk tints, drainage links and hypothetical
  interventions.

## Data sources and labels

| Data | Status | Where it appears |
| --- | --- | --- |
| Weather (current + 24 h) | Verified external data (Open-Meteo, no key). Bundled snapshot is labelled with its capture date. | Command Center, Cities & Map |
| Earthquakes (M4.5+, 7 days) | Recorded USGS catalogue data. Bundled snapshot labelled. Not an alert. | Earthquake Monitor, Command Center |
| City-centre coordinates | Approximate public reference values, rounded | City presets, map |
| City DEM elevation | Verified Open-Meteo DEM value | City presets, model |
| Building footprints, roads, waterways (optional) | OpenStreetMap via Overpass, normalised and bounded; heights only when tagged (otherwise explicitly estimated) | 3D Simulator in “real geographic data” mode |
| Zone parameters, relief, buildings, roads, drains | **Synthetic / procedural** | 3D city, simulation |
| Interventions | **Hypothetical** virtual changes | Advisor, Before/After |

See `MODEL_ASSUMPTIONS.md` for every equation and parameter, and `REQUIREMENTS_CHECKLIST.md` for what is and is not
implemented. The optional geographic layer is strictly additive: when Overpass is unreachable the simulator keeps the
procedural city and says so; no synthetic footprint is ever presented as real.

## Phase 3 — Location intelligence, guided tours, RoadGuard and geographic 3D

- **One active location.** `activeLocation` in the app store is the single source of truth for the top bar, the
  Command Center, the simulator, weather and cities. Search uses Open-Meteo Geocoding (keyless); GPS is opt-in and
  permission-gated, with one-shot and optional continuous monitoring. The simulation model is derived from that
  location: bundled presets keep their measured profiles, while any other place gets a deterministic,
  clearly labelled representative model — zones are re-seeded for that place, so switching cities never leaves the
  previous city's zone ids or labels behind.
- **Nine guided tours.** Each module has its own tour that explains its in-module controls, with keyboard navigation,
  a spotlight that clamps to the viewport and persisted completion. “Skip all tours” and “Reset tour progress” live in
  the tour footer.
- **RoadGuard.** Proximity awareness over *reported* hazard records, never detection: GPS cannot see an
  underwater drain. Records are labelled verified / unverified community / demonstration, and demonstration fixtures
  are always marked synthetic. The panel states plainly that it does not confirm the road is safe.
- **Geographic 3D (optional).** A bounded Overpass query returns real footprints, roads and waterways; Open-Meteo
  elevation supplies a coarse terrain grid. The simulator can render them instead of the procedural city. The
  simulation itself still runs on the zone model — real geometry changes the picture, not the hydrology. A newly
  selected worldwide location starts in real-geographic mode; failures offer an explicit “Representative
  simulation mode” rather than silently substituting another city's data.

## Accessibility and responsive design

- Keyboard: every control is a native button, input or range; visible focus rings; Ctrl+K command palette; Escape closes
  dialogs and drawers; arrow keys move in the palette and tabs.
- Reduced motion: follows the operating-system setting by default, with an explicit override in Settings.
- Responsive layout: sidebar collapses on desktop and becomes a drawer on mobile; the simulator stacks its controls
  under the viewport on small screens; touch orbit and pinch zoom are provided by the 3D controls.
- WebGL fallback: when WebGL is unavailable, the same zone results are shown as an accessible 2D grid.

## Limitations

See `REQUIREMENTS_CHECKLIST.md` (section "Not completed or partial") and `TEST_REPORT.md` for the verification status.
Browser checks are reported separately from unit tests: Playwright/Chromium runs against the production build covered
the tour lifecycle, RoadGuard demonstration mode, geographic mode (with a fixture Overpass source) and responsive
layouts at 320, 390 and 768 px. The sandbox's egress address is blocked by the public Overpass instance, so live
footprints could not be fetched here; the pipeline is covered by route tests and by the fixture-backed browser run.
