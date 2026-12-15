# Requirements checklist

Status key: **Done** = implemented and exercised by code paths and unit tests where applicable.
**Partial** = implemented with a documented deviation or limitation. **Not done** = not implemented.
Browser-level verification is listed separately in `TEST_REPORT.md`.

> **Scope note.** The brief refers to an "original 24-section master specification". That document was not supplied
> with this task. This checklist therefore covers the extension sections **25–35** in full, and it states the
> platform constraints that affect them. No original section is claimed as complete without its text.

## Platform and deviations (read first)

| Item | Status | Note |
| --- | --- | --- |
| React + TypeScript | Done | React 19 + TypeScript (strict). |
| Vite build | Partial | The provided template is Next.js 16 App Router. Next.js builds the app and deploys to Vercel. No separate Vite config was added, so one toolchain serves both the dev server and production. |
| Drizzle ORM + PostgreSQL | Optional | PostgreSQL is wired only for `/api/health`. The pool is created lazily, so the build and the application run without `DATABASE_URL`; the schema is empty because user data is kept in the browser (versioned LocalStorage). |
| Single project, single archive | Done | One project directory (`citypulse-ai/` inside the ZIP). No alternative variants. |
| Final ZIP | Done | `CITYPULSE_AI_FINAL.zip` (see `TEST_REPORT.md` for the exact contents and exclusions). |

## 25. Premium product identity and visual direction

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Cyan lightning-inspired logo, geometric identity | Done | `CityPulseMark` (hexagon with bolt), used in sidebar, splash, favicon. |
| Tagline "Predict Risks. Simulate Impacts. Protect Cities." | Done | Splash, sidebar header, metadata. |
| Matching favicon | Done | `src/app/icon.svg`. |
| Consistent branding | Done | Shared logo, colours, typography across views. |
| Space Grotesk headings, Inter interface text | Done | Self-hosted through `@fontsource` packages (no network font download at build time). |
| Short loading screen, then direct entry to command centre | Done | `Splash` (≈ 1.9 s; 0.25 s with reduced motion). No marketing landing page. |
| Deep navy background, subtle cyan ambient light, layered depth | Done | `.ambient-bg`, radial glows, geo grid. |
| Glass panels with restrained gradient borders | Done | `.glass` with masked gradient border. |
| Soft radial glows behind visualisations | Done | `glow-radial` behind the 3D viewport. |
| Animated connection status indicators | Done | `StatusPill` with pulsing dot for loading and connected. |
| Avoid excessive neon, oversized headings | Done | Accent colour is used sparingly. |
| Impressive on first open | Partial | Designed for it; not visually reviewed in a browser in this environment. |

## 26. Advanced button design and micro-interactions

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Primary buttons: cyan→blue gradient, rounded, glow, animated gradient, hover elevation, icon movement, press scale, loading indicator, disabled state, focus ring | Done | `.btn-primary`, `Button` with `loading`, `:active` scale, `.btn-arrow` nudge. |
| Secondary buttons: glass, thin borders, hover illumination | Done | `.btn-secondary`. |
| Interactive cards: lift, border, glow, icon animation, contextual actions | Done | `.card-lift`, `DataCard` refresh actions. |
| Sidebar: animated active indicator, cyan highlight, hover, icon motion, collapsible, tooltips when collapsed, mobile drawer, persistent state | Partial | All implemented. The active page is not restored after a full page reload (it resets to Command Center). |
| Animated dropdowns, tabs, tooltips, toasts | Done | `Dropdown` (keyboard), `Tabs` (arrow keys), `Tooltip`, `ToastViewport`. |
| Premium confirmation dialogs | Done | `ConfirmDialog` (used for scenario delete and settings reset). |
| Functional loading states | Done | Skeletons and spinners in data cards, views, buttons. |
| Touch feedback | Partial | Press scale and touch-friendly hit areas; not device-tested. |
| Custom sliders and toggles | Done | `.cp-range` with live fill, `.switch` role=switch. |
| Animated progress indicators | Done | `ProgressBar`, progress bars in presentation mode and timeline. |
| Animations purposeful, accessible, not interfering with data | Done | Reduced-motion aware; no animation on chart values. |

