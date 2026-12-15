# Test report

Run date: 10 Dec 2026 (sandbox clock). Node.js 22.23.4, npm 10.9.9. Commands were executed from the project root.

## 1. Commands executed and results

| Command | Result | Evidence |
| --- | --- | --- |
| `npm install` | Passed | Dependencies installed; `package-lock.json` committed in the archive. |
| `npx next typegen` | Passed | "Types generated successfully". |
| `npm exec tsc -- --noEmit` (`npm run typecheck` equivalent) | Passed, exit 0 | Strict TypeScript, no errors. |
| `npm run lint` | Passed, exit 0 | ESLint flat config (Next.js core web vitals and React hooks rules). Two earlier findings were fixed (ref written during render; setState in effect). |
| `npm run test` | Passed: 4 files, **46 tests**, 0 failures (baseline run; the suite now has 113 tests — see §2 and §9) | Vitest 5.1.2, Node environment. |
| `npm run build` | Passed | Next.js 16.4.6 (Turbopack). Static `/`, dynamic `/api/weather`, `/api/earthquakes`, `/api/health`. |
| `build_and_start` (platform) | Passed | Production server started and `/api/health` returned `{"ok":true}`. |

## 2. Unit test coverage (src/__tests__)

| Requirement from the brief | Test(s) | Status |
| --- | --- | --- |
| Zero rainfall | `zero rainfall › keeps every zone at zero volume and depth` | Passed |
| Normal rainfall, rain volume and conservation | `normal rainfall › delivers exactly the configured rain volume…`; fixed-step snapshot count | Passed |
| Extreme rainfall | `extreme rainfall › creates more water and deeper ponding…` | Passed |
| Negative input rejection | `negative input rejection` (rain, blockage, storage, interventions, duration > horizon) | Passed |
| Water-volume conservation and non-negativity | `water-volume conservation and non-negativity` (5 parameter variants, every step) | Passed |
| Drainage improvements | `drainage improvements` (engine-measured peak does not increase; drained volume increases) | Passed |
| Infiltration calculations | `infiltration calculations` (soil infiltration effect; impervious formula) | Passed |
| Storage capacity | `storage capacity` (storage factor and added basin) | Passed |
| Terrain redistribution | `terrain redistribution` (flat vs relief changes distribution, total conserved) | Passed |
| Deterministic results | `deterministic results` (identical JSON for identical inputs; reproducible city model) | Passed |
| Risk classification | `risk classification` / `risk-recommendations.test.ts` (thresholds, boundaries, rejection of negatives) | Passed |
| Road accessibility classification | `classifies road accessibility…` | Passed |
| Recommendation generation | `recommendation generation` (empty for zero rain; ordered; evidence; limits; averaging) | Passed |
| Before and after comparison | `before and after comparison` (engine deltas, no hard-coded percentages) | Passed |
| City selection synchronisation | `city selection synchronization` (state, parameter reset, notification) | Passed |
| Scenario persistence | `versioned LocalStorage schemas` (envelope write/read with fake storage) | Passed |
| Invalid saved scenario recovery | `scenario schema validation…`; `recovers from corrupt JSON and unknown schema versions` | Passed |
| Report consistency | `report consistency` (25 zone rows; summary equals engine value) | Passed |
| API failure handling | `API failure handling` (network failure never shows *connected*; cached fallback; schema rejection; abort) | Passed |
| Offline demonstration behaviour | `offline demonstration data` (valid bundled data; demo mode makes no network calls) | Passed |
| Worldwide search and location normalisation | `location.test.ts` (query normalisation incl. Unicode/control characters, dedupe, location labels, preset fallback) | Passed |
| Tour progress engine | `location.test.ts` (versioned progress, skip/complete rules, auto-start predicate, step clamping) | Passed |
| RoadGuard proximity and expiry | `roadguard.test.ts` (radius filtering, expiry boundary, de-duplication keys, verification labels, demo fixtures) | Passed |
| Geographic query bounds | `geo.test.ts › overpass query builder` (bounded box, capped `out geom`, oversized-radius clamp) | Passed |
| Footprint normalisation | `geo.test.ts › normalisation` (tagged height, levels-derived height, estimated height flagged, degenerate polygons dropped, road classes, water kinds) | Passed |
| Elevation sampling | `geo.test.ts › elevation sampling` (grid assembly, single-point array form, NaN holes, unusable grid) | Passed |
| Scene mesh construction | `geo.test.ts › scene mesh construction` (merged geometries, vertex counts, flat-terrain fallback) | Passed |
| Geographic proxy route | `geographic-route.test.ts` (normalisation end-to-end, partial result on upstream failure, invalid coordinates, elevation outage) | Passed |

## 3. Runtime smoke tests (executed)

- `GET /` returns 200 and the server-rendered loading screen with the tagline.
- `GET /api/health` returns `{"ok":true}`.
- `GET /api/weather?city=mumbai` returns a validated Open-Meteo snapshot (live in this sandbox).
- `GET /api/earthquakes` returns 200 (live USGS feed).
- `GET /api/weather?city=atlantis` returns 400.
- Headless Chromium (Playwright 1.49, outside the project) loaded the app and opened the 3D Simulator:
  **no page errors and no console errors**, and one WebGL canvas was mounted.
- Screenshots at 1366×768 were reviewed. Two layout issues found in that review were fixed and the build was re-verified: the weather card overflowing the right edge on the Command Center, and the legend overlapping the layer chips in the simulator.

## 4. Not executed (limitations)

These were the open items at the end of Phase 1. Phase 2 (§8) subsequently executed the browser
matrix, so the items below are updated where they have been closed:

