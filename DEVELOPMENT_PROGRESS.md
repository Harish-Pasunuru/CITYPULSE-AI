# Development progress

Single codebase: `citypulse-ai/`. No alternative versions or parallel projects are created. Each phase is
completed and verified before the next begins, and the user approves the transition.

Status key: `[x]` done and verified · `[ ]` not started · `[~]` in progress.

## Phase 0 — Import and audit

- [x] Located the CITYPULSE AI ZIP in Google Drive and downloaded it.
- [x] Extracted the archive to `citypulse-ai/`; confirmed 77 source files.
- [x] Mapped the folder structure and identified the stack (Next.js 16 App Router, React 19, TypeScript, Tailwind 4,
      Three.js/R3F, Zustand, Drizzle, Vitest).
- [x] Audited the build, database handling and dependency installation.
- [x] Preserved the original ZIP unchanged as a backup.

## Phase 1 — Technical foundation correction

- [x] Removed the mandatory `DATABASE_URL` requirement; the database is now optional and lazily initialised.
- [x] `/api/health` reports `not-configured` (HTTP 200), `connected` (HTTP 200) or `failed` (HTTP 500) honestly.
- [x] `npm run build` succeeds with `DATABASE_URL` unset and without dummy credentials.
- [x] Declared `vite` explicitly for Vitest 5; removed the temporary `--no-save` workaround.
- [x] Declared Node `>=22.12.0` in `engines` and `.nvmrc`; documented the Node 22 LTS requirement.
- [x] Generated and retained `package-lock.json`; `npm ci` installs reproducibly.
- [x] Re-ran the full verification suite: `npm ci`, lint, `tsc --noEmit`, Vitest (62 tests) and production build.
- [x] Verified `/`, `/api/weather`, `/api/earthquakes` and the `/api/health` success/failure paths.
- [x] Updated `README.md`, `TEST_REPORT.md`, `REQUIREMENTS_CHECKLIST.md` and `.env.example`.
- [x] Started the production preview on port 3000; dashboard HTML returns HTTP 200.
- [x] Browser-level interaction testing was out of scope for this phase and is delivered in Phase 2 (Playwright
      + Chromium), which reports its results separately from unit tests.

**Phase 1 gate:** complete. Awaiting approval before any real-data or mobile work.

## Phase 2 — Dashboard functionality and browser verification

Scope: audit and repair the existing dashboard without redesigning it. No new weather providers, no GPS
integration, no replacement of the map system, no changes to the 3D scene's visual identity, no deployment,
and no claim that simulated disaster-risk values are validated predictions.

- [x] Preservation: all nine views (Command Center, 3D Simulator, Before / After, AI Solution Advisor,
      Earthquake Monitor, Cities & Map, Scenarios, Reports, Model & Data), the simulation engine, scenario
      persistence, notifications, settings and the guided presentation remain intact. No working feature was
      removed. Modified files are listed in `TEST_REPORT.md` §8.
- [x] Browser environment: Node 22.23.4 (declared `>=22.12.0`), Playwright 1.66.0 as a devDependency,
      Chromium 1259 (headless shell 160.0.8195.19) installed under `~/.cache/ms-playwright`; the lockfile
      records the dependency. Tests are executed and reported, not merely claimed.
- [x] Component audit: navigation, city selection and presets, weather and forecast, earthquake feed,
      risk indicators, geographic/3D visualisation, scenarios, simulation controls, sliders and dropdowns,
      recommendations, settings and LocalStorage persistence, and loading/empty/error states were exercised
      in Chromium.
- [x] Runtime verification: all nine views load with zero page errors and zero unexpected console errors; the
      only messages are pre-existing WebGL driver warnings (`THREE.Clock` deprecation, `PCFSoftShadowMap`
      removal, `GL ReadPixels` stall). No hydration errors, no React unmounting errors and no `removeChild`
      `NotFoundError` were observed, including during rapid navigation, dialog churn and fullscreen
      enter/exit.