## 27. Ultra-detailed 3D city environment

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Procedural, Hyderabad-inspired city | Done | Procedural from the zone model. Localities are representative labels only. |
| Houses, apartments, offices, skyscrapers, shopping, hospitals, schools, public buildings, parking | Done | Nine categories in `KIND_CONFIG`. Hospitals and schools are representative, not verified facilities. |
| Windows, balconies, rooftop tanks, AC units, entrances, glass facades, rooftop solar, varied heights and footprints | Done | Facade texture with window grid, balcony slabs, tanks, AC, solar tilt, entrance doors, glass material on skyscrapers and offices. |
| Instanced geometry and lightweight procedural textures | Done | `InstancedMesh` throughout; canvas-generated facade texture. |
| Main, secondary and residential roads, intersections, lane markings, zebra crossings, footpaths | Partial | Road classes and lane markings done; zebra on arterial intersections; footpaths along arterials only. |
| Traffic signals, streetlights, bus stops, parked vehicles, moving vehicles | Done | Signals and lamp poles at arterial junctions; bus stops; 36 animated vehicles (14 in low quality). |
| Bridges and flyovers | Done | Two flyovers with pillars. |
| Trees of different sizes, parks, green spaces, grass | Done | Trunk and crown instances with size variation; park tiles in green blocks. |
| Water bodies, lakes, retention ponds | Partial | Three representative static water bodies. They are existing features in the model, not simulated. |
| Drainage channels, drainage junctions | Partial | Drainage network links and junction markers in the Drainage layer. Channels are not drawn as separate geometry. |
| Elevated and low-lying terrain, terrain transitions | Done | Basin plus seeded noise, vertex-coloured terrain. |
| Stormwater drains, retention basins, permeable pavement, rainwater harvesting | Partial | Represented by the engine and by hypothetical overlays (basins, permeable tint, tanks). Existing permeable pavement is not drawn as distinct geometry. |
| Distinguish existing representative infrastructure from hypothetical improvements | Done | Hypothetical layer is cyan-coded and labelled; legend and inspector say "hypothetical". |
| Physically based materials | Partial | Standard PBR-style materials (roughness, metalness). No environment map or image-based lighting. |
| Directional sunlight, ambient light, soft shadows | Done | Directional light with 2048 shadow map (off in Low quality). |
| Atmospheric fog, sky gradients | Partial | Fog implemented. The sky gradient is a CSS background behind a transparent canvas, not a physical sky model. |
| Contact shadows | Not done | Not implemented. |
| Reflective water highlights | Partial | Low roughness and metalness on water. No real-time reflections. |
| Adaptive rendering quality | Done | Low / Balanced / High setting plus a one-time automatic step-down when frame rate is low. |
| No downloaded third-party 3D models | Done | All geometry is procedural. |
| Impressive isometric overview, cinematic intro with skip, no replay on page change | Done | 4.6 s intro, **Skip intro** button, plays once per session (store flag). |

## 28. Professional 3D simulator workspace

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Left panel: presets, rainfall, environmental, drainage, terrain, interventions | Done | Disclosures in the simulator. |
| Centre: large 3D viewport, floating camera toolbar, status, simulated time, legend, selection highlight | Done | `CityViewport`. Status badge and time in the centre column; legend in the viewport. |
| Right panel: live statistics, selected zone, depth, risk classification, drainage performance, recommendations | Done | Right column. |
| Bottom panel: timeline, play/pause, reset, speed, scenario duration, position indicator | Done | Timeline panel with chart and seek. |
| Camera: isometric, top-down, street-level, free orbit, zoom in/out, reset, fullscreen, rendering quality, screenshot | Partial | All present. "Free orbit" toggles slow auto-rotate; manual orbit is always available. |
| Layers: standard, terrain elevation, flood risk, water depth, drainage network, building vulnerability, road accessibility, infrastructure improvements | Done | Seven toggles plus standard base. Legends show units and thresholds. |
| Object inspection: highlight, panel, zone, elevation, depth, risk factors, interventions, close | Partial | Inspector appears in the right column (not a floating panel over the viewport). Synchronised with the timeline. |
| Mobile: full-width viewport, collapsible control sheets, touch orbit, pinch zoom, accessible controls | Partial | Stacked layout with disclosures; touch controls from OrbitControls. Not verified on devices. |

