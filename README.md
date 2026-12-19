[![CityPulse AI — Rain falls over a city skyline as a radar scans the riverfront. Open the demo.](./citypulse.svg)](https://citypulse-ai-mauve.vercel.app/)

# CITYPULSE AI

**What changes if the same storm hits a city with better drainage?**

I built CityPulse AI to explore that question in 3D. You can follow water as it builds up across a city, inspect a vulnerable area and compare the same storm before and after a proposed improvement.

[**Launch the simulator ↗**](https://citypulse-ai-mauve.vercel.app/) · [Demo guide](./DEMO_GUIDE.md) · [Model assumptions](./MODEL_ASSUMPTIONS.md) · [Development progress](./DEVELOPMENT_PROGRESS.md)

The core simulation works offline without a login or API key. Refreshing external weather and earthquake data requires an internet connection.

## Try the same storm twice

1. **Set the baseline.** Open the 3D simulator, select a city and choose heavy rainfall. Keep the rainfall intensity and duration fixed for both runs.
2. **Find a vulnerable area.** Pause partway through the storm. Select a zone and note its estimated water depth and the time on the simulation clock.
3. **Change the drainage.** Review the advisor’s suggestions and apply a hypothetical improvement. Keep the terrain and rainfall unchanged.
4. **Compare the results.** Use the before-and-after view to inspect the same zone at the same time. Check the depth reading as well as the colour on the map.

<details>
<summary><strong>Why keep the rainfall fixed?</strong></summary>

If the second storm is lighter, the water level could fall even with unchanged drainage. Keeping the storm, terrain, location and time fixed helps isolate the effect of the proposed change within the model.

</details>

<details>
<summary><strong>What else can I explore?</strong></summary>

- **RoadGuard** brings road hazards into the waterlogging scenario. Look for places where standing water could hide an open drain.
- **Weather** shows forecast conditions for the selected city. Check the source and update time before comparing them with the simulation.
- **Earthquake monitoring** shows recorded seismic events. Check the event date and location.
- **Scenarios and reports** help you revisit a comparison and explain which inputs changed.

</details>

## How the simulation works

![CityPulse AI simulation workflow](./citypulse-flow.svg)

Both runs use the same storm and terrain. Compare water depth in the same zone at the same time to see how the proposed drainage change affects the model.

> **Honesty statement**  
> The simulation uses a representative 5 × 5 grid of zones with synthetic parameters. The 3D city is generated procedurally. Weather readings come from an external forecast and earthquake records come from a catalogue. The model cannot issue official flood, earthquake or evacuation warnings.

## Quick start

Use Node.js 22.12 or newer and npm 10+. See [.nvmrc](./.nvmrc) for the project's Node.js version. The core demo runs without a database.

```bash
git clone https://github.com/Harish-Pasunuru/CITYPULSE-AI.git
cd CITYPULSE-AI
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000) or the address printed in your terminal. For an offline presentation, open **Settings → Demonstration mode** to use the bundled data snapshots.

### Optional database check

To enable the PostgreSQL probe at `/api/health`, copy [.env.example](./.env.example) to `.env.local` and set `DATABASE_URL` locally. Keep credentials out of Git.

## Architecture

| Component | Responsibility |
| --- | --- |
| Next.js, React and TypeScript | Render the dashboard and load the 3D scene and comparison view on demand. |
| Zustand | Share scenario inputs and interface settings across views. |
| Simulation engine | Validate inputs with Zod, compute water depth over time and check the water balance at each step. |
| Three.js and React Three Fiber | Display terrain, buildings, roads and water levels for each zone. |
| Solution advisor | Explain suggested changes using model results and rules. |
| Browser storage | Save scenarios, preferences and cached responses on the current device. |

The dashboard, charts and comparison view share the same simulation results. The engine runs independently of React and Three.js, so developers can test the calculations without loading a 3D scene.

## Reading the data

| Source | What it tells you |
| --- | --- |
| Open-Meteo | Weather conditions and forecasts for the selected location. Check the update time and source label. |
| USGS earthquake catalogue | Recorded earthquakes, including their time and location. |
| Zone model | Illustrative depths and risk levels for a generated city. |
| Before-and-after comparison | How a hypothetical intervention changes the model output. |

When a data request fails, check whether the card is showing a cached result or a dated demo snapshot. See [Model assumptions](./MODEL_ASSUMPTIONS.md) for the parameters behind the simulation.

## Controls and accessibility

- Press **Ctrl + K** to open the command palette and **Esc** to close a dialog.
- On touchscreens, drag to orbit and pinch to zoom.
- Adjust reduced motion in Settings. A 2D zone grid displays results when WebGL is unavailable.

## Development checks

| Command | Purpose |
| --- | --- |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm run test` | Run the Vitest suite |
| `npm run build` | Build for production |
| `npm run start` | Serve the production build after building |

Review the [test report](./TEST_REPORT.md), [requirements checklist](./REQUIREMENTS_CHECKLIST.md) and [Phase 3 acceptance report](./PHASE3_ACCEPTANCE_REPORT.md) for test scope and known limitations.

## Deploy on Vercel

Import the repository into Vercel and select the Next.js preset. Configure any required environment variables from the example file in the project settings. Deploy and check the simulator, comparison view and data-source labels.

---

[Pasunuru Harish](https://github.com/Harish-Pasunuru) · [Open CityPulse AI](https://citypulse-ai-mauve.vercel.app/)
