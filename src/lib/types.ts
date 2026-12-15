// Shared domain types for CITYPULSE AI. Every module imports from here so that
// city, simulation, data, UI and storage layers agree on one vocabulary.

export const CITY_IDS = [
  "hyderabad",
  "mumbai",
  "chennai",
  "bengaluru",
  "delhi",
  "kolkata",
  "pune",
  "ahmedabad",
  "kochi",
  "visakhapatnam",
] as const;
export type CityId = (typeof CITY_IDS)[number];

export const VIEW_IDS = [
  "command",
  "simulator",
  "comparison",
  "advisor",
  "earthquakes",
  "cities",
  "scenarios",
  "reports",
  "model",
] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export type RainPresetId = "light" | "moderate" | "heavy" | "extreme" | "custom";
export type HorizonMin = 30 | 60 | 180 | 360;
export type PlaybackSpeed = 1 | 2 | 4 | 8;
export type RoadClass = "main" | "secondary" | "residential";
export type DepthClass = "Low" | "Moderate" | "High" | "Severe";
export type VulnerabilityClass = DepthClass;
export type RoadAccessClass = "low" | "moderate" | "high" | "inaccessible";

/** Environmental and scenario controls. All physical units are SI-based or mm/h as labelled. */
export interface SimulationParams {
  presetId: RainPresetId;
  /** mm/h, constant during the rainfall duration */
  rainfallIntensityMmH: number;
  /** minutes from t = 0 during which rain falls */
  rainfallDurationMin: number;
  /** total simulated horizon in minutes (30, 60, 180, 360) */
  horizonMin: HorizonMin;
  /** multiplier on each zone's baseline drainage capacity */
  drainageCapacityFactor: number;
  /** city-average drainage blockage fraction (0–0.9) */
  drainageBlockage: number;
  /** city-average share of paved surface that is permeable (0–1) */
  surfacePermeability: number;
  /** soil infiltration capacity of pervious ground, mm/h */
  soilInfiltrationMmH: number;
  /** multiplier on terrain elevation deviations from the city mean (0–2) */
  reliefScale: number;
  /** multiplier on each zone's baseline stormwater storage */
  storageFactor: number;
  /** city-average green coverage fraction (0–0.6) */
  greenCoverage: number;
}

/** Hypothetical infrastructure improvements applied on top of the baseline. */
export interface Interventions {
  drainageCapacityIncreasePct: number;
  blockageReductionPct: number;
  greenIncreasePct: number;
  permeabilityIncreasePct: number;
  additionalStorageM3PerZone: number;
  harvestingM3PerHourPerZone: number;
}

/** Keys of the hypothetical intervention set. */
export type InterventionKey = keyof Interventions;

/** Keys of numeric environmental controls (used by the settings and simulator UI). */
export type NumericParamKey = Exclude<keyof SimulationParams, "presetId" | "horizonMin">;

export interface CityMeans {
  density: number;
  green: number;
  permeability: number;
  drainageMmH: number;
  storageMm: number;
  blockage: number;
  soilMmH: number;
}

export interface CityProfile {
  id: CityId;
  code: string;
  name: string;
  state: string;
  /** approximate city-centre reference coordinates (verified public reference values, rounded) */
  lat: number;
  lon: number;
  timezone: string;
  /** Open-Meteo DEM elevation at the city centre (verified data source) */
  demElevationM: number;
  /** synthetic terrain relief amplitude, metres (synthetic parameter) */
  reliefM: number;
  /** synthetic city-average parameters used to generate the 5×5 zone model */
  means: CityMeans;
  /** representative locality names used as labels (not survey data) */
  localities: string[];
  /** Set only on location-derived models; bundled presets are measured/reference data. */
  syntheticLocation?: boolean;
  notes: string;
}

export interface ZoneBase {
  id: string;
  row: number;
  col: number;
  index: number;
  locality: string;
  /** representative grid-cell centre (synthetic placement around the city centre) */
  lat: number;
  lon: number;
  /** world-space position for the 3D scene (units: 1 unit = 20 m) */
  x: number;
  z: number;
  elevationM: number;
  areaM2: number;
  buildingDensity: number;
  greenCoverage: number;
  surfacePermeability: number;
  /** baseline drainage capacity, expressed as equivalent rainfall rate over the zone area */
  drainageCapacityMmH: number;
  drainageBlockage: number;
  /** baseline depression/detention storage, expressed as depth over the zone area */
  storageCapacityMm: number;
  roadClass: RoadClass;
  /** synthetic offset of the representative road relative to the zone-average water surface, metres */
  roadOffsetM: number;
}

/**
 * A zone model for a location that has no bundled preset. The geometry and
 * hydraulic parameters are representative (assumed from the nearest bundled
 * profile) and are flagged so every view can label them as such.
 */
export interface LocationCityProfile extends Omit<CityProfile, "id"> {
  id: string;
  syntheticLocation: true;
}

export type CityModelProfile = CityProfile | LocationCityProfile;