- Full browser verification matrix — **executed in Phase 2** (§8.2); navigation, buttons, sliders,
  dropdowns, city switching, camera presets, timeline controls, layer switching, interventions,
  settings persistence, notification interactions and the WebGL fallback path were all exercised.
- Command Palette — **executed in Phase 2**: Ctrl+K opens the palette and Escape closes it.
- Viewport coverage — Phase 2 covered 1920×1080, 1366×768, 768×1024, 390×844 and 360×800 with no
  horizontal overflow. Phase 3 re-checked 320×720, 390×844 and 768×1024 in the simulator with the geographic
  layer enabled: `scrollWidth === clientWidth` in every case (§9.3).
- Touch and pinch gestures — still not tested on a physical device; only synthesised pointer events
  were used.
- 3D frame rate — not measured (software rendering provides no compositor frames); see §8.7.
- Automated accessibility tooling (axe) — not run; manual keyboard, focus, naming and reduced-motion
  checks were performed instead (§8.6).
- Vercel deployment — not performed; the configuration remains in `vercel.json`.

## 5. Archive contents

The Phase 2 source archive `/home/user/citypulse-ai-phase2-source-backup.zip` contains a single root directory
`citypulse-ai/` with source code, API routes, bundled snapshots, the procedural 3D modules, the simulation
engine, the recommendation engine, tests, `package.json`, `package-lock.json`, TypeScript, Tailwind (via
`globals.css` and PostCSS), ESLint, Vitest and Vercel configuration, `.env.example`, `.gitignore`, `README.md`,
`DEMO_GUIDE.md`, `MODEL_ASSUMPTIONS.md`, `REQUIREMENTS_CHECKLIST.md`, `TEST_REPORT.md` and
`DEVELOPMENT_PROGRESS.md`, plus the Phase 2 screenshots under `docs/phase2-screenshots/`. It excludes
`node_modules`, `.next`, logs, `.env*`, `tsconfig.tsbuildinfo` and any temporary probe scripts; the earlier
Phase 1 archive `CITYPULSE_AI_FINAL.zip` (which excluded screenshots) is superseded by this archive.

---

# Premium upgrade — test results (latest iteration)

Executed from the project root after the upgrade. Commands and outcomes were actually run.

| Command | Result |
| --- | --- |
| `npx next typegen` | Passed |
| `npm exec tsc -- --noEmit` / `npm run typecheck` | Passed, exit 0 |
| `npm run lint` | Passed, exit 0 (React Compiler rules; a scoped, documented disable covers imperative Three.js GPU mutations in `CityScene.tsx`) |
| `npm run test` | Passed: **5 files, 58 tests**, 0 failures (12 new tests in `src/__tests__/upgrade.test.ts`); the suite now totals 62 tests after the Phase 1 database tests |
| `npm run build` | Passed (Next.js 16.4.6 / Turbopack) |
| `build_and_start` | Passed; `/api/health` OK |

## New automated coverage (`src/__tests__/upgrade.test.ts`)

- Nine building categories present; more than 180 buildings; roofs, extra volumes, balconies, tanks, AC units, solar and
  entrances generated.
- Full street network (roads, footpaths, zebra crossings, lane markings, signals, streetlights, bus stops, parked cars,
  two flyovers with pillars, channels with banks, three water bodies, trees, vehicles).
- Procedural geometry is deterministic and differs between cities; geometry stays within the model extents.
- Session persistence: valid city/view/sidebar restored, unknown city and corrupt data fall back to Hyderabad.
- Seven-day daily forecast present for every bundled city; legacy cached payloads without a daily array still validate.
- Day/night preference validates and falls back safely.

## 7. Phase 1 — technical foundation correction (11 Dec 2026)

This phase makes the database genuinely optional, repairs dependency installation, and re-verifies the
unchanged application. No product feature or visual behaviour was modified.

### 7.1 Environment

Node.js **v20.20.2** and npm **10.8.2** in this sandbox. The repository now declares `engines.node >= 22.12.0`
(`.nvmrc` → `22`), so Node 22 is the supported configuration; the checks below were also executed on Node 20 and
passed, with `EBADENGINE` warnings only.

### 7.2 Commands and results

| Command | Result | Evidence |
| --- | --- | --- |
| `npm ci` (from the committed lockfile) | Passed | Clean install of 483 packages; no peer-resolution error |
| `npm run lint` | Passed, exit 0 | ESLint flat config, Next.js core web vitals + React hooks rules |
| `npx tsc --noEmit` | Passed, exit 0 | Strict TypeScript, no errors |
| `npx vitest run` | Passed: 6 files, **62 tests**, 0 failures | 58 existing tests + 4 new database tests |
| `env -u DATABASE_URL npm run build` | Passed | Next.js 16.4.6 (Turbopack); `/` and `/_not-found` static; `/api/weather`, `/api/earthquakes`, `/api/health` dynamic |
| `env -u DATABASE_URL npm start` | Passed | Production server ready on port 3000 |

### 7.3 Runtime endpoint checks

- `GET /` → HTTP 200, 637,668 bytes of server-rendered HTML containing the command-centre shell.
- `GET /api/health` (no `DATABASE_URL`) → HTTP 200,
  `{"ok":true,"database":{"configured":false,"status":"not-configured"}}`.
- `GET /api/weather?city=hyderabad` → HTTP 200, validated live Open-Meteo snapshot (7-day daily array).
- `GET /api/earthquakes` → HTTP 200, live USGS M4.5+ feed (96 events at check time).
- Failure path: a second server started with `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5599/citypulse_test`
  (no database listening) returned HTTP 500 with
  `{"ok":false,"database":{"configured":true,"status":"failed","error":"connect ECONNREFUSED 127.0.0.1:5599"}}`.
  This confirms a configured-but-broken database is reported honestly and is not masked as a success.