- [x] Defects corrected:
      1. The 3D canvas kept its fullscreen drawing buffer (1366×768) after leaving fullscreen or resizing
         the window, overflowing its 446×520 container and leaving the city clipped or blank. A
         `ResizeObserver` in `CityViewport` now keeps the renderer size and the canvas element (100% of
         its container) in step with the layout; verified at fullscreen enter/exit and at five viewport
         sizes.
      2. The settings dialog's seven toggle switches had no accessible name (screen readers announced
         only "switch, on/off"). `Toggle` now passes `aria-label` from the visible label.
      3. An earlier sweep reported four unnamed simulator buttons; that was a false positive caused by
         closed `<details>` disclosures (their `innerText` is empty while collapsed). With the
         disclosures open the accessible names are "Use advisor suggestions", "Clear", "Save" and
         "Manage".
- [x] Simulation fidelity: changing rainfall intensity (50 → 100 mm/h) changes the rendered canvas and the
      readout; playing the clock advances the engine step and the displayed maximum depth (0.00 m at
      T+00:00 → 0.01 m at T+00:20), with the water layer pixels changing accordingly. Zone-depth controls,
      all six intervention sliders ("Use advisor suggestions" / "Clear"), the duration dropdown
      (30 min / 1 h / 3 h / 6 h) and keyboard adjustment of sliders were exercised.
- [x] Rainfall-intensity verification across the full range: the slider was driven to 0, 5, 20 and 50 mm/h
      (plus the 100 mm/h Extreme preset) in Chromium. Each value was confirmed from the on-screen
      "Rain: N mm/h" line, the clock advanced to T+00:10 under playback, and the rendered canvas hash
      differed for every intensity (995815212 / 2111149707 / 3087178290 / 3481601821 / 767933031),
      so the rain visualisation no longer saturates at the top of the slider. At 100 mm/h the engine
      reported peak water 44,82,759 m³ and, after 10 s of playback, water now 3,73,563 m³ with maximum
      depth 0.01 m; at 50 mm/h the peak was 19,82,759 m³. The visualisation now normalises against
      `PARAM_LIMITS.rainfallIntensityMmH.max` and maps the fraction through `0.15 + 0.85 × rain`.
- [x] Responsive verification at 1920×1080, 1366×768, 768×1024, 390×844 and 360×800: no horizontal page
      overflow (`scrollWidth === clientWidth`) in any view; the canvas matches its container at every
      size; no clipped charts or broken navigation. Hover-only tooltip bubbles can extend past the
      viewport edge (cosmetic, `pointer-events: none`).
- [x] API reliability: weather success, network abort, empty payload and HTTP failure all fall back to the
      bundled dated snapshot labelled "recorded, not live"; a malformed earthquake payload and a 500
      response fall back to the bundled earthquake snapshot; `/api/health` reports `not-configured` and
      `failed` honestly. No credentials or infrastructure details appear in responses.
- [x] Accessibility: visible focus rings, logical focus order, focus contained in dialogs, Escape closes
      dialogs, all controls named, reduced-motion mode removes ambient animation and collapses
      transitions.
- [x] Regression: 66 Vitest tests (62 existing + 4 new canvas-sizing tests), `npm run lint`,
      `npx tsc --noEmit` and `npm run build` all pass; see `TEST_REPORT.md` §8.
- [x] Final acceptance pass: `npx tsc --noEmit`, `npm run lint`, `npx vitest run` (7 files / 66 tests,
      0 failures) and `env -u DATABASE_URL npm run build` were re-run after the last source edits and
      all pass; the production preview was rebuilt and restarted, and `/` (HTTP 200) plus
      `/api/health` (`not-configured`) were re-verified.
- [x] Primary KPI legibility: the statistics grid rendered "19,82,759 m³" through `truncate` and
      ellipsised the unit (measured 142 px of content in a 105 px box). The value now wraps with
      `break-words`; the string is fully visible at 1366×768 and 390×844 with no overflow.