export type CityModel = CityModelProfile & {
  zones: ZoneBase[];
};

export interface StepSnapshot {
  minute: number;
  zoneVolumeM3: number[];
  zoneDepthM: number[];
  totalVolumeM3: number;
  cumRainfallM3: number;
  cumInfiltratedM3: number;
  cumDrainedM3: number;
  cumHarvestedM3: number;
}

export interface ZoneOutcome {
  zoneId: string;
  locality: string;
  index: number;
  elevationM: number;
  areaM2: number;
  buildingDensity: number;
  effectiveGreen: number;
  effectivePermeability: number;
  effectiveBlockage: number;
  effectiveDrainM3H: number;
  effectiveStorageM3: number;
  impervious: number;
  rainfallM3: number;
  infiltratedM3: number;
  drainedM3: number;
  harvestedM3: number;
  peakDepthM: number;
  peakDepthMinute: number;
  peakVolumeM3: number;
  finalDepthM: number;
  finalVolumeM3: number;
  peakDrainUtilisation: number;
  peakRoadDepthM: number;
  depthClass: DepthClass;
  vulnerability: VulnerabilityClass;
  roadAccess: RoadAccessClass;
}

export interface SimulationSummary {
  zoneCount: number;
  peakTotalVolumeM3: number;
  endTotalVolumeM3: number;
  totalRainfallM3: number;
  totalInfiltratedM3: number;
  totalDrainedM3: number;
  totalHarvestedM3: number;
  maxDepthM: number;
  maxDepthZoneId: string;
  peakMeanDepthM: number;
  endMeanDepthM: number;
  affectedZones: number;
  highVulnerabilityZones: number;
  inaccessibleRoadZones: number;
  drainageUtilisation: number;
  roadCounts: Record<RoadAccessClass, number>;
  vulnerabilityCounts: Record<VulnerabilityClass, number>;
}

export interface ConservationReport {
  maxAbsResidualM3: number;
  relativeResidual: number;
  minVolumeM3: number;
  passed: boolean;
}

export interface SimulationResult {
  cityId: string;
  params: SimulationParams;
  interventions: Interventions;
  timeStepMin: number;
  horizonMin: number;
  steps: StepSnapshot[];
  zones: ZoneOutcome[];
  summary: SimulationSummary;
  conservation: ConservationReport;
}

export interface Scenario {
  id: string;
  name: string;
  /** Preset id when the scenario was saved at a bundled city (null otherwise). */
  cityId: CityId | null;
  /** Full location snapshot so a non-preset scenario restores the same place. */
  location: ActiveLocation | null;
  params: SimulationParams;
  interventions: Interventions;
  createdAt: string;
  updatedAt: string;
}

export interface WeatherHourly {
  time: string;
  precipitationMm: number;
  probabilityPct: number;
  temperatureC: number;
}

export interface WeatherDay {
  date: string;
  weatherCode: number;
  maxTempC: number;
  minTempC: number;
  precipitationMm: number;
  probabilityPct: number;
  windMaxKmh: number;
}

export interface WeatherSnapshot {
  /** Preset city id, or a location key for non-preset (search / GPS) locations. */
  cityId: string;
  locationName?: string;
  timezone: string;
  source: string;
  fetchedAt: string;
  observedAt: string;
  temperatureC: number;
  relativeHumidityPct: number;
  precipitationMm: number;
  windSpeedKmh: number;
  weatherCode: number;
  hourly: WeatherHourly[];
  daily: WeatherDay[];
}

export interface QuakeEvent {
  id: string;
  mag: number;
  place: string;
  timeIso: string;
  lat: number;
  lon: number;
  depthKm: number;
  url: string;
}

export interface QuakeFeed {
  events: QuakeEvent[];
  feedGeneratedAt: string | null;
  sourceLabel: string;
  fetchedAt: string;
}

export type ConnectionStatus =
  | "idle"
  | "loading"
  | "connected"
  | "cached"
  | "offline"
  | "api-unavailable"
  | "demo";

export type DataOrigin = "live" | "cached" | "bundled" | "none";

export interface DataState<T> {
  status: ConnectionStatus;
  origin: DataOrigin;
  data: T | null;
  source: string;
  lastSuccessAt: string | null;
  error: string | null;
}

export type LayerKey =
  | "elevation"
  | "floodRisk"
  | "waterDepth"
  | "drainage"
  | "vulnerability"
  | "roadAccess"
  | "interventions";
export type LayerState = Record<LayerKey, boolean>;

export type CameraCommand =
  | "isometric"
  | "top"
  | "street"
  | "free"
  | "zoomIn"
  | "zoomOut"
  | "reset";

export type RenderQuality = "low" | "balanced" | "high";
export type ReducedMotionPref = "system" | "on" | "off";