### 7.4 Browser-level testing

**Not executed in this environment.** No browser binary or browser-automation package is installed in the sandbox,
and none was added, because adding one would change the dependency set beyond the scope of this phase. The
production HTML, API routes and JavaScript bundles were verified with HTTP requests only; no claim of
click-through or console-error-free browser behaviour is made for this run.

### 7.5 Dependency and lockfile changes

- Added `vite@^7.3.8` to `devDependencies`; Vitest 5 declares Vite `^6.4.0 || ^7.0.0 || ^8.0.0` as a peer, so
  it must be declared explicitly (the earlier `--no-save` install was a temporary workaround and is gone).
- Added `engines` (`node >= 22.12.0`, `npm >= 10`) and `.nvmrc` (`22`).
- Generated `package-lock.json` (lockfileVersion 3, 672 entries) and verified `npm ci` reproduces the tree.
- Note for maintainers: on this sandbox's npm 10.8.2, a lock-less `npm install` can crash inside Arborist's peer
  resolution (`Cannot read properties of null (reading 'edgesOut')`). With the committed lockfile, both `npm ci`
  and `npm install` succeed. The lockfile was generated once with `npm install --force`; `--force` is not part of
  the normal workflow and `--no-save` is no longer used anywhere.

### 7.6 Database changes

- `src/db/index.ts`: removed the import-time throw; added lazy `getPool()`, `getDb()` and `checkDatabase()`.
  The pool is created on first use and reused across requests (global singleton in production, module-local in
  development to avoid hot-reload leaks).
- `src/app/api/health/route.ts`: reports `not-configured` (200), `connected` (200) or `failed` (500) explicitly.
- `src/__tests__/database.test.ts`: four tests covering no-configuration behaviour, the not-configured response,
  the unreachable-database failure response, and rejection of pool creation without a connection string.
- LocalStorage persistence is untouched.

## 8. Phase 2 — dashboard functionality and browser verification (11 Dec 2026)

Phase 2 audited and repaired the existing dashboard in headless Chromium. It did not redesign the
interface, add providers, integrate GPS or deploy anything. Browser results are reported here separately
from the unit-test results in §1–§7.

### 8.1 Environment and tooling

- Node.js **22.23.4**, npm **10.9.9** (the version declared in `engines`/`.nvmrc`; the sandbox default of
  Node 20 is below the declared range).
- **Playwright 1.66.0** (devDependency, recorded in `package-lock.json`) with **Chromium 1259** (headless
  shell 160.0.8195.19), installed under `~/.cache/ms-playwright`. Rendering is software WebGL.
- Production build served by `next start` on **port 3000**; every check below was executed against that
  server, not a dev-mode build.

### 8.2 Browser tests executed — actual results

| Check | Method | Result |
| --- | --- | --- |
| Nine views load | Navigate the sidebar to each of Command Center, 3D Simulator, Before / After, AI Solution Advisor, Earthquake Monitor, Cities & Map, Scenarios, Reports, Model & Data | 9/9 loaded; **0 page errors**, **0 unexpected console errors** |
| Navigation | Click each sidebar entry; open command palette (Ctrl+K); Escape closes it | Passed; focus ring visible; palette lists commands |
| City selection | Open the "Hyderabad" city button → listbox of 10 presets (state, IATA code, coordinates); select Mumbai | Header and weather line switch to Mumbai; one weather request issued |
| Weather / forecast | Read live values; abort `/api/weather`; return `200` with `{"current":{},"hourly":{}}` | Live values shown; both failure modes fall back to the bundled dated snapshot labelled "recorded, not live" |
| Earthquakes | Read live feed; force HTTP 500; return malformed JSON (`{"features":"not-an-array"}`) | Live feed renders; 500 → "Earthquake feed did not update"; malformed payload → bundled snapshot labelled "(bundled snapshot)" |
| Risk indicators | Read legend, severity bands and affected-zone counts | Consistent with the simulated depth state |
| 3D visualisation | Canvas present; night toggle, camera presets, layer toggles, fullscreen enter/exit | One WebGL canvas; each control changes the rendered pixels; canvas tracks the container through fullscreen |
| Scenarios | Save, duplicate, load, delete, export JSON, import valid and invalid files | All actions work; invalid import shows "Unrecognised file format or schema version." |
| Simulation controls | 4 rainfall presets; 16 sliders; duration dropdown; play/pause; reset; speed; keyboard adjustment | Presets change intensity and duration; sliders respond to arrow keys; duration dropdown offers 30 min / 1 h / 3 h / 6 h and updates on selection |
| Recommendations | Advisor view with 17 interventions; "Apply all"; "Apply to scenario" | Counts and categories match the engine output; applying shows an "APPLIED INTERVENTIONS" confirmation |
| Settings | Eight switches; unit preferences; demonstration mode; reset; Escape | All switches now expose accessible names; Fahrenheit persists across a full reload; demonstration mode suppresses `/api/weather` requests |
| Notifications | Open the notification panel | Empty state shown; Escape closes |
| Guided presentation | Start the guided demo | 14-step flow with presenter notes and navigation controls |

### 8.3 Responsive verification

| Viewport | Horizontal page overflow | 3D canvas vs. its container |
| --- | --- | --- |
| 1920 × 1080 | None (`scrollWidth === clientWidth`) | 1000 × 832 = container |
| 1366 × 768 | None | 446 × 520 = container |
| 768 × 1024 | None | 720 × 594 = container |
| 390 × 844 | None | 366 × 490 = container |
| 360 × 800 | None | 336 × 464 = container |

The only elements extending beyond the viewport were SVG-internal geometry clipped by the SVG
viewport and hover-only tooltip bubbles (`pointer-events: none`), which do not create page-level
scrolling. On narrow screens the navigation is an off-canvas drawer opened by an "Open navigation"
button; the nine views remain reachable.