- [~] Known limitations (recorded, not hidden): development mode (`npm run dev`) could not complete
      hydration in this sandbox — the splash overlay never dismissed and HMR was blocked by the
      dev-server origin check — so interaction testing was performed against the production build on
      port 3000; the dev-mode behaviour is documented in `TEST_REPORT.md` §8.13. `npm ci` hangs in this
      sandbox's filesystem while
      `npm install --maxsockets=1` completes (the lockfile is unchanged and reproducible); the screenshot
      export cannot be observed as a download event in headless Chromium; frame-rate profiling is not
      meaningful under software rendering; fullscreen `Escape` is processed with a delay by headless
      Chromium (the canvas resizes correctly once fullscreen exits).

**Phase 2 gate:** complete; awaiting approval before Phase 3.

## Phase 3 — Location intelligence, worldwide search, smart UX, RoadGuard and real geographic 3D

Scope (approved brief): extend the existing application without rebuilding it. Nine checkpoints, A–F, delivered in
brief order; each checkpoint is saved and verified before the next begins.

### Checkpoint A — Worldwide search, GPS and a single active location

- [x] `src/lib/geolocation.ts` — permission-gated `detectCurrentLocation` (one-shot) and `watchCurrentLocation`
      (optional continuous monitoring) with timeouts, denial and unavailable handling. No coordinates are ever
      invented; failures return a typed `LocationError`.
- [x] `src/lib/geocoding.ts` + `src/app/api/geocoding/route.ts` — keyless Open-Meteo Geocoding search proxied through the
      server with a 10-minute TTL cache, a 7 s upstream timeout, zod validation and a 12-result cap.
- [x] `src/lib/location.ts` — one authoritative `ActiveLocation` (`locationFromProfile`, `locationFromSearch`,
      `locationFromReading`), haversine distance, nearest-preset matching (60 km) and label helpers. Timezone
      precedence: geocoding result → preset profile → UTC.
- [x] `src/store/appStore.ts` — `activeLocation` is the single source of truth; `setActiveLocation` resets
      simulation parameters when a preset is matched and keeps the grid otherwise; `setCity` keeps it in sync.
- [x] Weather requests are now coordinate-aware (`/api/weather?lat=&lon=`) and the cache is keyed by location id.
- [x] `src/components/location/LocationSelector.tsx` — search, GPS, presets and recent searches (max 6, versioned)
      with keyboard navigation, debounce, inline retryable errors and an explicit no-match state.
- [x] Verification: `npx tsc --noEmit` clean; `npm run lint` exit 0; production build exit 0.

### Checkpoint B — Compact hover descriptions on sidebar headings

- [x] `AppShell.tsx` — every sidebar button renders a `role="tooltip"` description on hover and focus
      (`aria-describedby`, `useId`), positioned left of the icon when the rail is collapsed and centred below
      otherwise. Descriptions live in `NAV_DESCRIPTIONS` keyed by `ViewId`, so adding a new view forces copy.
- [x] `nav-description` class added; collapsed rail keeps its `aria-current` and screen-reader label.

### Checkpoint C — Nine independent guided tours

- [x] `src/lib/tour/tours.ts` — nine `TourDefinition`s (4–9 steps each) that explain in-module controls; they are not a
      slideshow of navigation names.
- [x] `data-tour` anchors applied across all nine views (advisor, earthquakes, comparison, scenarios, reports, model,
      cities, simulator, command center).
- [x] `TourProvider` mounted at the app root; one tour at a time; 700 ms auto-start gating; completion/skip persisted
      under `citypulse.tourProgress` (versioned envelope).
- [x] `TourOverlay` — spotlight via a four-panel CSS mask, viewport-clamped popover, explanatory fallback when an
      anchor is absent, keyboard navigation and reduced-motion transitions.