## 29. Multi-city intelligence system

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| At least ten city presets | Done | Hyderabad, Mumbai, Chennai, Bengaluru, Delhi, Kolkata, Pune, Ahmedabad, Kochi, Visakhapatnam. |
| Searchable city selection | Done | Cities & Map search, command palette, top-bar selector. |
| Coordinates, city-specific weather and map positioning | Done | Coordinates shown; weather requested per city; schematic map. Map is not a basemap. |
| Representative locality datasets, city-specific simulation configuration | Done | 12 localities per city; per-city synthetic means and defaults. |
| Global city state shared across modules | Done | `cityId` in the store and `useSimulationBundle`. |
| Hyderabad default | Done | |
| 5×5 grid, ≥ 25 zones with ID, position, elevation, area, density, permeability, drainage capacity and blockage, storage, volume, depth, vulnerability | Done | All fields in `ZoneBase` / `ZoneOutcome`. |
| Other cities use documented assumptions | Done | `MODEL_ASSUMPTIONS.md`, city notes in the UI. |
| Do not rename the same dataset when switching city | Done | Each city has its own seeded zones (tested: 10 distinct elevation signatures). |
| Distinguish verified from synthetic | Done | Provenance tables on Cities and Model pages; labels in every module. |

## 30. Advanced simulation engine and environmental controls

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Centralised, reusable engine independent of rendering | Done | `src/lib/simulation/engine.ts`, no React or Three imports. |
| Dashboard, charts, maps, advisor and reports consume the same results | Done | `useSimulationBundle`. |
| Controls: rainfall intensity and duration, drainage capacity and blockage, permeability, infiltration, terrain elevation, storage, green coverage, speed | Done | All present. |
| Presets: light, moderate, heavy, extreme, custom, with numerical assumptions | Done | Assumptions listed in the simulator and the Model page. |
| Timeline 30 min, 1 h, 3 h, 6 h | Done | |
| Not described as verified future forecasts | Done | Labels state "illustrative" and "not a forecast". |
| Fixed time steps, consistent units, deterministic, accumulation, infiltration, drainage removal, storage, redistribution | Done | Fixed 5-min steps; SI units; no randomness. |
| Water-volume conservation checks, non-negative volumes, reproducible results | Done | Per-step residual; tests. |
| Equations and assumptions in README and in-app | Done | `MODEL_ASSUMPTIONS.md`, Model & Data page. |
| Road accessibility classes (low, moderate, high, potentially inaccessible) | Done | `classifyRoadAccess`, configurable thresholds. |
| Never described as verified road safety or evacuation guidance | Done | Labels and disclaimers on road views. |

## 31. Advanced before and after comparison

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Two synchronised 3D views with identical camera | Partial | Implemented as **one** shared camera and scene in which the before and after water and risk layers are clipped at a movable split plane. This guarantees identical camera positioning but is not two separate canvases. |
| Synchronised orbit and zoom, identical rainfall and starting terrain | Done | Same camera; identical rainfall parameters and terrain. |
| Before and after infrastructure parameters | Done | Baseline (no interventions) vs scenario (interventions). |
| Side-by-side risk visualisation and interactive split slider | Done | Split slider and side-by-side zone heat grids. |
| Fullscreen comparison | Done | Fullscreen button on the comparison view. |
| Virtual interventions (drainage, blockage, green, permeability, storage, harvesting) and their 3D representation | Done | Six sliders; overlays for basins, tanks, permeable and green tints. |
| Metrics: total water, max depth, average depth, affected zones, road accessibility, vulnerability change | Done | Table from the engine. |
| Calculated by the engine; no hard-coded improvement percentages | Done | `COMPARISON_METRICS`; tested. |
| Assumptions and limitations beside results | Done | Panel beside the table. |
| Low-performance mode with a before/after toggle | Done | Toggle switches to one viewport. |

