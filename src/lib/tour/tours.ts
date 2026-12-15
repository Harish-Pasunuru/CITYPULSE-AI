// One independent guided tour per dashboard module.
//
// Each step points at a stable `data-tour` anchor (or a fallback selector) that
// exists in the real markup. Tours never invent controls: a step whose target is
// missing is skipped by the overlay rather than pointing at empty space.
//
// Selectors are intentionally semantic (`data-tour`) instead of positional class
// names, so styling changes do not silently break the walkthrough.

import type { TourDefinition, ViewId } from "@/lib/types";

const anchor = (id: string) => `[data-tour="${id}"]`;

export const TOURS: Record<ViewId, TourDefinition> = {
  command: {
    id: "command",
    version: 1,
    steps: [
      {
        target: anchor("command-location"),
        title: "Start from the right city",
        body: "Search any city worldwide, or use your device's current position. The chosen location drives weather, distances and geographic context; the simulation grid stays on the bundled city profile until you switch it.",
      },
      {
        target: anchor("command-stats"),
        title: "Scenario at a glance",
        body: "Rainfall intensity, peak stored water, maximum depth, affected zones and drainage utilisation update together as you change rainfall or interventions.",
      },
      {
        target: anchor("command-weather"),
        title: "Live weather with its source",
        body: "Weather comes from Open-Meteo. If the request fails, the panel keeps the last cached forecast or falls back to the bundled snapshot and says which one it is showing.",
      },
      {
        target: anchor("command-seismic"),
        title: "Recorded seismic activity",
        body: "Earthquakes are recorded USGS catalogue events, not predictions. The feed shows its own timestamp and source.",
      },
      {
        target: anchor("command-actions"),
        title: "Jump into the workspace",
        body: "Open the 3D simulator, compare scenarios, or start the guided presentation.",
      },
      {
        target: anchor("command-plan"),
        title: "Where the water pools",
        body: "The plan view highlights the zones carrying the deepest simulated water at the selected timeline step.",
      },
    ],
  },
  simulator: {
    id: "simulator",
    version: 1,
    steps: [
      {
        target: anchor("sim-presets"),
        title: "Pick a rainfall scenario",
        body: "Light, moderate, heavy and extreme presets set the rainfall rate and duration together. Extreme uses 100 mm/h for 90 minutes.",
      },
      {
        target: anchor("sim-rainfall"),
        title: "Fine-tune the rainfall",
        body: "The intensity slider feeds the engine directly and drives the rain particles, so heavier rainfall is both numerically and visually stronger.",
      },
      {
        target: anchor("sim-viewport"),
        title: "Explore the 3D city",
        body: "Drag to orbit, scroll or pinch to zoom. Camera presets (cinematic, isometric, top-down, street level) and the fullscreen control sit above the viewport.",
      },
      {
        target: anchor("sim-layers"),
        title: "Switch visual layers",
        body: "Elevation colouring, flood-risk tint, water depth, drainage network, vulnerability and hypothetical improvements can each be toggled. Layer changes never alter the simulation.",
      },
      {
        target: anchor("sim-timeline"),
        title: "Play the clock",
        body: "Start, pause and resume the simulation; the timeline advances in 5-minute steps. Reset returns to T+00:00 without changing your parameters.",
      },
      {
        target: anchor("sim-stats"),
        title: "Read the live numbers",
        body: "Water now, peak water, maximum depth and drainage use are computed from the engine result at the current step — not animated decoration.",
      },
      {
        target: anchor("sim-zone"),
        title: "Inspect a zone",
        body: "Click a zone in the 3D view or the plan to inspect its depth, risk class, drainage performance and recommendations.",
      },
      {
        target: anchor("sim-interventions"),
        title: "Test hypothetical measures",
        body: "Intervention sliders model drainage capacity, blockage, storage, permeability, greening and harvesting. Apply advisor suggestions in one action, or clear them.",
      },
      {
        target: anchor("sim-save"),
        title: "Save the scenario",
        body: "Name and save the current parameters locally, then manage, duplicate or export them from the Scenarios module.",
      },
    ],
  },
  comparison: {
    id: "comparison",
    version: 1,
    steps: [
      {
        target: anchor("compare-modes"),
        title: "Choose a comparison layout",
        body: "Two synchronised views, a draggable split slider, or a single view — the underlying simulation stays identical.",
      },
      {
        target: anchor("compare-baseline"),
        title: "Baseline",
        body: "The left (or first) canvas shows the scenario before hypothetical interventions.",
      },
      {
        target: anchor("compare-intervention"),
        title: "With interventions",
        body: "The second canvas applies the intervention set and recomputes the same deterministic engine.",
      },
      {
        target: anchor("compare-metrics"),
        title: "What changed",
        body: "Peak volume, maximum depth and affected zones are compared side by side; differences are labelled as hypothetical.",
      },
    ],
  },
  advisor: {
    id: "advisor",
    version: 1,
    steps: [
      {
        target: anchor("advisor-list"),
        title: "Rule-based recommendations",
        body: "Interventions are generated by transparent rules over zone depth, blockage, density and imperviousness. Nothing here is a prediction of real-world performance.",
      },
      {
        target: anchor("advisor-apply"),
        title: "Apply or clear",
        body: "\"Use advisor suggestions\" writes the recommended values into the simulator sliders; Clear restores zero.",
      },
      {
        target: anchor("advisor-limits"),
        title: "How the rules work",
        body: "The disclosure below lists the thresholds behind every suggestion, plus the honesty notes: effects are model-measured, not field-verified, and cost, land and maintenance are not modelled.",
      },
    ],
  },
  earthquakes: {
    id: "earthquakes",
    version: 1,
    steps: [
      {
        target: anchor("quake-map"),
        title: "Regional context",
        body: "Recent events are plotted around the active location; the map is context, not an early-warning display.",
      },
      {
        target: anchor("quake-list"),
        title: "Event list",
        body: "Magnitude, place, depth and time for each recorded event, newest first.",
      },
      {
        target: anchor("quake-filters"),
        title: "Filter the feed",
        body: "Narrow the list by minimum magnitude. The feed never implies that a quiet map means no risk.",
      },
    ],
  },
  cities: {
    id: "cities",
    version: 1,
    steps: [
      {
        target: anchor("cities-search"),
        title: "Find any place on Earth",
        body: "The search box queries the Open-Meteo geocoding index worldwide; results show region, country and coordinates.",
      },
      {
        target: anchor("cities-map"),
        title: "Representative plan",
        body: "The plan view draws the synthetic zone model: building density, roads and drainage are representative, not a survey or a basemap.",
      },
      {
        target: anchor("cities-presets"),
        title: "Bundled presets",
        body: "Ten preset profiles carry city-specific model defaults. Selecting a preset also resets the simulation parameters.",
      },
    ],
  },
  scenarios: {
    id: "scenarios",
    version: 1,
    steps: [
      {
        target: anchor("scenarios-list"),
        title: "Saved scenarios",
        body: "Scenarios are stored in this browser with their original city, parameters and interventions.",
      },
      {
        target: anchor("scenarios-save"),
        title: "Save the current run",
        body: "Give the scenario a name; it is written to LocalStorage immediately.",
      },
      {
        target: anchor("scenarios-actions"),
        title: "Load, duplicate, export",
        body: "Load returns the simulator to that exact configuration; duplicate copies it; export writes a JSON bundle you can re-import.",
      },
    ],
  },
  reports: {
    id: "reports",
    version: 1,
    steps: [
      {
        target: anchor("reports-summary"),
        title: "Summary of the run",
        body: "Peak and ending volumes, rainfall totals, infiltration, drainage and harvesting are summarised with units.",
      },
      {
        target: anchor("reports-export"),
        title: "Export and print",
        body: "Download the zone table as CSV or the full report as JSON, or print a clean copy. Every figure is regenerated from the engine at export time.",
      },
    ],
  },
  model: {
    id: "model",
    version: 1,
    steps: [
      {
        target: anchor("model-method"),
        title: "How the engine works",
        body: "A deterministic 5-minute-step mass-balance model: rainfall inflow equals infiltration + drainage + harvesting + storage change.",
      },
      {
        target: anchor("model-data"),
        title: "Data sources",
        body: "Weather (Open-Meteo), earthquakes (USGS) and elevation (Open-Meteo DEM) are live or bundled; building footprints and terrain are synthetic unless a real-geography mode is enabled.",
      },
      {
        target: anchor("model-assumptions"),
        title: "Assumptions and limits",
        body: "Drainage capacity, blockage, permeability and storage are documented modelling assumptions, not measured infrastructure data.",
      },
    ],
  },
};
