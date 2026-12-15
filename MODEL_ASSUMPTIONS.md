# Model assumptions, equations and data provenance

CITYPULSE AI simulates urban surface water in a **representative** 5 × 5 grid of 1 km² zones (25 km² in total) for each
supported city. The model is illustrative. It is designed to show how drainage, storage, permeability, green cover and
infiltration interact, and to compare hypothetical improvements under identical conditions. It is **not** a validated
flood forecast, and its outputs must not be used for operational decisions or evacuation guidance.

## 1. Verified versus synthetic information

| Category | Source | Verified? |
| --- | --- | --- |
| Live weather (temperature, humidity, precipitation, 24 h outlook) | Open-Meteo forecast API (`/api/weather`) | Verified external source; values depend on the provider |
| Bundled weather snapshot | Open-Meteo, captured at build time (`src/data/weather-snapshot.json`) | Recorded; labelled with capture date |
| Earthquake events (M4.5+, 7 days) | USGS Earthquake Hazards Program GeoJSON feed (`/api/earthquakes`) | Recorded catalogue; labelled with feed date |
| Bundled earthquake snapshot | USGS feed captured at build time (`src/data/usgs-snapshot.json`) | Recorded; labelled |
| City-centre coordinates | Approximate public reference values (rounded to 4 decimals) | Reference only, not survey-grade |
| City elevation (`demElevationM`) | Open-Meteo digital elevation value at the city centre | Verified source value; the zone model is smoothed around it |
| Locality names | Representative names for labelling | Not survey data |
| Zone parameters (density, green, permeability, drainage, storage, blockage) | Synthetic city means ± seeded deviations | **Synthetic** |
| Terrain relief, soils, infiltration, storm presets | Synthetic assumptions per city | **Synthetic / illustrative** |
| Buildings, trees, roads, lanes, signals, drains, vehicles, bridges | Procedural geometry | **Procedural visualisation** |
| Interventions | User or advisor-defined changes | **Hypothetical** |

## 2. Spatial model

- Grid: 5 × 5 zones, row-major index `r·5 + c`. Zone `(r, c)` has a representative centre at
  `lat = city_lat + (2 − r)·0.009°` and `lon = city_lon + (c − 2)·0.009°/cos(lat)`, i.e. ≈ 1 km spacing.
- Zone area `A = 1,000,000 m²`.
- Terrain: elevation `z_i = z_DEM + R·(0.6·(0.5 − b_i) + 0.4·(n_i − 0.5))`, where `R` is the synthetic relief (2–12 m),
  `b_i = exp(−((r−3)² + (c−2)²)/3)` creates a low-lying basin, and `n_i` is seeded noise in `[0, 1)`.
- Neighbours: 4-connected (north, south, east, west).

Zone parameters are drawn from a seeded PRNG (mulberry32, seed = FNV-1a hash of the city id). The same city always
produces the same zones. No `Math.random` is used in the model.

## 3. Time stepping

- Fixed time step `Δt = 5 min` (`TIME_STEP_MIN`), independent of the playback speed.
- Horizons: 30 min, 1 h, 3 h, 6 h → 6, 12, 36 and 72 steps.
- Rainfall of intensity `i` (mm/h) falls from t = 0 for `D` minutes. The fraction of step `k` under rain is
  `f_k = clamp((D − (k−1)·Δt)/Δt, 0, 1)`.

## 4. Per-zone, per-step equations

Let `W` be the surface water volume (m³), `S` the storage volume (m³), `d` depth (m).

```
P        = (i/1000) · (Δt/60) · A · f_k              rain volume (m³)
φ        = clamp(0.20 + 0.60·ρ − 0.50·g, 0.05, 0.95)  impervious share (ρ density, g effective green)
P_imp    = P·φ,   P_perv = P·(1 − φ)
C_s      = (k_soil/1000)·(1 + 0.5·g)·(Δt/60)·A·(1 − φ)  soil infiltration capacity (m³/step)
I_p      = min(P_perv, C_s)                           pervious infiltration
I_pv     = min(P_imp·p·0.6, C_s − I_p)                permeable pavement infiltration (p effective permeability)
I_pool   = min(W + inflow, C_s − I_p − I_pv)          post-rain infiltration of stored surface water
inflow   = (P_perv − I_p) + (P_imp − I_pv)
H        = min(W, h_harv·Δt/60)                       rainwater harvesting (h_harv in m³/h)
Q        = q₀·f_cap·(1 + Δcap)·(A/1000)·(1 − b_eff)   effective drain capacity (m³/h)
D        = min(W, Q·Δt/60)                            drainage outflow
d        = max(0, W − S) / A                          depth
```