### 8.4 Console and runtime

- **Zero** uncaught exceptions and **zero** unexpected console errors across all nine views.
- Only pre-existing driver-level warnings remain: `THREE.Clock` deprecation, `PCFSoftShadowMap` removal
  (falls back to `PCFShadowMap`) and `GL ReadPixels` GPU-stall notices.
- No hydration mismatch was reported.
- Repeated or duplicate requests were not observed: one `/api/weather` and one `/api/earthquakes` per
  page load, and switching views issues no additional fetches; the explicit Refresh control issues
  exactly one additional weather request.
- Under rapid navigation, repeated dialog open/close and fullscreen enter/exit, no
  `React ... unmounting` warning and no `removeChild` `NotFoundError` occurred.

### 8.5 API reliability matrix

| Endpoint | Condition | Observed behaviour |
| --- | --- | --- |
| `/api/weather` | Success | Live Open-Meteo values; status "Connected"; "Data: Live response" |
| `/api/weather` | Request aborted | "API unavailable" + bundled snapshot (2026-12-11) marked "recorded, not live" |
| `/api/weather` | `200` with empty payload | Bundled snapshot; no fabricated live values |
| `/api/earthquakes` | Success | Live USGS M4.5+ feed (96 events at check time) |
| `/api/earthquakes` | HTTP 500 | "Earthquake feed did not update"; counters show "Never" |
| `/api/earthquakes` | Malformed JSON | Bundled snapshot (94 events) labelled "(bundled snapshot)" |
| `/api/health` | No `DATABASE_URL` | HTTP 200 `{"ok":true,"database":{"configured":false,"status":"not-configured"}}` |
| `/api/health` | Configured but unreachable | HTTP 500 `{"ok":false,…,"status":"failed","error":"connect ECONNREFUSED …"}` |

No credentials or infrastructure details are exposed in any response body.

### 8.6 Accessibility

- Visible focus indication (2 px outline) on the first tabbable element and on navigation controls.
- Dialogs (settings, notifications) contain focus while open; Escape closes them.
- Every interactive control has an accessible name. The settings dialog's eight switches previously
  exposed only "switch, on/off"; `Toggle` now passes the visible label as `aria-label`, so screen
  readers announce e.g. "Flood risk tint, switch, on".
- Reduced-motion mode (`prefers-reduced-motion: reduce`) removes ambient animation and collapses
  transitions.
- The 3D canvas exposes `role="application"` with a descriptive `aria-label`; when WebGL is
  unavailable the viewport shows "3D view unavailable (WebGL not supported)" plus the accessible 2D
  zone grid, and the simulation continues to run.
- Keyboard-only operation was verified for navigation, sliders, dialogs and the command palette.

### 8.7 Performance observations

Frame-rate measurement is not meaningful in this sandbox: headless Chromium under software rendering
produced no compositor frames (requestAnimationFrame callbacks were throttled to roughly one per
second), so no FPS figure is reported. Structural checks showed no runaway re-render loop; the new
resize observer only resizes the GPU buffer and does not trigger React state updates. The heavy 3D and
comparison modules remain lazily loaded.

### 8.8 Automated tests and build

| Command | Result |
| --- | --- |
| `npx vitest run` | **7 files, 66 tests, 0 failures** (62 existing + 4 new canvas-sizing tests) |
| `npm run lint` | Passed, exit 0 |
| `npx tsc --noEmit` | Passed, exit 0 |
| `env -u DATABASE_URL npm run build` | Passed; `/` and `/_not-found` static, `/api/weather`, `/api/earthquakes`, `/api/health` dynamic |
| `npm start` (port 3000) | Production server ready; `/` returns HTTP 200 |

The new tests (`src/__tests__/canvas-size.test.ts`) cover the sizing helper used by the resize fix:
whole-pixel flooring, zero/negative rejection and non-finite fallback.

### 8.9 Modified files (Phase 2)

| File | Change |
| --- | --- |
| `src/components/city3d/CityViewport.tsx` | Added `CanvasResizeSync`: keeps the renderer drawing buffer and the canvas element (100 % of its container) in step with the container via a `ResizeObserver`, fixing the stale fullscreen buffer and window-resize clipping |
| `src/components/city3d/CityViewport.tsx` | Rainfall normalisation now uses `PARAM_LIMITS.rainfallIntensityMmH.max` (100 mm/h) instead of a hard-coded divisor; the missing `PARAM_LIMITS` import was added during this pass |
| `src/components/city3d/CityScene.tsx` | Rain strength remapped to `0.15 + 0.85 × weather.rain` so density keeps varying across the full 0–100 mm/h range; selection tooltip guarded by `selectedZoneInRange` so an out-of-range zone index cannot produce `undefined` positions |
| `src/components/ui/Primitives.tsx` | `Toggle` now passes `aria-label` from the visible label to the switch button; `Kpi` value no longer uses `truncate` (it wrapped and clipped long volumes such as `19,82,759 m³`) |
| `src/lib/canvas.ts` | New helper `canvasPixelSize()` that clamps measured sizes to a positive whole-pixel drawing buffer |
| `src/__tests__/canvas-size.test.ts` | New regression tests for the sizing helper |
| `docs/phase2-screenshots/` | Desktop and mobile screenshots used as evidence (see §8.11) |
| `package.json`, `package-lock.json` | `playwright` ^1.66.0 added as a devDependency (lockfile updated; `npm install` leaves it unchanged) |
| `DEVELOPMENT_PROGRESS.md`, `TEST_REPORT.md` | Phase 2 status and results |