- [x] Footer controls: “Skip all tours” and “Reset tour progress” (added to the overlay after the props existed but
      were not rendered).
- [x] `tourEngine.ts` keeps progress parsing, completion rules and the auto-start predicate free of React so they can be
      unit tested.
- [x] Browser verification (Playwright, production build): auto-start on first entry, step 1 → step 2 navigation,
      “Skip all tours” closes the tour and survives reload, “Reset tour progress” restores auto-start on reload,
      zero page errors.

### Checkpoint D — RoadGuard hazard notifications

- [x] `src/lib/roadguard.ts` — pure proximity logic: `filterNearbyHazards` (great-circle distance, expiry filter,
      deterministic ordering), `isHazardExpired`, `hazardNotificationKey` (`id:updatedAt` so one report notifies once),
      `countNearbyHazards`, `proximitySummary`, label helpers and `createDemoHazards` (three clearly synthetic fixtures).
- [x] `src/components/roadguard/RoadGuardPanel.tsx` — enable toggle, monitoring/position/last-fix/nearby status grid,
      radius selector, demonstration toggle, per-record verification labels and explicit “does not confirm the road is
      safe” copy.
- [x] `roadguard` slice in `appStore.ts` (`enabled`, `monitoring`, `hazards`, `fix`, `demo`).
- [x] Mounted in the Command Center and Cities views under `data-tour="roadguard"`.
- [x] Verification: 10 unit tests (distance, radius, expiry, de-duplication, labels, fixtures); browser check shows
      three demonstration records labelled “Demonstration record — not real data” with zero page errors.

### Checkpoint E — Real OSM-compatible footprints, roads, waterways and elevation

- [x] `src/lib/geo/overpass.ts` — bounded Overpass QL builder: a single small bounding box, `out geom` cap of
      1,200 buildings, 25 s query timeout, optional road/waterway classes.
- [x] `src/lib/geo/normalize.ts` — converts raw elements into the simulator's geographic model. Tagged heights are kept;
      a building with only `building:levels` gets `levels × 3.5 m`; an untagged building is explicitly *estimated*
      (`levels: null`) rather than presented as measured. Degenerate polygons are dropped.
- [x] `src/lib/geo/elevation.ts` — 6×6 elevation sampling through Open-Meteo's keyless elevation endpoint with bounded
      concurrency; failed samples stay `NaN` and the grid is marked unusable rather than interpolated silently.
- [x] `src/app/api/geographic/route.ts` — server-side proxy that centralises caching (5 min), a 30 s total budget,
      `OVERPASS_ENDPOINT`/`OVERPASS_FALLBACKS` overrides for self-hosted instances, and returns a structured partial
      dataset (with explanatory `notes`) instead of an opaque 500.
- [x] `src/lib/geo/geographic.ts` — client loader with session caching, abort support and payload validation.
- [x] `src/lib/geo/sceneMesh.ts` — merged Three.js geometries: extruded footprint walls and roofs, road ribbons whose
      width follows the road class, flat water polygons, and a displaced terrain grid. Buildings, roads and water
      replace the procedural placeholders when real data is available; the procedural city remains the simulation
      reference (zone model, not a basemap).
- [x] `SimulatorView` gained a “Real geographic data” switch; the dataset is refetched when the active location
      changes and cancelled on unmount, so a slow previous city cannot render under the new city's name.
- [x] Verification: 22 unit tests (query bounds, normalisation, elevation holes, mesh vertex counts, loader failures)
      plus 4 route-level tests; browser check against a local Overpass fixture rendered the footprints with zero page
      errors and produced a canvas hash distinct from the procedural city.

**Environment limitation (recorded, not hidden):** the sandbox's egress address is permanently banned from
`overpass-api.de`, and no public mirror reachable from this environment returned building data. The production
endpoint therefore reports `partial: true` with an explicit note and keeps the procedural city; `OVERPASS_ENDPOINT`
can point the app at a self-hosted or permitted instance without code changes. This is a data-source availability
limit, not a code path: the query, normalisation, mesh and rendering pipeline is exercised by the route tests and by
the fixture-backed browser check.