### Terrain redistribution (after drainage, every step)

```
head_i   = z̄ + (z_i − z̄)·R_scale + d_i               water-surface elevation
frac_ij  = min(0.5, 0.05·(head_i − head_j))   for head_i > head_j, else 0
ponded_i = max(0, W_i − S_i)
flow_ij  = ponded_i · frac_ij · s_i,   s_i = min(1, 1 / Σ_j frac_ij)
W_i     ← W_i − Σ_j flow_ij ;  W_j ← W_j + flow_ij
```

Only water above storage moves downhill, so every zone stays non-negative and total mass is unchanged.
`R_scale` is the terrain relief control (0 = flat, 2 = doubled relief).

### Water-volume conservation

At every step:

```
Σ P − (Σ I + Σ D + Σ H + (Σ W_after − Σ W_before)) = residual
```

The run passes if `max |residual| / max(1, total rain) ≤ 1e-9` and every `W ≥ 0`. The result is shown as
"Water balance passed" in the simulator, the reports and the Model page.

### Other derived outputs

- Peak total volume, end total volume, mean depth (peak and end), affected zones (peak depth ≥ 0.10 m),
  high/severe vulnerability zones, drainage utilisation (`Σ D / Σ Q·T`), road counts.
- Drain utilisation per zone per step: `D_k / (Q·Δt/60)`. The peak utilisation drives drainage recommendations.

## 5. Controls and parameter ranges

| Control | Range | Unit | Default (Hyderabad) | Meaning |
| --- | --- | --- | --- | --- |
| Rainfall intensity | 0–200 | mm/h | 50 (heavy) | Constant intensity during the rainfall duration |
| Rainfall duration | 0–360 (step 15) | min | 120 | Rain falls from t = 0 |
| Horizon | 30, 60, 180, 360 | min | 180 | Simulated period |
| Drainage capacity factor | 0.25–2.0 | × | 1.0 | Multiplier on zone baseline outlet capacity |
| Drainage blockage | 0–0.9 | fraction | 0.30 | City average; zone deviations preserved (clamped to 0.95) |
| Surface permeability | 0–1 | fraction | 0.22 | City average share of permeable pavement |
| Soil infiltration | 0.5–40 | mm/h | 8 | Pervious ground capacity |
| Terrain relief scale | 0–2 | × | 1.0 | Scales elevation deviations from the city mean |
| Storage factor | 0–3 | × | 1.0 | Multiplier on baseline depression storage |
| Green coverage | 0–0.6 | fraction | 0.18 | City average; zone deviations preserved (clamped to 0.9) |

Effective zone values are `base_i + (control − city_mean)`, so the city-wide control shifts every zone while keeping
its synthetic variation.

**Zone baselines** (generated): drainage capacity 2–20 mm/h equivalent; storage 1–30 mm; blockage 0–0.9; green 0.02–0.6;
permeability 0.02–0.9; building density 0.2–0.98.

**City means** (synthetic): see `src/lib/cities.ts`, e.g. Mumbai density 0.78, permeability 0.12, blockage 0.40;
Bengaluru green 0.26, infiltration 12 mm/h; Kolkata blockage 0.42, infiltration 5 mm/h.

**Hypothetical interventions** (virtual, zero by default):

| Intervention | Range | Applied as |
| --- | --- | --- |
| Increased drainage capacity | 0–100 % | `Q × (1 + x/100)` |
| Reduced drainage blockage | 0–100 % | `b_eff × (1 − x/100)` |
| Increased green coverage | 0–30 pts | `g_eff + x/100` |
| Improved permeability | 0–50 pts | `p_eff + x/100` |
| Additional retention storage | 0–50,000 m³/zone | `S + x` |
| Rainwater harvesting | 0–500 m³/h/zone | `H` cap per step |