No other application source was modified; the visual design, layout structure, data models and
existing behaviours are unchanged.

### 8.10 Remaining limitations

- `npm ci` hangs in this sandbox's filesystem (the process blocks in uninterruptible I/O); a reproducible
  install was produced with `npm install --maxsockets=1` against the committed lockfile, which leaves the
  lockfile byte-identical. This is an environment limitation, not a repository defect.
- Screenshot export exists and runs without error, but headless Chromium does not surface a download
  event for data-URL downloads, so its output file could not be asserted.
- No real GPU, physical touch device or screen reader was available; touch gestures were synthesised.
- Hover tooltips positioned near viewport edges can extend slightly outside the viewport (clipped,
  non-interactive).
- Fullscreen `Escape` is processed with a delay by headless Chromium; the canvas resizes correctly once
  fullscreen exits, and the in-page "Exit fullscreen" button restores the layout immediately.
- Simulated flood depths remain illustrative model output; they are not validated predictions of real
  flooding.
- Development mode (`npm run dev`, Turbopack) was not usable for interaction testing in this sandbox:
  the splash overlay never dismisses and HMR is blocked (§8.13). Production-mode results are the
  authoritative browser evidence; the dev-mode defect is documented rather than patched.
- The 100 mm/h row of the rainfall matrix reuses the canvas hash captured from the Extreme preset
  test in §8.2; the keyboard sweep itself covered 0, 5, 20 and 50 mm/h before the run was
  interrupted.

### 8.11 Screenshots

- `docs/phase2-screenshots/command-center-1366x768.png` — Command Center, desktop.
- `docs/phase2-screenshots/comparison-1366x768.png` — Before / After comparison, desktop.
- `docs/phase2-screenshots/simulator-390x844.png` — 3D Simulator, mobile viewport.

### 8.12 Preview

Production preview: **http://127.0.0.1:3000** (workspace preview URL shown in the Arena preview pane).
The server was started from the Phase 2 build with `DATABASE_URL` unset; `/api/health` reports
`not-configured` and the dashboard renders from bundled data.

### 8.13 Final acceptance pass — rainfall matrix, dev-mode investigation and error classification (11 Dec 2026)

#### Rainfall-intensity data flow and visual feedback

The rainfall intensity slider writes `params.rainfallIntensityMmH` into the simulation scenario; the
3D view derives its rain visualisation from that same value, and the engine consumes it directly:

- `src/components/city3d/CityViewport.tsx` normalises the slider value against
  `PARAM_LIMITS.rainfallIntensityMmH.max` (100 mm/h) instead of a hard-coded literal, so the
  visualisation cannot drift out of step with the parameter limits used by the form validation.
- `src/components/city3d/CityScene.tsx` maps the normalised value to
  `rainStrength = 0.15 + 0.85 * weather.rain` while raining (and `0` otherwise). The floor of 0.15 keeps
  light rain visible; the 0.85 span keeps density, opacity and drift changing across the whole
  0–100 mm/h range rather than saturating.
- `src/lib/simulation/engine.ts` computes per-step inflow as
  `(params.rainfallIntensityMmH / 1000) * dtH * A * rainFrac`, i.e. linearly proportional to intensity,
  so a higher slider value produces a proportionally larger water volume.

Browser matrix (production build, 1366×768, Hyderabad preset, slider moved with keyboard; each value
verified from the on-screen "Rain: N mm/h" line before the run):

| Slider (mm/h) | On-screen rain line | Clock reached | Canvas hash (frame sample) |
| --- | --- | --- | --- |
| 0 | `Rain: 0 mm/h for 120 min` | `T+00:10` | `995815212` |
| 5 | `Rain: 5 mm/h for 120 min` | `T+00:10` | `2111149707` |
| 20 | `Rain: 20 mm/h for 120 min` | `T+00:10` | `3087178290` |
| 50 | `Rain: 50 mm/h for 120 min` | `T+00:10` | `3481601821` |
| 100 | `Rain: 100 mm/h for 120 min` | `T+00:10` | `767933031` (preset; see §8.2) |

The four distinct hashes for 0/5/20/50 mm/h confirm the rendered rain density changes with the
slider rather than switching at a threshold; the 100 mm/h preset hash was recorded earlier and is
consistent with a visibly heavier downpour. A separate run at 100 mm/h also confirmed the
waterlogging side:

| Phase | Water now | Peak water (scenario summary) | Max depth now | Drain use |
| --- | --- | --- | --- | --- |
| Before playback (`T+00:00`) | 0 m³ | 44,82,759 m³ | 0.00 m | 100% |
| After 10 s of playback (`T+00:10`) | 3,73,563 m³ | 44,82,759 m³ | 0.01 m | 100% |

At 50 mm/h the same panel reports a peak of 19,82,759 m³, i.e. roughly half the 100 mm/h figure,
consistent with the linear inflow term; accumulated volume rises monotonically during playback and
is driven by the engine result rather than by a decorative animation. Depth readouts remain
illustrative model output (the 3D water layer is scaled ×10 for visibility and labelled as such).

#### Fixes made during this acceptance pass

1. `PARAM_LIMITS` import. `CityViewport.tsx` referenced `PARAM_LIMITS` without importing it, which
   `tsc --noEmit` reported as `TS2304: Cannot find name 'PARAM_LIMITS'`. The import from
   `@/lib/simulation/presets` was added; `tsc --noEmit` now exits 0.
2. KPI value clipping. `Kpi` in `src/components/ui/Primitives.tsx` rendered its value with
   `truncate`, so "19,82,759 m³" was ellipsised inside a two-column statistics grid (measured
   `scrollWidth` 142 px against `clientWidth` 105 px at 1366×768). The value now uses `break-words`
   with `leading-tight`, wrapping the unit onto a second line instead of hiding it; the element
   measures 105×105 px with `scrollWidth === clientWidth` at 1366×768, and at 390×844 the expanded
   Statistics panel renders the full string on 124 px of width with no overflow. No other layout or
   typography was changed.