### Checkpoint F — Regression suite, documentation and deliverables

- [x] Existing 66 tests preserved; new suites added (`roadguard.test.ts`, `location.test.ts`, `geo.test.ts`,
      `geographic-route.test.ts`).
- [x] Full suite: 14 files / 131 tests passing; `tsc --noEmit` clean; `npx eslint .` 0 problems; production build exit 0.
- [x] Browser verification (production build, headless Chromium): tours, RoadGuard demonstration mode, geographic
      mode against a fixture Overpass, and responsive checks at 320/390/768 px with no horizontal overflow.
- [x] Documentation updated: `README.md`, `TEST_REPORT.md`, `REQUIREMENTS_CHECKLIST.md`, `DEVELOPMENT_PROGRESS.md`
      and this file.
- [x] Deliverables assembled: acceptance report, Phase 3 source archive and the single-file transfer bundle.

### Checkpoint G — Correction pass: one authoritative location model (post-review)

The Phase 3 review reported that the header location changed while the rest of the dashboard stayed on
Hyderabad. Root cause confirmed by inspection and reproduced in the browser: `useSimulationBundle()` keyed
the simulation on `cityId`, and `setActiveLocation()` only rewrote `cityId` when the new location matched a
bundled preset. A worldwide or GPS location therefore kept `cityId: "hyderabad"`, so every zone id, locality
and city label still came from Hyderabad's seeded model.

- [x] `getCityModelForLocation(location)` added in `src/lib/simulation/zones.ts`; `useSimulationBundle()` and
      `PresentationMode` now build the model from the active location. Presets keep their measured profiles;
      other locations reuse the nearest bundled profile's *assumed* parameters and are flagged
      `syntheticLocation`, so labels can say "representative zones" instead of implying measured data.
- [x] Zone ids are seeded from the location's own code (`loc:…` slug) — no `HYD-` ids survive a switch; tests
      assert 25 unique, correctly prefixed zones for Irkutsk and unchanged `HYD-` ids for Hyderabad.
- [x] `CityModel` is now a union of bundled `CityProfile` and `LocationCityProfile`; bundled preset
      behaviour is byte-for-byte unchanged.
- [x] `CityPlanMap`, `CityPreviewSVG`, `CityViewport`, `SimulatorView`, `CitiesView`, `AdvisorView`,
      `ComparisonView`, `ReportsView`, `ModelView` and `PresentationMode` all consume the location-derived model.

### Checkpoint H — Weather, labels and scenario memory

- [x] Weather heading in Command Center now uses the snapshot's own `locationName`
      (`Weather · Irkutsk`), never the simulation city; the subtitle no longer mixes
      `locationLabel(activeLocation)` with a preset name.
- [x] Bundled fallback snapshots are only used when the location actually *is* that preset. A worldwide or GPS
      location that fails (or runs in demo mode) now reports "no data" instead of a Hyderabad snapshot wearing
      another city's label; `api.ts` keeps the fallback documented.
- [x] `/api/geocoding` treats Open-Meteo's empty payload as a valid "no match" (`{results: []}`, HTTP 200)
      instead of a 502; `geocodingResponseSchema` defaults `results` to `[]`.
- [x] Spelling aliases (`Newyork` → `New York`, `Mahabubnagar` → `Mahbubnagar`) plus country abbreviations
      (UK, GB, USA, US, UAE) are normalised before search; the selector labels country context and warns when
      results span several countries. Nothing is auto-selected.
- [x] GPS readings without a bundled preset are labelled "Unresolved location" with real coordinates; coarse
      fixes (> 2 km) raise a warning toast. `detectCurrentLocation` now rejects (rather than throws) for
      unsupported browsers and validates latitude/longitude/accuracy bounds.
