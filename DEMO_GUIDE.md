# Hackathon demo guide

This guide is for a live presentation of CITYPULSE AI. The guided mode drives the real application: every step
changes actual navigation, simulation inputs and results. Nothing is pre-recorded.

## Before you start (2 minutes)

1. Run the app (`npm run start` after `npm run build`, or `npm run dev`) and open it in Chrome or Edge.
2. Optional, for a fully offline demo: open **Settings → Demonstration mode** and switch it on. Weather and earthquake
   cards then show the bundled dated snapshots, labelled **Demo data**. Turn it off to use live data.
3. Check the top bar: the city is **Hyderabad**, and the 3D view is ready. Press **Ctrl+K** to test the command palette.

No login, no API key and no internet connection are needed for the simulation, the 3D city, comparison, advisor,
scenarios and reports. Live weather and earthquake refresh need internet access; without it the cards fall back to
cached or bundled data and say so.

## Guided presentation (about 6–8 minutes)

Start with the **Presentation** button (top bar or sidebar). Use **Next / Previous**, **Restart**, **Skip
demonstration** or **Exit guided mode** (to interact freely). The progress bar shows the current step. Each step has a
presenter note.

| # | Step | What happens in the app | What to say |
| --- | --- | --- | --- |
| 1 | Introduce CITYPULSE AI | Command Center | Purpose; offline by design; every number is labelled as simulated, live or recorded. |
| 2 | Weather forecast | Live Open-Meteo refresh for the selected city | Point at the source line and "Last successful update". If it is cached or demo, say so. |
| 3 | Representative 3D city | Opens the 3D simulator; cinematic intro (press **Skip intro** to skip) | Procedural buildings, roads and terrain; no survey data. |
| 4 | Heavy-rainfall scenario | Applies the *Heavy* preset: 50 mm/h for 120 min, 3-hour horizon | The numbers are documented on the Model page. |
| 5 | Start the simulation | Playback at fixed 5-minute steps | The same engine feeds every panel. |
| 6 | Progressive accumulation | Pauses mid-storm; water builds up | Drag the timeline or click the chart to scrub. |
| 7 | Vulnerable zone | The highest-peak zone is selected | Risk classes are illustrative thresholds. |
| 8 | Inspect a building | A building in that zone is highlighted, with the inspector open | Building values come from the zone model. |
| 9 | AI Solution Advisor | Rule-based suggestions with evidence | "Explainable, not a black box." |
| 10 | Apply hypothetical improvements | Advisor suggestions are averaged into one virtual scenario | Explicitly *hypothetical*. |
| 11 | Compare before and after | Split view with the same rain and terrain | Drag the split slider. Low-performance mode uses a before/after toggle. |
| 12 | Calculated improvements | Table of before, after and reduction, all from the engine | Nothing is hard-coded. |
| 13 | Earthquake monitoring | Recorded USGS feed, filters and schematic map | Recorded events, not early warnings. |
| 14 | Report | Consistent report with CSV, JSON and print export | Same figures as the dashboard. |

## What changed in this upgrade (useful when presenting)

- The dashboard opens with a compact KPI strip, an isometric city preview, a live plan map and new charts.
- The 3D city now has detailed roofs, balconies, solar panels, footpaths, crossings, channels, bridges and two lighting
  modes (toggle the sun/moon button in the viewport).
- **Start** the simulation to see rain particles, clouds and wet roads; **Pause** / **Reset** smoothly stop the effects.
- Press **Fullscreen** in the viewport: only small floating panels remain, and orbit/zoom/picking keep working. Press
  **Esc** to exit.
- The comparison now offers three modes: two synchronised canvases, a split slider and a single viewport.
- The advisor shows a model-measured effect for each suggestion, and "Apply to scenario" recalculates the comparison.
- The selected city survives a page refresh (session storage), so you can open on Hyderabad and still return to it.

## Things to try live (if time allows)

- **Camera:** toolbar buttons for isometric, top-down, street-level and reset; scroll or pinch to zoom; drag to orbit.
- **Layers:** toggle *Flood risk*, *Water depth*, *Elevation*, *Drainage network*, *Vulnerability*, *Road access* and
  *Hypothetical fixes*.
- **Cities:** switch to Mumbai or Kochi from the top bar. The zone model, parameters and weather change.
- **Scenarios:** save the current run, duplicate it, compare up to three scenarios, export CSV or JSON, and import a
  file (invalid files are rejected with reasons).
- **Notifications:** the bell shows an unread count, category filters, source labels and mark-as-read actions.
- **Settings:** rendering quality, reduced motion, °C/°F, mm/in, m/ft, m³/ML and default layers. Settings persist after a reload.
- **Mobile:** resize the window; the sidebar becomes a drawer and the simulator stacks its controls.

## Talking points

- **Transparent:** equations are on the Model & Data page; thresholds are configurable; tests check conservation of water.
- **Honest data labels:** verified, synthetic, procedural, hypothetical and recorded data are all labelled.
- **Deterministic:** the same inputs always give the same outputs, so demonstrations are reproducible.
- **Resilient:** if the network fails, the app keeps running on cached or bundled data and reports the status.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| 3D view says WebGL is unavailable | Use a recent Chrome/Edge/Firefox, or enable hardware acceleration. The 2D grid fallback still shows the same results. |
| Weather card shows *Cached* or *API unavailable* | Expected without internet. Use **Refresh** when the network is back. |
| Frame rate drops | Settings → Rendering quality → Low. The app also steps quality down automatically once if the first seconds run below about 24 fps. |
| A saved scenario is missing | Invalid stored entries are skipped and reported in Notifications. Re-import the exported JSON. |