export interface Preferences {
  renderQuality: RenderQuality;
  reducedMotion: ReducedMotionPref;
  temperatureUnit: "C" | "F";
  rainfallUnit: "mm" | "in";
  depthUnit: "m" | "ft";
  volumeUnit: "m3" | "ML";
  demoMode: boolean;
  /** day or night rendering of the 3D city (visual preference only; not a simulation input) */
  sceneTimeOfDay: "day" | "night";
  defaultLayers: LayerState;
}

/** Comparison workspace presentation. "split" renders two synchronised canvases. */
export type ComparisonMode = "split" | "slider" | "toggle";

export type NotificationCategory = "simulation" | "data" | "earthquake" | "scenario" | "system";

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  source: string;
  createdAt: string;
  read: boolean;
}

export interface Toast {
  id: number;
  tone: "success" | "info" | "warning" | "error";
  message: string;
}

export interface ObjectSelection {
  kind: "building" | "road";
  zoneIndex: number;
  /** index into the static geometry list (buildings or road segments) */
  index: number;
}

export interface CacheShape {
  /** Keyed by location id (preset city id for bundled cities). */
  weather: Partial<Record<string, WeatherSnapshot>>;
  quakes: QuakeFeed | null;
}

// ---------------------------------------------------------------------------
// Phase 3 — location intelligence, guided tours, RoadGuard, geographic data
// ---------------------------------------------------------------------------

/** Where the active location came from; shown in the UI so provenance is never ambiguous. */
export type LocationSource = "preset" | "search" | "gps" | "fallback";

/**
 * The single authoritative location shared by every module.
 * `id` doubles as the weather cache key and equals the preset city id when the
 * location matches one of the bundled profiles.
 */
export interface ActiveLocation {
  id: string;
  cityId: CityId | null;
  name: string;
  state: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  timezone: string;
  elevationM: number | null;
  source: LocationSource;
  accuracyM: number | null;
  updatedAt: string;
}

/** One row returned by the Open-Meteo geocoding API. */
export interface GeocodingResult {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  countryCode: string;
  admin1: string | null;
  timezone: string | null;
  elevationM: number | null;
  population: number | null;
}

export type HazardCategory =
  | "uncovered-drain"
  | "missing-manhole"
  | "waterlogged-road"
  | "damaged-road"
  | "pothole"
  | "road-closure"
  | "other";

export type HazardVerification = "verified" | "community" | "demonstration";
export type HazardSeverity = "low" | "moderate" | "high";

/** Extensible hazard record; the source of every RoadGuard warning. */
export interface HazardRecord {
  id: string;
  category: HazardCategory;
  lat: number;
  lon: number;
  severity: HazardSeverity;
  description: string;
  source: string;
  verification: HazardVerification;
  locality: string;
  reportedAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface HazardAlert {
  hazard: HazardRecord;
  distanceKm: number;
}

/** A single step of a module tour. `target` is a stable DOM selector. */
export interface TourStep {
  target: string;
  title: string;
  body: string;
  placement?: "bottom" | "top" | "right" | "left";
}

export interface TourDefinition {
  id: ViewId;
  version: number;
  steps: TourStep[];
}

export interface TourProgress {
  version: number;
  completed: ViewId[];
  skipped: ViewId[];
  /** Tour currently open, if any (not persisted across reloads). */
  active?: { tour: ViewId; step: number };
}

/** One OSM building footprint with optional recorded height. */
export interface GeoBuilding {
  id: string;
  ring: Array<[number, number]>;
  heightM: number;
  levels: number | null;
  footprintAreaM2: number;
  heightSource: "mapped" | "estimated";
  geometrySource: string | null;
}

export interface GeoRoad {
  id: string;
  points: Array<[number, number]>;
  class: RoadClass;
  widthM: number;
}

export interface GeoWater {
  id: string;
  ring: Array<[number, number]>;
  kind: "river" | "lake" | "canal" | "pond";
}

export interface LandCoverSummary {
  urbanPct: number;
  forestPct: number;
  wetlandPct: number;
  cropPct: number;
  barrenPct: number;
  shrubPct: number;
  unclassifiedPct: number;
}

/** Regular elevation grid in metres above sea level. */
export interface ElevationGrid {
  originLat: number;
  originLon: number;
  cellSizeM: number;
  cols: number;
  rows: number;
  values: number[];
}

/** Normalised geographic snapshot for one bounded area around an active location. */
export interface GeographicDataset {
  locationId: string;
  bounds: { minLat: number; minLon: number; maxLat: number; maxLon: number };
  buildings: GeoBuilding[];
  roads: GeoRoad[];
  waters: GeoWater[];
  elevation: ElevationGrid | null;
  provider: string;
  fetchedAt: string;
  partial: boolean;
  status: "ok" | "partial" | "unavailable";
  release: string | null;
  attribution: string | null;
  counts: {
    buildings: number;
    roads: number;
    waters: number;
    landCoverCells?: number;
    tilesRead?: number;
    featuresDropped?: number;
  };
  landCover?: LandCoverSummary | null;
  /** Human-readable note when some feature classes were unavailable. */
  notes: string | null;
}