## 32. Smart command center enhancements

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Command palette, Ctrl+K / Cmd+K, navigate, cities, simulator, scenarios, reports, demo | Done | `CommandPalette` with keyboard support. |
| Global settings: rendering quality, reduced motion, temperature, measurement, map layers, demo mode, reset, persistence | Done | `SettingsDialog`; persisted with a versioned envelope. |
| Data connection indicators: connected, loading, cached, offline, API unavailable (plus demo) | Done | `StatusPill`. Connected only after a validated response. |
| Data freshness on every external card: source, last successful update, refresh, loading, error, cached/demo status | Done | `DataCard`. |
| Scenario management: create, name, save, duplicate, load, delete with confirmation, compare, export | Done | Scenarios view; up to 3 compared. |
| Versioned LocalStorage scenario history and validated import | Done | Schema v1; zod validation; invalid entries skipped. |
| Notifications: bell, unread count, expandable panel, source labels, timestamps, mark read, mark all, category filters | Done | `NotificationPanel`. |
| No fabricated official warnings | Done | All notifications are app or data-state messages. |

## 33. Hackathon presentation experience

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Guided sequence covering the 14 demo stages | Done | `PresentationMode`; each step runs real app actions. |
| Next / previous, skip, restart, progress, fullscreen | Done | |
| Offline demonstration dataset, clearly labelled | Done | Bundled weather and USGS snapshots, dated and labelled. |
| Short presenter notes per stage | Done | Notes in the panel and in `DEMO_GUIDE.md`. |
| Presenter can exit guided mode and interact freely | Done | "Exit guided mode"; reopen from the top bar. |
| No API key, no login, no unavailable external 3D assets needed for the core demo | Done | |
| Errors in external services do not crash the app | Done | Error boundaries per module; fallback data paths; tested. |