- [x] Scenarios persist a full `location` snapshot (`Scenario.location`) alongside the legacy `cityId`;
      `loadScenario` restores the coordinates and label, and `summariseScenario` builds the model from that
      snapshot. The persisted session also stores `location`, so a reload keeps an unresolved/worldwide place.

### Checkpoint I — Real-geographic control and simulator honesty

- [x] The simulator control is now one compact block titled "Real geographic data" with the description
      "Use actual buildings, roads and terrain where available.", a single aligned toggle, and five explicit
      statuses: Loading geographic data / Real geographic data available / Partial geographic coverage /
      Geographic data unavailable / Representative simulation mode.
- [x] Newly selected worldwide (search/GPS) locations start in real-geographic mode; bundled presets keep the
      user's preference. The preference is state, not an effect, so toggling off is never overridden.
- [x] Failure path offers Retry and an explicit "Representative simulation mode" button; partial coverage is
      labelled and keeps the procedural city as the simulation reference. HUD badges, bounds and
      "real footprints" markers appear only when that location's dataset is present — a dataset keyed to a
      previous location is discarded rather than rendered under the new city name.
- [x] Command Center preview now states which model it shows and that real footprints load in the simulator.

### Checkpoint J — RoadGuard discoverability, verification and evidence

- [x] RoadGuard remains inside the existing dashboard (no tenth sidebar module) and is reachable from the
      global header via a compact shield button that opens a status panel with Enable/Disable,
      monitoring state, location permission, position accuracy, last fix and nearby count.
- [x] Permission status is read through `geolocationPermissionStatus()` (never prompting) and shown in both the
      header panel and the Command Center card.
- [x] Demo mode continues to label fixtures as synthetic; the panel states GPS cannot detect submerged drains,
      that absence of records is not evidence of safety, and that the panel must not be used while driving.

## Cross-cutting

- [ ] Every external number keeps a source, date and confidence label.
- [x] Browser verification matrix (five viewport sizes, keyboard; touch gestures synthesised) executed in
      Phase 2; no remaining work for this item.
- [ ] Accessibility and reduced-motion checks after each interaction change.

## Phase 4F — AI live-integration finalization (12 Dec 2026)

- Added `react-markdown` and `remark-gfm`; assistant and Command Center analysis text now render headings,
  emphasis, lists, tables and paragraphs in the existing dark-cyan style. Raw HTML is skipped, links are
  handled by `react-markdown`, and long tables/code remain horizontally scrollable.
- Improved chat readability and scrolling, added a generation indicator and response-copy actions, and
  made a failed/cancelled user turn retry in place. Failed turns are excluded from later request history;
  sending another message is held until the failed turn is retried or the context is reset.
- Advisor chat is keyed to the selected location and current simulation, including active interventions;
  context changes unmount the chat and abort in-flight requests. The server validates that context and
  includes conversation history. A question naming another known city receives a mismatch explanation
  without a provider request.
- Geographic analysis explicitly forwards the currently selected location's geographic provider,
  feature counts, mapped/estimated building-height counts, land cover and elevation. Synthetic geometry,
  estimates and calculated simulation outputs are labelled separately. Command Center analysis displays
  the returned prompt/completion token usage.
- AI status now reads “Configured” until a successful provider call is recorded. Provider error bodies
  are not returned, provider response text redacts the configured API key, and the existing model,
  base URL and key configuration were not changed.
- Automated verification: `npm run typecheck`, `npm test` (142 tests), `npm run lint`, and `npm run build`
  all passed. New tests exercise safe GFM rendering, synthetic and real-geographic analysis context,
  usage tracking, city mismatch short-circuiting, status semantics and credential redaction.
- No live AiCredits request was made during this pass to avoid unneeded provider charges. Geographic
  analysis tests used a mocked OpenStreetMap fixture; an external geographic-provider fetch was not
  performed. The successful-provider marker is process-local and clears on restart.