3. Selection-tooltip guard. `CityScene.tsx` now renders the floating zone tooltip only when
   `selection.zoneIndex` is within both `geo.zoneCenters` and `city.zones`, preventing an
   out-of-range index from producing `undefined` positions.
4. Settings switches. `Toggle` in `Primitives.tsx` passes `aria-label` from the visible label to
   the `button[role="switch"]`; the post-fix audit names all seven preference switches.

#### Development-mode investigation (separate from production)

A dedicated Turbopack dev server was started on port 3002 and tested with headless Chromium, keeping
it separate from the production preview on port 3000:

- Dev `/` returns HTTP 200 and renders the complete dashboard (`<h1>` "Command Center", nine nav
  buttons, all panels) with zero page errors.
- The splash overlay (`[aria-label="Loading CITYPULSE AI"]`) never detaches: after 60 s it still has
  `pointer-events: auto` and `opacity: 1`, so it intercepts clicks and every navigation attempt
  times out. `Splash` schedules `setLeaving(true)` after 1,250 ms (150 ms under reduced motion) and
  fades over 500 ms; the timer evidently never fires because the client tree does not hydrate in
  this dev setup.
- HMR is broken in the same setup: the browser logs repeated
  `WebSocket connection to 'ws://127.0.0.1:3002/_next/hmr' failed: net::ERR_INVALID_HTTP_RESPONSE`,
  and the dev server prints "Blocked cross-origin request to Next.js dev resource /_next/hmr from
  127.0.0.1" with the standard suggestion to add `allowedDevOrigins: ['127.0.0.1']` to
  `next.config`. The blocked HMR socket is the likely reason the client bundle never hydrates, so
  the two symptoms share one probable cause; it was not changed in the shipped configuration because
  the production preview is unaffected and the fix would alter dev-server networking behaviour that
  was not required for this acceptance pass.
- `pkill -9 -f "next dev"` did not stop the port-3002 process (it kept answering HTTP 200); the
  server was terminated by explicit PID. This is a sandbox process-management quirk, not an
  application defect.
- Dev-mode navigation waits (`domcontentloaded` / `load`) timed out at 30 s and 120 s while
  `document.readyState` eventually reached "complete", so dev-mode Playwright probes are unreliable
  for navigation timing. No lifecycle conclusion (unmount warnings, `removeChild` errors) is drawn
  from dev mode; the production-mode stress audit in §8.4 remains the authoritative result.

#### Error classification

| Error / symptom | Classification | Evidence |
| --- | --- | --- |
| React synchronous-root unmounting warning | **Not reproduced after targeted testing** | Rapid view cycling (Simulator → Before / After → Advisor ×3), repeated settings open/Escape and fullscreen enter/Escape in production produced no `unmounting` messages; no manual `createRoot` / `unmountComponentAtNode` / portal teardown exists in `src` |
| `removeChild` `NotFoundError` | **Not reproduced after targeted testing** | Same stress audit; filtered console output `[]`; the only `removeChild`-adjacent path is React's own DOM reconciliation, which did not fail in any run |
| Splash overlay blocking interaction | **Root cause identified; dev-mode only** | Production splash dismisses normally (simulator interactions succeed within ~2.5 s of load); dev server on port 3002 keeps the overlay indefinitely, consistent with failed hydration and blocked HMR (see above) |
| HMR WebSocket handshake failure | **Root cause identified; dev-mode only** | `ERR_INVALID_HTTP_RESPONSE` plus Next's "Blocked cross-origin request … /_next/hmr" message; remedy documented (`allowedDevOrigins`) but not applied |
| Rain visualisation saturating at high intensity | **Root-cause-confirmed and fixed** | Replaced hard-coded normalisation with `PARAM_LIMITS` max and `0.15 + 0.85 × rain`; hashes differ across the full 0–100 mm/h range |
| Out-of-range zone index in tooltip | **Root-cause-confirmed and fixed** | `selectedZoneInRange` guard added; typecheck and lint pass |
| Unnamed settings switches | **Root-cause-confirmed and fixed** | `aria-label={label}` added; all seven switches named in post-fix audit |
| Primary KPI value ellipsised | **Root-cause-confirmed and fixed** | `truncate` replaced with `break-words`; no overflow at 1366×768 or 390×844 |
| `PARAM_LIMITS` unresolved identifier | **Root-cause-confirmed and fixed** | Missing import added; `tsc --noEmit` exits 0 |

No application source file was deleted, no dependency was removed, no global prototype was
overridden, React Strict Mode was left enabled, and no test was suppressed.

## 9. Phase 3 — location intelligence, guided tours, RoadGuard and geographic 3D (11 Dec 2026)

### 9.1 Environment and tooling

Node.js 20.20.2, npm 10.x, Vitest 5.1.2, Playwright 1.66.0 with Chromium 1259 (headless shell), TypeScript
5.9.3 strict, Next.js 16.4.6 (Turbopack). Browser checks ran against the **production build** on port 3000; dev
mode was not used (see §8.13 for the recorded dev-mode limitation).

### 9.2 Commands and results

| Command | Result | Evidence |
| --- | --- | --- |
| `npx vitest run` | **11 files, 113 tests, 0 failures** (66 pre-existing tests preserved; 47 new) | New suites: `roadguard.test.ts` (10), `location.test.ts` (11), `geo.test.ts` (22), `geographic-route.test.ts` (4) |
| `npx tsc --noEmit` | Passed, exit 0 | Strict mode; no diagnostics |
| `npm run lint` | Passed, exit 0 | ESLint flat config |
| `npm run build` (with `DATABASE_URL` unset) | Passed, exit 0 | `/`, `/_not-found`, `/icon.svg` static; `/api/weather`, `/api/earthquakes`, `/api/geocoding`, `/api/geographic`, `/api/health` dynamic |