## 34. Strict architecture, testing and quality control

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| One centralised state architecture | Done | Zustand store. |
| Shared state: city, weather, parameters, results, timeline, selection, interventions, scenarios, comparison, alerts, preferences | Done | Results are derived via the memoised bundle; not duplicated. |
| Strict TypeScript | Done | `strict: true`; `tsc --noEmit` passes. |
| Optional database configuration | Done | Lazy pool; no import-time connection; `/api/health` distinguishes `not-configured` (200), `connected` (200) and `failed` (500); production build passes without `DATABASE_URL`; four tests in `src/__tests__/database.test.ts`. |
| Reproducible dependency installation | Done | `package-lock.json` committed and `npm ci` verified; `vite` declared explicitly for Vitest 5; Node `>=22.12.0` declared in `engines` and `.nvmrc`. |
| Modular reusable components, centralised API service, simulation engine, recommendation engine | Done | See README architecture. |
| Reusable charts, maps, 3D geometry | Done | `Charts.tsx`, `SchematicMap`, `Instanced`, `buildCity.ts`. |
| Versioned storage, error boundaries, request cancellation, API validation | Done | `storage.ts`, `ErrorBoundary`, `fetchValidated` with `AbortController`, zod. |
| Keyboard navigation | Partial | Native controls, focus rings, palette and tabs. A full keyboard audit of the 3D canvas was not performed; the canvas is supplemented by buttons and the 2D grid. |
| Resource cleanup | Done | Geometry disposed on unmount; timers and intervals cleared; event listeners removed. |
| Lazy loading for heavy modules | Done | Simulator and comparison via `next/dynamic` with `ssr: false`. |
| Automated tests (zero/normal/extreme rain, negative input, conservation, drainage, infiltration, storage, redistribution, determinism, risk, road classes, recommendations, comparison, city sync, scenario persistence, invalid-scenario recovery, report consistency, API failure, offline demo) | Done | 62 Vitest tests: the 58 feature tests above plus four optional-database tests (`database.test.ts`). |
| Browser verification (navigation, buttons, sliders, dropdowns, city switching, camera, inspection, timeline, layers, interventions, comparison, notifications, settings persistence, CSV downloads, print, mobile navigation, WebGL fallback) | **Not done in this environment** | No browser automation was run. The behaviour is implemented and type-checked; it has not been exercised in a browser. |
| Responsive layouts at 320×568, 375×667, 390×844, 768×1024, 1024×768, 1366×768, 1920×1080 | **Not done** | Layout uses responsive Tailwind breakpoints, but the seven sizes were not visually verified. |
| `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, `npm run build` | Done | Clean install from the committed lockfile; lint, typecheck and 62 tests pass; production build passes with `DATABASE_URL` unset. Results in `TEST_REPORT.md`. |

## 35. Single project and final ZIP delivery

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Exactly one application; no alternatives | Done | |
| Fresh implementation; one project directory across phases | Done | |
| Master checklist covering sections | Done | This file. |
| ZIP named `CITYPULSE_AI_FINAL.zip` with root `citypulse-ai/` | Done | See `TEST_REPORT.md`. |
| Includes source, API routes, assets, procedural 3D, geographic and offline datasets, engine, recommendations, tests, package.json, lockfile, Vite-equivalent config (Next.js config), TypeScript, Tailwind, ESLint, Vercel config, `.env.example`, `.gitignore`, README, DEMO_GUIDE, MODEL_ASSUMPTIONS, REQUIREMENTS_CHECKLIST, TEST_REPORT | Done | Excludes `node_modules`, `.next`, `.env`, build caches and temporary files. |
| Vite configuration | Not applicable | Next.js configuration (`next.config.ts`) is used instead; see "Platform and deviations". |
| Start with `npm run dev`; build with `npm run build` | Done | |
| Deploy to Vercel | Done (configuration) | `vercel.json`. Not deployed from this environment. |

## Phase 3 extension — location intelligence, worldwide search, smart UX, RoadGuard and real geographic 3D

| Requirement | Status | Implementation / note |
| --- | --- | --- |
| Permission-gated GPS, one-shot and optional continuous monitoring | Done | `src/lib/geolocation.ts`; permission is requested only from an explicit user action, never on first paint; denial, timeout and unavailable states are typed and surfaced in the selector |
| Worldwide city search via Open-Meteo Geocoding | Done | Server proxy with TTL cache, timeout, zod validation and a 12-result cap; replaces the fixed city list for search (presets remain as shortcuts) |
| One authoritative active location across nine modules | Done | `activeLocation` in the app store; weather requests are coordinate-aware and cached by location id |
| Compact hover descriptions on sidebar module headings | Done | `NAV_DESCRIPTIONS` + `role="tooltip"` on hover/focus, `aria-describedby`, left-of-icon placement when collapsed |
| Nine independent guided tours | Done | `src/lib/tour/tours.ts` (4–9 steps each) with in-module anchors; one tour at a time; completion/skip persisted; skip-all and reset controls |
| RoadGuard hazard notifications | Done (demonstration data labelled) | Proximity over reported records only; verified / unverified community / demonstration classes; never presented as detection or as proof of safety |
| Real OSM-compatible footprints, roads, waterways and elevation | Partial | Implemented end to end (bounded Overpass query → normalisation → merged meshes; Open-Meteo elevation grid). Live fetch is blocked in this sandbox by the public Overpass instance's IP ban; `OVERPASS_ENDPOINT` allows a permitted or self-hosted instance. No synthetic footprint is rendered or presented as real |
| Dynamic geographic 3D reload per selected city | Done | The simulator refetches on location change, cancels in-flight requests and falls back to the procedural city on failure |
| Regression plus new tests | Done | 66 pre-existing tests preserved; 65 new tests across eight suites (131 total, see TEST_REPORT §10) |
| Full documentation | Done | README, TEST_REPORT §9, this checklist and DEVELOPMENT_PROGRESS updated |

### Correction pass (post-review, 11 Dec 2026)

| Reported defect | Status | Fix and evidence |
| --- | --- | --- |
| Duplicate location selectors | Fixed | Command Center's second `<LocationSelector variant="panel" />` removed; the global header selector remains, restyled (compact height, aligned chevron, responsive width). Browser: exactly one "Active location…" button on Command Center |
| Global location synchronisation | Fixed | `useSimulationBundle()` / `computeBundle()` now derive the model from `activeLocation` via `getCityModelForLocation`; every module consumes that bundle. Presets keep measured profiles; other locations are labelled representative. Scenario and session persistence store the location snapshot |
| Weather / label mismatch | Fixed | Weather heading uses the snapshot's own `locationName`; bundled snapshots are only substituted for the matching preset; coordinate-aware requests and per-location cache keys; empty geocoding payloads no longer surface as 502 |
| Worldwide search ambiguity | Fixed | Country abbreviations (UK/GB/USA/US/UAE), unspaced and Unicode spellings, explicit country context, multi-country warning, no auto-selection, country search leads to city choice; alias `Mahabubnagar → Mahbubnagar`; no hard-coded search list |
| GPS | Fixed | `detectCurrentLocation` rejects for unsupported browsers, validates bounds, maps denied/timeout/unavailable, flags coarse fixes; readings keep real coordinates with an "Unresolved location" label; no Hyderabad substitution; continuous monitoring remains opt-in and stoppable |
| Real geographic 3D simulator | Fixed | Worldwide selections default to real-geographic mode; bounded per-location fetch with cancellation; loading/partial/error states; explicit retry and "Representative simulation mode"; HUD, bounds and footprints are location-scoped; synthetic geometry and assumed parameters are labelled; waterlogging engine and mass-balance checks unchanged |
| Real-geographic control redesign | Fixed | Single compact "Real geographic data" control with the specified description, one aligned toggle and five explicit statuses |
| RoadGuard | Fixed (integration) | No tenth sidebar module; compact shield entry in the global header with Enable/Disable, permission status, monitoring state, accuracy, last update, nearby count and map link; Command Center card retained; notification bell integration preserved; demonstration fixtures labelled; GPS-detection limits stated |
| Nine tours and nine tooltips | Verified | All nine tours auto-start with module-specific steps; nine `NAV_DESCRIPTIONS` tooltips render on hover; keyboard and persistence behaviour unchanged |
| Phase 2 regression prevention | Preserved | Existing lifecycle fixes, canvas resize, fullscreen, playback, rain particles and waterlogging retained; 66 Phase 2 tests still pass; new tests cover simulator and rainfall behaviour |

## Not completed or partial (summary)

1. Two physically separate 3D canvases for before/after (implemented as one shared camera with a clipped split).
2. Contact shadows, image-based lighting and real-time water reflections.
3. Physical-device testing — browser end-to-end checks were executed in Phase 2 and extended in Phase 3 (see `TEST_REPORT.md` §9); no real device or physical touch hardware was available.
4. Device-level touch testing and a full keyboard audit of the 3D canvas.
5. Original 24-section master specification (not supplied; not tracked here).
6. Route-level persistence of the active page across reloads.
7. Database-backed features (Postgres is optional and used only for the health check; the core application has no database dependency).

---

# Premium upgrade checklist (latest iteration)

Scope: the "CITYPULSE AI — existing project premium upgrade" prompt (sections 1–20). This is an in-place upgrade of
the same single project. No alternative version was created, and all previously working functionality is preserved.

| Section | Requirement | Status | Where / note |
| --- | --- | --- | --- |
| 1 | Premium dashboard redesign | Done | `src/views/CommandCenter.tsx`: 5-column compact KPI strip (2/3/5 columns responsive), animated counters, rainfall and risk-distribution charts, 3D preview, plan map, gradient borders, glass panels, animated cyan ambient light. |
| 1 | Reduce oversized cards / empty space | Done | Compact paddings, grouped cards, no standalone hero block. |
| 1 | Hyderabad default; selected city preserved after refresh | Done | Default is Hyderabad; `citypulse.session` (v1) stores city, view and sidebar state. Verified in the browser: Kochi persisted across reload. |
| 2 | Premium buttons and hover effects | Done | Gradient primary buttons with animated sheen, icon nudges and press scaling; glass secondary buttons; tooltips on icon-only controls; focus rings; Framer Motion only for page transitions. |
| 2 | Respect reduced motion | Done | `useReducedMotion` + `MotionConfig` + CSS media/attribute overrides. |
| 3 | Branding, logo, tagline, favicon, navigation | Done | Existing mark/tagline/favicon retained and reused; sidebar active indicator, collapse with tooltips, richer city dropdown, mobile drawer, animated page transitions. |
| 4 | Realistic 3D city (highest priority) | Done | Nine building categories, pitched/dome/flat roofs, stepped crowns, podiums, wings, balconies, tanks, AC units, solar, entrances; footpaths on every street, lane markings, zebra crossings, signals, streetlights, bus stops, parked and moving vehicles, two flyovers with rails, channels with banks, lake banks, park paths; day/night lighting, sky, fog, soft shadows, wet materials. Labeled as a representative model. |
| 4 | Instanced meshes / performance | Done | `InstancedMesh` for all repeated geometry; 4 instanced meshes per building group; adaptive DPR; empty instanced groups never rendered. |
| 5 | Default 3D camera isometric with cinematic intro | Done | Isometric pose (238, 196, 238); intro plays once per session with Skip; camera state is not reset by parameter changes; full toolbar (iso/top/street/free orbit/zoom/reset/fullscreen/screenshot). |
| 6 | Fullscreen simulator layout fixed | Done | Canvas fills the viewport; HUD is small collapsible panels; wrappers are `pointer-events-none`; legend bottom-left, layers bottom-right, exit and camera toolbar top-right; Escape exits; normal layout restored on exit. Verified by browser audit (fullscreen entered, screenshot captured, Esc exited). |
| 7 | Professional simulation workspace | Done | Left controls (presets, rainfall, duration, drainage, blockage, infiltration, permeability, interventions), centre viewport, right statistics/selection/inspection, bottom timeline (start/pause/reset/speed/duration), collapsible panels, mobile sheets. |
| 8 | Realistic rainfall visualisation | Done | Animated rain points scaled by intensity, drifting clouds, wet road materials (roughness/metalness), splash rings, daylight dimming; effects follow play/pause/reset and are reduced on low quality. |
| 9 | Realistic waterlogging visualisation | Done | Transparent blue/cyan physical water with ripple normals, two opacity bands, smooth level interpolation, true depths shown separately, explicit ×10 draw-scale label. |
| 10 | Interactive building and road inspection | Done | Highlight box, ring and beacon; category, zone, elevation, depth, vulnerability, risk factors, suggested measures, deselection. Roads show depth basis and an explicit assumption line. |
| 11 | Improved visualisation layers | Partial | Seven layers with distinct colours/legends and no simulation reset; drainage links are faint and rendered without depth occlusion. Known limitation: simultaneous elevation + flood-risk tinting reduces contrast (documented). |
| 12 | Improved AI Solution Advisor | Done | Problem, contributing parameters, recommendation, explanation, priority, model-measured effect (engine re-run), assumptions, "Apply to scenario"; rule-based engine retained; no invented capabilities. |
| 13 | Premium before/after comparison | Done | Two synchronised canvases (shared camera bus), split-slider mode, single-viewport mode, before/after labels, engine-calculated metrics, vulnerability and road tables, fullscreen, limitations beside results. |
| 14 | Weather, maps and earthquake modules | Done | 7-day and hourly forecast with loading/refresh/error states and source/update labels; representative plan map with depth/elevation/base modes; national schematic with attribution; earthquake time filters, magnitude filters and an explicitly educational distance view with no prediction claims. |
| 15 | Alerts, settings and reports | Done | Derived severity labels, unread filter, badge, mark-read actions; settings include 3D day/night, quality, motion, units, demo mode, persisted; report adds risk distribution, before/after table and source attribution; CSV/JSON/print exports come from the same engine results. |
| 16 | Responsiveness and performance | Done | Browser audit measured zero horizontal overflow at 1920, 1366, 1024, 768, 390, 375 and 320 px. Instanced geometry, adaptive DPR, lazy modules, low-quality mode, WebGL fallback grid. |
| 17 | Hackathon presentation mode | Done | Existing guided sequence retained and still drives live features; next/previous/skip/restart/fullscreen; offline demonstration mode with labelled snapshots. |
| 18 | Preserve existing functionality | Done | Engine, city selection, weather, earthquakes, maps, presets, timeline, scenarios, advisor, comparison, alerts, reports, settings and offline demo all retained; the engine tests still pass unchanged. |
| 19 | Testing and final audit | Done with limitations | `npm run lint`, `typecheck`, `test` (62 tests) and `build` pass; a Playwright audit verified navigation, 3D render, rain, layers, inspection, fullscreen, comparison canvases, advisor apply, settings, notifications, city persistence and responsive widths. See `TEST_REPORT.md` for what was and was not exercised. |
| 20 | One project, one ZIP | Done | Updated `CITYPULSE_AI_FINAL.zip` with the single `citypulse-ai/` root. |

## Known limitations after the upgrade

1. Layers can be combined freely; elevation colouring plus flood-risk tinting slightly reduces contrast.
2. The 3D city remains a representative procedural model, not a reconstruction of real infrastructure.
3. Rainfall is uniform and the model is calibrated to no observed flood dataset (unchanged from the original build).
4. Frame-rate measurements were taken only in headless software rendering; real-GPU performance was not profiled.
5. The comparison's two-canvas mode renders two WebGL contexts; very low-end devices should use single-view mode.
6. The earthquake module shows recorded catalogue data and geometric distances only. It does not predict earthquakes.
7. Touch gestures were exercised only through automated pointer events, not on physical devices.

## Phase 4F — AI integration finalization (12 Dec 2026)

| Requirement | Status | Verification / notes |
| --- | --- | --- |
| Install and render Markdown with GFM; preserve dark-cyan styling and disable raw HTML | Done | `react-markdown`, `remark-gfm`; automated heading/table/raw-HTML test |
| Improve chat scrolling, readability, loading feedback and response copying | Done | Chat response controls and scroll behavior; analysis panel also supports copy |
| Avoid duplicate user turns after failures/retries | Done | Failed turn remains in place and retry reuses it; failed turns are not sent as prior history |
| Bind AI context to selected city and active simulation; isolate context changes | Done | Validated context payload, context-keyed chat reset, active scenario/intervention summary and request cancellation |
| Prevent cross-city answers from being presented as selected-city data | Done | Known-city mismatch responds with selection guidance and skips the provider request |
| Distinguish mapped, estimated, synthetic and simulated data | Done | Prompt provenance and geographic height counts; unit and route tests cover both synthetic and mocked real-geographic modes |
| Command Center analysis and token usage | Done | Current geographic dataset and simulation are sent on explicit action; returned token usage is displayed |
| Use “Configured” until a successful provider request is confirmed | Done | Status derives confirmation from successful-call accounting |
| Sanitize provider errors and prevent credential disclosure | Done | Provider error payload is discarded; configured key is redacted from provider output; automated tests |
| Preserve API key/model/base URL and avoid unnecessary paid calls | Done | Existing configuration untouched; no live AiCredits calls made |
| TypeScript, tests, lint and production build | Done | Typecheck passed; 142 tests passed; ESLint passed; production build passed |
| Live-provider and external-geography smoke verification | Not run | Omitted to avoid unnecessary paid requests / external requests; mocked route tests cover synthetic and geographic data |

The provider-success marker is process-local and is reset on application restart.
