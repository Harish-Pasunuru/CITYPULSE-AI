// Centralised, deterministic urban waterlogging engine.
//
// Units: lengths m, areas m², volumes m³, rates mm/h or m³/h, time in minutes.
// Fixed time step: TIME_STEP_MIN. No randomness: identical inputs give identical outputs.
// The engine is pure: rendering, charts, advisor, reports and scenarios all consume its output.
//
// Per-zone, per-step sequence:
//   1. Rain P = i × Δt × A × (fraction of step under rain)
//   2. Impervious share receives rain as runoff; pervious share infiltrates up to soil capacity
//   3. Permeable pavement takes a share of impervious runoff, limited by remaining soil capacity
//   4. Remaining soil capacity removes some ponded surface water (post-rain infiltration)
//   5. Harvesting removes water up to its rate
//   6. Drainage removes water up to effective outlet capacity (capacity × (1 − blockage))
//   7. Terrain redistribution moves ponded water (above storage) downhill to neighbours
//   8. Depth = max(0, volume − storage) / area
// Conservation: rain = infiltration + drainage + harvesting + Δstored volume, checked every step.

import { DEPTH_THRESHOLDS_M, classifyDepth, classifyRoadAccess, vulnerabilityClass } from "@/lib/risk";
import type {
  CityModel,
  ConservationReport,
  Interventions,
  RoadAccessClass,
  SimulationParams,
  SimulationResult,
  SimulationSummary,
  StepSnapshot,
  VulnerabilityClass,
  ZoneBase,
  ZoneOutcome,
} from "@/lib/types";
import { interventionsSchema, paramsSchema, ZERO_INTERVENTIONS } from "@/lib/simulation/presets";

export const TIME_STEP_MIN = 5;

export const MODEL = {
  /** extra infiltration capacity per unit green fraction (vegetated soils infiltrate more) */
  GREEN_INFILTRATION_BOOST: 0.5,
  /** share of impervious runoff that a fully permeable pavement can infiltrate */
  PAVEMENT_EFFICIENCY: 0.6,
  MAX_GREEN: 0.9,
  MAX_BLOCKAGE: 0.95,
  /** fraction of ponded water transferred per metre of head difference, per step */
  REDISTRIBUTION_PER_M: 0.05,
  /** cap on the fraction of ponded water sent to a single neighbour per step */
  REDISTRIBUTION_MAX_FRACTION: 0.5,
  /** relative tolerance for the per-step water balance */
  CONSERVATION_REL_TOL: 1e-9,
} as const;

export const NO_INTERVENTIONS: Interventions = ZERO_INTERVENTIONS;