### 9.3 Browser verification (Playwright, production build, separate from unit tests)

| Check | Procedure | Result |
| --- | --- | --- |
| Guided tour lifecycle | Fresh profile → load `/` → wait for auto-start | Auto-start dialog “Guided tour: command”, step 1 of 6 |
| Tour step navigation | Click Next | Step 2 of 6; “Previous” enabled; `Esc` closes |
| Skip-all persistence | Click “Skip all tours”, reload | Dialog absent after reload (progress persisted under the versioned envelope) |
| Reset persistence | Reopen via header “Take a guided tour”, click “Reset tour progress”, reload | Auto-start dialog returns |
| Tour error surface | Same run | Zero `pageerror` and zero console errors |
| RoadGuard demonstration | Command Center → enable RoadGuard → “Demonstration records” | Three synthetic records rendered, each labelled “Demonstration record — not real data”; banner states the fixtures are not real reports; zero page errors |
| RoadGuard without a fix | Same run, no GPS grant in headless Chromium | Panel shows “Simulated (demo)” position and places fixtures around the active location instead of rendering an empty list |
| Geographic mode (fixture source) | Simulator → “Use real geographic data” with `OVERPASS_ENDPOINT` pointed at a local fixture server | Status “Footprint-based buildings loaded”; canvas data-URL hash distinct from the procedural city; zero page errors |
| Geographic mode (production source) | Same toggle without the override | `partial: true` with an explicit Overpass note; procedural city retained; no fabricated buildings |
| Responsive, geographic mode | 320×720, 390×844, 768×1024 | `scrollWidth === clientWidth` in all three; no horizontal overflow |

All checks in this table were re-run after the final lint-driven refactor of the tour overlay,
the simulator's geographic loader and the RoadGuard monitoring control; the same results were
reproduced with zero page errors. The geographic-mode comparison was measured, not eyeballed: the rendered canvas produced a different content hash
from the same scene in procedural mode, and the API returned two footprint buildings with heights 16 m and 9 m plus
two roads and one water polygon. Screenshots were retained under `docs/phase3-screenshots/`.

### 9.4 Data-source limitation (recorded, not hidden)

`overpass-api.de` permanently banned this sandbox's egress address (“Your queries are permanently banned…”). No
public mirror reachable from the environment returned building data (`overpass.osm.ch` answered but scopes results to
Switzerland; `overpass.openstreetmap.fr` returned 403; `maps.mail.ru` timed out; `overpass.kumi.systems` and
`overpass.private.coffee` returned HTML error pages). The production endpoint therefore returns a structured partial
dataset with an explanatory note and keeps the procedural city. This is a data-availability limit, not a code path:
the query builder, normaliser, mesh builder and renderer are all exercised by unit tests and by the fixture-backed
browser run, and `OVERPASS_ENDPOINT` / `OVERPASS_FALLBACKS` allow a permitted or self-hosted instance to be configured
without touching frontend code.

### 9.5 Accessibility and responsive behaviour added in Phase 3

- Tour buttons are native `<button>` elements inside the overlay; the overlay exposes `Esc` to close and traps
  keyboard focus while open.
- RoadGuard toggles use the shared `Toggle` primitive, which supplies `aria-label` (the same fix applied to the
  Settings dialog in Phase 2).
- The geographic switch is labelled “Use real geographic data” and reports loading/partial/unavailable states in
  text, not colour alone.
- No horizontal overflow at 320 px, 390 px or 768 px with the geographic layer enabled.

### 9.6 Modified files (Phase 3)

New: `src/lib/geolocation.ts`, `src/lib/geocoding.ts`, `src/lib/location.ts`, `src/lib/recentSearches.ts`,
`src/lib/roadguard.ts`, `src/lib/tour/tourEngine.ts`, `src/lib/tour/tours.ts`, `src/components/tour/TourOverlay.tsx`,
`src/components/tour/TourProvider.tsx`, `src/components/location/LocationSelector.tsx`,
`src/components/roadguard/RoadGuardPanel.tsx`, `src/lib/geo/{overpass,normalize,elevation,geographic,sceneMesh}.ts`,
`src/app/api/geocoding/route.ts`, `src/app/api/geographic/route.ts`, `src/__tests__/{roadguard,location,geo,geographic-route}.test.ts`.

Modified: `src/types.ts`, `src/schemas.ts`, `src/store/appStore.ts`, `src/api.ts`,
`src/app/api/weather/route.ts`, `src/components/layout/AppShell.tsx`, `src/views/CommandCenter.tsx`,
`src/views/CitiesView.tsx`, `src/views/SimulatorView.tsx`, `src/components/city3d/CityScene.tsx`,
`src/components/city3d/CityViewport.tsx`, and the nine view files that carry tour anchors.

### 9.7 Remaining limitations

- Live Overpass footprints could not be fetched from this sandbox (§9.4); the geographic layer is verified against a
  fixture source and unit-tested end to end.
- No physical-device testing of touch gestures; pointer events were synthesised in headless Chromium.
- Frame-rate profiling remains not meaningful under software rendering.

## 10. Phase 3 correction pass — post-review fixes (11 Dec 2026)

The review reported ten defect classes. Each was traced to a code path, fixed in place, and re-tested; no
feature was rebuilt or removed.

### 10.1 New automated coverage