## 6. Rain presets (illustrative)

| Preset | Intensity | Duration | Total rain | Notes |
| --- | --- | --- | --- | --- |
| Light | 5 mm/h | 60 min | 5 mm | Short shower |
| Moderate | 20 mm/h | 120 min | 40 mm | Sustained rain |
| Heavy | 50 mm/h | 120 min | 100 mm | Demonstration storm (design-style, not an IMD category) |
| Extreme | 100 mm/h | 90 min | 150 mm | Stress test, not a forecast |

Presets set intensity and duration only. Editing either manually switches the scenario to *Custom*.

## 7. Classification thresholds (configurable in `src/lib/risk.ts`)

| Class | Water depth (zone, peak) | Road accessibility (model) |
| --- | --- | --- |
| Low | < 0.10 m | < 0.05 m → "Low simulated depth" |
| Moderate | 0.10 – 0.25 m | 0.05 – 0.15 m → "Moderate simulated depth" |
| High | 0.25 – 0.50 m | 0.15 – 0.30 m → "High simulated depth" |
| Severe | ≥ 0.50 m | ≥ 0.30 m → "Potentially inaccessible (model)" |

These are **illustrative model thresholds**, not official warning levels and not verified road-safety information.
Road depth = `max(0, zone depth + road offset)`, with a synthetic road offset in ±0.10 m.

Vulnerability score = `0.7·min(1, d/0.5 m) + 0.3·ρ`; classes at 0.25 / 0.50 / 0.75.

## 8. Recommendation rules (`src/lib/recommendations.ts`)

Rules run on the **baseline** result for zones with peak depth ≥ 0.10 m (up to 10 zones). Priority = `min(60, 60·d/0.5) + rule weight`.

| Rule | Trigger | Suggested hypothetical value |
| --- | --- | --- |
| Maintenance | effective blockage ≥ 20 % | blockage reduction 50 % |
| Drainage capacity | peak drain utilisation ≥ 85 % | capacity increase `(u/0.70 − 1)·100 %` |
| Retention storage | peak depth ≥ 0.25 m | `ceil((peak volume − storage)/500)·500` m³ |
| Permeability | effective permeability < 40 % and density ≥ 60 % | +20 pts |
| Harvesting | density ≥ 70 % | 5 % of roof-runoff inflow rate (roof = 35 % of zone, 0.8 efficiency) |
| Greening | effective green < 20 % | +10 pts |

When applied as one scenario, suggestions are averaged across flagged zones. The effect is then measured by the engine,
not assumed.

## 9. Presentation and visual scaling (not simulation inputs)

| Item | Value | Note |
| --- | --- | --- |
| Terrain relief exaggeration | ×6 | `RELIEF_EXAGGERATION` in `buildCity.ts`; only affects the drawing |
| Water depth draw scale | ×10 | `DEPTH_VISUAL_EXAGGERATION`; the status strip, legend and panels always show true simulated depths |
| Scene scale | 1 unit = 20 m | Zone 60 units = 1.2 km; block 10 units = 200 m |
| Rain particles | 900 (low) / 2400 (balanced) / 4200 (high) | Purely visual; driven by scenario intensity and the rain window |
| Day/night lighting | visual preference | `sceneTimeOfDay` changes lights, sky and window emissive only |
| Weather (rain, clouds, wet roads) | visual layer | Derived from scenario parameters and the current timeline step; never fed back into the engine |

The simulation itself remains deterministic and independent of any visual setting, camera state or rendering quality.

## 10. Limitations

- The grid is 25 km² and does not represent the real drainage network, culverts, pumps, sewers, watercourses or
  underground infrastructure.
- Rainfall is spatially uniform. Upstream catchment inflow beyond the grid is not modelled.
- Infiltration has no soil-moisture memory and uses constant rates.
- Terrain redistribution is a simplified mass-conserving transfer, not a shallow-water (Saint-Venant) solver.
- Zone-average water surfaces are drawn flat; sub-zone ponding patterns are not shown.
- Outputs are not calibrated or validated against observed flood records.
- Costs, feasibility, land acquisition and maintenance are outside scope.
- Earthquake data are recorded catalogue events and are not forecasts or early warnings.