export interface EffectiveZone {
  index: number;
  areaM2: number;
  effectiveGreen: number;
  effectivePermeability: number;
  effectiveBlockage: number;
  impervious: number;
  drainM3H: number;
  storageM3: number;
  harvestM3H: number;
  roadOffsetM: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Combines a zone's baseline with the city-wide control. Zone deviations from the city mean are preserved. */
export function effectiveZone(
  zone: ZoneBase,
  city: CityModel,
  p: SimulationParams,
  iv: Interventions,
): EffectiveZone {
  const A = zone.areaM2;
  const effectiveGreen = clamp(
    zone.greenCoverage + (p.greenCoverage - city.means.green) + iv.greenIncreasePct / 100,
    0,
    MODEL.MAX_GREEN,
  );
  const effectivePermeability = clamp(
    zone.surfacePermeability + (p.surfacePermeability - city.means.permeability) + iv.permeabilityIncreasePct / 100,
    0,
    1,
  );
  const baseBlockage = clamp(zone.drainageBlockage + (p.drainageBlockage - city.means.blockage), 0, MODEL.MAX_BLOCKAGE);
  const effectiveBlockage = baseBlockage * (1 - iv.blockageReductionPct / 100);
  const drainMmH = zone.drainageCapacityMmH * p.drainageCapacityFactor * (1 + iv.drainageCapacityIncreasePct / 100);
  const impervious = clamp(0.2 + 0.6 * zone.buildingDensity - 0.5 * effectiveGreen, 0.05, 0.95);
  return {
    index: zone.index,
    areaM2: A,
    effectiveGreen,
    effectivePermeability,
    effectiveBlockage,
    impervious,
    drainM3H: (drainMmH / 1000) * A * (1 - effectiveBlockage),
    storageM3: (zone.storageCapacityMm / 1000) * A * p.storageFactor + iv.additionalStorageM3PerZone,
    harvestM3H: iv.harvestingM3PerHourPerZone,
    roadOffsetM: zone.roadOffsetM,
  };
}

function neighbourIndices(zones: ZoneBase[]): number[][] {
  const key = (r: number, c: number) => r * 1000 + c;
  const lookup = new Map<number, number>();
  zones.forEach((z, i) => lookup.set(key(z.row, z.col), i));
  const offsets: Array<[number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  return zones.map((z) => {
    const out: number[] = [];
    for (const [dr, dc] of offsets) {
      const j = lookup.get(key(z.row + dr, z.col + dc));
      if (j !== undefined) out.push(j);
    }
    return out;
  });
}

/** Gravity-driven transfer of ponded (above-storage) water to lower neighbours. Mass-conserving. */
function redistribute(W: number[], storage: number[], head: number[], neighbours: number[][]): void {
  const n = W.length;
  const delta = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const ponded = Math.max(0, W[i] - storage[i]);
    if (ponded <= 0) continue;
    const fractions = neighbours[i].map((j) =>
      head[i] > head[j] ? Math.min(MODEL.REDISTRIBUTION_MAX_FRACTION, MODEL.REDISTRIBUTION_PER_M * (head[i] - head[j])) : 0,
    );
    const total = fractions.reduce((a, b) => a + b, 0);
    const scale = total > 1 ? 1 / total : 1;
    neighbours[i].forEach((j, k) => {
      const flow = ponded * fractions[k] * scale;
      if (flow > 0) {
        delta[i] -= flow;
        delta[j] += flow;
      }
    });
  }
  for (let i = 0; i < n; i++) {
    W[i] = Math.max(0, W[i] + delta[i]);
  }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function runSimulation(
  city: CityModel,
  paramsInput: SimulationParams,
  interventionsInput: Interventions = ZERO_INTERVENTIONS,
): SimulationResult {
  // Negative or out-of-range inputs are rejected here (throws ZodError).
  const params = paramsSchema.parse(paramsInput);
  const iv = interventionsSchema.parse(interventionsInput);

  const n = city.zones.length;
  if (n === 0) throw new Error("City model has no zones");

  const dtH = TIME_STEP_MIN / 60;
  const nSteps = Math.round(params.horizonMin / TIME_STEP_MIN);
  const eff = city.zones.map((z) => effectiveZone(z, city, params, iv));
  const storage = eff.map((e) => e.storageM3);
  const meanElev = city.zones.reduce((s, z) => s + z.elevationM, 0) / n;
  const elevEff = city.zones.map((z) => meanElev + (z.elevationM - meanElev) * params.reliefScale);
  const neighbours = neighbourIndices(city.zones);

  const W = new Array<number>(n).fill(0);
  const depthOf = (i: number) => Math.max(0, W[i] - storage[i]) / eff[i].areaM2;

  const rain = new Array<number>(n).fill(0);
  const infil = new Array<number>(n).fill(0);
  const drained = new Array<number>(n).fill(0);
  const harvested = new Array<number>(n).fill(0);
  const peakDepth = new Array<number>(n).fill(0);
  const peakDepthMinute = new Array<number>(n).fill(0);
  const peakVolume = new Array<number>(n).fill(0);
  const peakUtil = new Array<number>(n).fill(0);
  const peakRoad = new Array<number>(n).fill(0);

  let cumRain = 0;
  let cumInfil = 0;
  let cumDrain = 0;
  let cumHarv = 0;
  let maxAbsResidual = 0;
  let minVolume = 0;

  const makeSnapshot = (minute: number): StepSnapshot => {
    const depths = W.map((_, i) => depthOf(i));
    return {
      minute,
      zoneVolumeM3: W.slice(),
      zoneDepthM: depths,
      totalVolumeM3: sum(W),
      cumRainfallM3: cumRain,
      cumInfiltratedM3: cumInfil,
      cumDrainedM3: cumDrain,
      cumHarvestedM3: cumHarv,
    };
  };

  const steps: StepSnapshot[] = [makeSnapshot(0)];

  for (let k = 1; k <= nSteps; k++) {
    const tStart = (k - 1) * TIME_STEP_MIN;
    const rainFrac = clamp((params.rainfallDurationMin - tStart) / TIME_STEP_MIN, 0, 1);
    const totalBefore = sum(W);
    let stepRain = 0;
    let stepInfil = 0;
    let stepDrain = 0;
    let stepHarv = 0;

    for (let i = 0; i < n; i++) {
      const e = eff[i];
      const A = e.areaM2;
      const P = (params.rainfallIntensityMmH / 1000) * dtH * A * rainFrac;
      const rainImp = P * e.impervious;
      const rainPerv = P - rainImp;

      const soilCap =
        (params.soilInfiltrationMmH / 1000) * (1 + MODEL.GREEN_INFILTRATION_BOOST * e.effectiveGreen) * dtH * A * (1 - e.impervious);
      const infilPerv = Math.min(rainPerv, soilCap);
      let soilLeft = soilCap - infilPerv;

      const pavInf = Math.min(rainImp * e.effectivePermeability * MODEL.PAVEMENT_EFFICIENCY, soilLeft);
      soilLeft -= pavInf;

      let w = W[i] + (rainPerv - infilPerv) + (rainImp - pavInf);
      const poolInf = Math.min(w, soilLeft);
      w -= poolInf;

      const hv = Math.min(w, e.harvestM3H * dtH);
      w -= hv;

      const dr = Math.min(w, e.drainM3H * dtH);
      w -= dr;

      W[i] = Math.max(0, w);

      const inf = infilPerv + pavInf + poolInf;
      rain[i] += P;
      infil[i] += inf;
      drained[i] += dr;
      harvested[i] += hv;
      stepRain += P;
      stepInfil += inf;
      stepDrain += dr;
      stepHarv += hv;

      const capStep = e.drainM3H * dtH;
      if (capStep > 0) peakUtil[i] = Math.max(peakUtil[i], dr / capStep);
    }

    const heads = W.map((w, i) => elevEff[i] + Math.max(0, w - storage[i]) / eff[i].areaM2);
    redistribute(W, storage, heads, neighbours);

    const totalAfter = sum(W);
    const residual = stepRain - (stepInfil + stepDrain + stepHarv) - (totalAfter - totalBefore);
    maxAbsResidual = Math.max(maxAbsResidual, Math.abs(residual));
    cumRain += stepRain;
    cumInfil += stepInfil;
    cumDrain += stepDrain;
    cumHarv += stepHarv;

    for (let i = 0; i < n; i++) {
      minVolume = Math.min(minVolume, W[i]);
      const depth = depthOf(i);
      if (depth > peakDepth[i]) {
        peakDepth[i] = depth;
        peakDepthMinute[i] = k * TIME_STEP_MIN;
      }
      peakVolume[i] = Math.max(peakVolume[i], W[i]);
      peakRoad[i] = Math.max(peakRoad[i], Math.max(0, depth + eff[i].roadOffsetM));
    }

    steps.push(makeSnapshot(k * TIME_STEP_MIN));
  }

  const zones: ZoneOutcome[] = city.zones.map((z, i) => {
    const e = eff[i];
    return {
      zoneId: z.id,
      locality: z.locality,
      index: i,
      elevationM: z.elevationM,
      areaM2: e.areaM2,
      buildingDensity: z.buildingDensity,
      effectiveGreen: e.effectiveGreen,
      effectivePermeability: e.effectivePermeability,
      effectiveBlockage: e.effectiveBlockage,
      effectiveDrainM3H: e.drainM3H,
      effectiveStorageM3: e.storageM3,
      impervious: e.impervious,
      rainfallM3: rain[i],
      infiltratedM3: infil[i],
      drainedM3: drained[i],
      harvestedM3: harvested[i],
      peakDepthM: peakDepth[i],
      peakDepthMinute: peakDepthMinute[i],
      peakVolumeM3: peakVolume[i],
      finalDepthM: depthOf(i),
      finalVolumeM3: W[i],
      peakDrainUtilisation: peakUtil[i],
      peakRoadDepthM: peakRoad[i],
      depthClass: classifyDepth(peakDepth[i]),
      vulnerability: vulnerabilityClass(peakDepth[i], z.buildingDensity),
      roadAccess: classifyRoadAccess(peakRoad[i]),
    };
  });

  const roadCounts: Record<RoadAccessClass, number> = { low: 0, moderate: 0, high: 0, inaccessible: 0 };
  const vulnerabilityCounts: Record<VulnerabilityClass, number> = { Low: 0, Moderate: 0, High: 0, Severe: 0 };
  zones.forEach((z) => {
    roadCounts[z.roadAccess] += 1;
    vulnerabilityCounts[z.vulnerability] += 1;
  });

  let maxDepthIdx = 0;
  zones.forEach((z, i) => {
    if (z.peakDepthM > zones[maxDepthIdx].peakDepthM) maxDepthIdx = i;
  });

  const drainCapacityHorizon = sum(eff.map((e) => e.drainM3H)) * (params.horizonMin / 60);
  const peakMeanDepth = Math.max(...steps.map((s) => sum(s.zoneDepthM) / n));
  const totalRainfallM3 = cumRain;
  const relativeResidual = maxAbsResidual / Math.max(1, totalRainfallM3);

  const summary: SimulationSummary = {
    zoneCount: n,
    peakTotalVolumeM3: Math.max(...steps.map((s) => s.totalVolumeM3)),
    endTotalVolumeM3: steps[steps.length - 1].totalVolumeM3,
    totalRainfallM3,
    totalInfiltratedM3: cumInfil,
    totalDrainedM3: cumDrain,
    totalHarvestedM3: cumHarv,
    maxDepthM: zones[maxDepthIdx].peakDepthM,
    maxDepthZoneId: zones[maxDepthIdx].zoneId,
    peakMeanDepthM: peakMeanDepth,
    endMeanDepthM: sum(steps[steps.length - 1].zoneDepthM) / n,
    affectedZones: zones.filter((z) => z.peakDepthM >= DEPTH_THRESHOLDS_M.moderate).length,
    highVulnerabilityZones: vulnerabilityCounts.High + vulnerabilityCounts.Severe,
    inaccessibleRoadZones: roadCounts.inaccessible,
    drainageUtilisation: drainCapacityHorizon > 0 ? cumDrain / drainCapacityHorizon : 0,
    roadCounts,
    vulnerabilityCounts,
  };

  const conservation: ConservationReport = {
    maxAbsResidualM3: maxAbsResidual,
    relativeResidual,
    minVolumeM3: minVolume,
    passed: relativeResidual <= MODEL.CONSERVATION_REL_TOL && minVolume >= 0,
  };

  return {
    cityId: city.id,
    params,
    interventions: iv,
    timeStepMin: TIME_STEP_MIN,
    horizonMin: params.horizonMin,
    steps,
    zones,
    summary,
    conservation,
  };
}

export interface MetricDefinition {
  key: string;
  label: string;
  unit: string;
  read: (r: SimulationResult) => number;
}

export const COMPARISON_METRICS: MetricDefinition[] = [
  { key: "peakTotalVolumeM3", label: "Peak accumulated water", unit: "m³", read: (r) => r.summary.peakTotalVolumeM3 },
  { key: "endTotalVolumeM3", label: "Water remaining at horizon", unit: "m³", read: (r) => r.summary.endTotalVolumeM3 },
  { key: "maxDepthM", label: "Maximum simulated depth", unit: "m", read: (r) => r.summary.maxDepthM },
  { key: "peakMeanDepthM", label: "Average simulated depth (peak)", unit: "m", read: (r) => r.summary.peakMeanDepthM },
  { key: "affectedZones", label: "Affected representative zones", unit: "zones", read: (r) => r.summary.affectedZones },
  { key: "highVulnerabilityZones", label: "High / severe vulnerability zones", unit: "zones", read: (r) => r.summary.highVulnerabilityZones },
  { key: "inaccessibleRoadZones", label: "Roads potentially inaccessible (model)", unit: "zones", read: (r) => r.summary.inaccessibleRoadZones },
];

export interface MetricDelta {
  key: string;
  label: string;
  unit: string;
  before: number;
  after: number;
  change: number;
  /** positive = improvement; null when the baseline is zero */
  reductionPct: number | null;
}

export interface ComparisonResult {
  before: SimulationResult;
  after: SimulationResult;
  deltas: MetricDelta[];
}

/** Runs the baseline (no interventions) and the improved scenario with the same engine and inputs. */
export function compareRuns(city: CityModel, params: SimulationParams, improved: Interventions): ComparisonResult {
  const before = runSimulation(city, params, ZERO_INTERVENTIONS);
  const after = runSimulation(city, params, improved);
  const deltas: MetricDelta[] = COMPARISON_METRICS.map((m) => {
    const b = m.read(before);
    const a = m.read(after);
    return {
      key: m.key,
      label: m.label,
      unit: m.unit,
      before: b,
      after: a,
      change: a - b,
      reductionPct: b > 0 ? ((b - a) / b) * 100 : null,
    };
  });
  return { before, after, deltas };
}