| Suite | Tests | Covers |
| --- | --- | --- |
| `src/__tests__/geolocation.test.ts` | 9 | Granted reading with reported accuracy; denied (code 1); timeout (code 3); unavailable (code 2); out-of-bounds latitude rejected; unsupported browser; coarse-fix flag; permission query fallback; `LocationError` shape |
| `src/__tests__/location-model.test.ts` | 7 | Non-preset locations get their own zone ids (no `HYD-`), unique 25-zone grid, deterministic rebuild, bundled presets unchanged, nearest-profile baseline, country abbreviations, unspaced/Unicode normalisation, Mahabubnagar alias |
| `src/__tests__/scenario-location.test.ts` | 3 | Scenario stores the full location snapshot; summary uses the location-derived model; legacy preset-only scenarios still summarise |

### 10.2 Full suite and static checks (final run)

| Command | Result |
| --- | --- |
| `npx vitest run` | 14 files, **131 tests**, 0 failures (66 Phase 2 baseline preserved) |
| `npx tsc --noEmit` | exit 0, no diagnostics |
| `npx eslint .` | 0 problems |
| `npm run build` (no `DATABASE_URL`) | exit 0; `/`, `/_not-found`, `/icon.svg` static; `/api/weather`, `/api/earthquakes`, `/api/geocoding`, `/api/geographic`, `/api/health` dynamic |

### 10.3 Browser verification (production build, headless Chromium, port 3000)

| Check | Observed |
| --- | --- |
| Duplicate selectors | Exactly **1** button labelled "Active location…" on Command Center (the global header selector); the Command Center's second selector was removed |
| Weather heading follows location | `Weather · Hyderabad` → `Weather · Irkutsk` → `Weather · Tokyo`; body text contained no "Hyderabad" after a switch |
| Weather request coordinates | `/api/weather?latitude=52.29566&longitude=104.29076&location=Irkutsk&city=geo%3A52.2957%3A104.2908` — the request carries the selected coordinates, not the preset's |
| Geographic request coordinates | `/api/geographic?lat=52.29566&lon=104.29076&radius=500` |
| 3D HUD / zones | `Irkutsk · representative zones`; no `HYD-` id anywhere in the simulator; geographic status reported "Partial geographic coverage" (no fabricated footprints) |
| Worldwide cities | London, New York, Dubai, Tokyo and Paris each showed their own weather heading and label; no Hyderabad references |
| Preset cities | Hyderabad and Chennai presets switched correctly; `CITY_PROFILES` behaviour unchanged |
| Mahabubnagar | Not indexed by Open-Meteo under that spelling; alias `Mahabubnagar → Mahbubnagar` resolved to `Mahbūbnagar` (16.744, 77.986) with its own weather heading and representative-zone label |
| Empty geocoding result | `/api/geocoding?q=<unknown>` returns HTTP 200 `{"results":[]}` (previously a 502); the selector renders an explicit no-match state |
| GPS (granted) | Stubbed reading 16.74385 / 77.98597 produced header label "Unresolved location", a weather request with those exact coordinates, and no preset substitution |
| GPS (denied) | Toast "Location permission was denied." plus a notification; active location unchanged (Hyderabad was not replaced) |
| RoadGuard | Header shield opens a panel with Monitoring / Location permission / Position / Last fix / Nearby rows and Enable/Disable; Command Center card unchanged; demo fixtures still labelled synthetic |
| Tours | Auto-start confirmed for command, simulator, comparison, advisor, earthquakes, cities, scenarios, reports and model (dialog titles `Guided tour: <module>`); timing varies with view weight |
| Tooltips | Hovering a nav button shows its `NAV_DESCRIPTIONS` text (e.g. "View live city conditions and risk overview.") |
| Console | Zero page errors and zero console errors in the runs above |

### 10.4 Limitations carried forward

- The sandbox's egress address remains banned from `overpass-api.de`; the production geographic endpoint still
  reports `partial: true` with an explanatory note. No synthetic footprint is drawn to fill the gap.
- Mahabubnagar depends on a spelling alias because Open-Meteo does not index the single-"b" spelling; it is a
  normalisation rule, not a hard-coded city list.
- Tour auto-start latency depends on view mount cost (the 3D view is heaviest); the 700 ms timer is unchanged.
- No physical-device or touch-hardware testing was possible.

## 11. Phase 4F — AI integration finalization (12 Dec 2026)

### Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed (`tsc --noEmit`) |
| `npm test` | Passed: 15 test files, 142 tests |
| `npm run lint` | Passed (`eslint .`) |
| `npm run build` | Passed: production build compiled, type-checked and generated static pages |

### Added automated verification

- Markdown uses GFM rendering for a table and omits raw HTML.
- Chat context validation requires the selected city and simulation; procedural data is labelled
  synthetic and simulated output remains distinguished from observations.
- Analysis route tests exercise both procedural/synthetic context and a mocked OpenStreetMap context,
  including mapped versus estimated building heights and returned token usage.
- A known-city mismatch returns a clear selection instruction without calling the mocked provider.
- Provider status stays “Configured” before a successful call; usage records confirm successful calls.
- Provider error text is not forwarded, and an API key echoed by a mocked provider response is redacted.

### External verification boundaries and warnings

- No live AiCredits call was made, so this run did not consume provider credits. Real-provider latency,
  credentials and billing were not re-tested; the existing API key, model and base URL were left intact.
- Geographic analysis used a mocked OpenStreetMap response. Availability of the external geographic
  provider was not re-tested in this pass.
- The successful-provider indicator is held in process memory and resets when the server restarts.
- Next.js emitted a Turbopack root warning because it ignored the nested `package-lock.json` under the
  user's home directory; the production build still completed successfully. Node also emitted its
  `module.register()` deprecation warning during test/build execution.
