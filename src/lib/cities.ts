// City presets. Coordinates are approximate city-centre reference values.
// Elevation is taken from the Open-Meteo DEM snapshot bundled in src/data.
// Every other numeric parameter is a SYNTHETIC modelling assumption (see MODEL_ASSUMPTIONS.md).

import snapshot from "@/data/weather-snapshot.json";
import { CITY_IDS, type CityId, type CityProfile } from "@/lib/types";

const snapshotCities = (snapshot as unknown as { cities: Record<string, { elevation?: number }> }).cities;

function demElevation(id: CityId): number {
  const value = snapshotCities[id]?.elevation;
  return typeof value === "number" ? value : 0;
}

export const CITY_PROFILES: Record<CityId, CityProfile> = {
  hyderabad: {
    id: "hyderabad",
    code: "HYD",
    name: "Hyderabad",
    state: "Telangana",
    lat: 17.385,
    lon: 78.4867,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("hyderabad"),
    reliefM: 8,
    means: { density: 0.62, green: 0.18, permeability: 0.22, drainageMmH: 8, storageMm: 7, blockage: 0.3, soilMmH: 8 },
    localities: ["Banjara Hills", "Jubilee Hills", "Madhapur", "Gachibowli", "Kukatpally", "Secunderabad", "Ameerpet", "Begumpet", "Mehdipatnam", "LB Nagar", "Dilsukhnagar", "Charminar", "Abids", "Nampally", "Himayatnagar", "Miyapur", "Uppal", "Kondapur"],
    notes: "Demonstration city. Dense core with a low-lying central basin and mixed red-soil and rock-influenced infiltration (synthetic).",
  },
  mumbai: {
    id: "mumbai",
    code: "BOM",
    name: "Mumbai",
    state: "Maharashtra",
    lat: 19.076,
    lon: 72.8777,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("mumbai"),
    reliefM: 6,
    means: { density: 0.78, green: 0.1, permeability: 0.12, drainageMmH: 6, storageMm: 5, blockage: 0.4, soilMmH: 6 },
    localities: ["Bandra", "Andheri", "Kurla", "Dadar", "Colaba", "Borivali", "Malad", "Chembur", "Sion", "Powai", "Worli", "Ghatkopar"],
    notes: "Very dense coastal city profile with high impervious share and high blockage assumption (synthetic).",
  },
  chennai: {
    id: "chennai",
    code: "MAA",
    name: "Chennai",
    state: "Tamil Nadu",
    lat: 13.0827,
    lon: 80.2707,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("chennai"),
    reliefM: 3,
    means: { density: 0.7, green: 0.14, permeability: 0.15, drainageMmH: 6.5, storageMm: 6, blockage: 0.38, soilMmH: 10 },
    localities: ["T. Nagar", "Adyar", "Velachery", "Anna Nagar", "Guindy", "Tambaram", "Kodambakkam", "Perambur", "Royapuram", "Porur", "Mylapore", "Ambattur"],
    notes: "Very flat coastal profile with low relief, so redistribution is weak and local storage dominates (synthetic).",
  },
  bengaluru: {
    id: "bengaluru",
    code: "BLR",
    name: "Bengaluru",
    state: "Karnataka",
    lat: 12.9716,
    lon: 77.5946,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("bengaluru"),
    reliefM: 10,
    means: { density: 0.6, green: 0.26, permeability: 0.3, drainageMmH: 9, storageMm: 8, blockage: 0.25, soilMmH: 12 },
    localities: ["Koramangala", "Indiranagar", "Whitefield", "Jayanagar", "Malleshwaram", "Hebbal", "Yelahanka", "Electronic City", "Marathahalli", "BTM Layout", "Rajajinagar", "Shivajinagar"],
    notes: "Higher green share and infiltration than the dense-core profiles; rolling terrain (synthetic).",
  },
  delhi: {
    id: "delhi",
    code: "DEL",
    name: "Delhi",
    state: "Delhi NCT",
    lat: 28.6139,
    lon: 77.209,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("delhi"),
    reliefM: 5,
    means: { density: 0.68, green: 0.16, permeability: 0.14, drainageMmH: 7, storageMm: 6, blockage: 0.32, soilMmH: 6 },
    localities: ["Connaught Place", "Karol Bagh", "Dwarka", "Rohini", "Saket", "Lajpat Nagar", "Janakpuri", "Laxmi Nagar", "Shahdara", "Okhla", "Vasant Kunj", "Pitampura"],
    notes: "Alluvial plain with moderate relief and dense mixed-use zones (synthetic).",
  },
  kolkata: {
    id: "kolkata",
    code: "CCU",
    name: "Kolkata",
    state: "West Bengal",
    lat: 22.5726,
    lon: 88.3639,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("kolkata"),
    reliefM: 2,
    means: { density: 0.74, green: 0.12, permeability: 0.12, drainageMmH: 5.5, storageMm: 5, blockage: 0.42, soilMmH: 5 },
    localities: ["Park Street", "Salt Lake", "Howrah", "Ballygunge", "Behala", "Garia", "Dum Dum", "Tollygunge", "New Town", "Shyambazar", "Kalighat", "Jadavpur"],
    notes: "Very flat deltaic profile with low infiltration and high blockage assumptions (synthetic).",
  },
  pune: {
    id: "pune",
    code: "PNQ",
    name: "Pune",
    state: "Maharashtra",
    lat: 18.5204,
    lon: 73.8567,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("pune"),
    reliefM: 12,
    means: { density: 0.58, green: 0.2, permeability: 0.24, drainageMmH: 8.5, storageMm: 8, blockage: 0.26, soilMmH: 8 },
    localities: ["Kothrud", "Hadapsar", "Viman Nagar", "Shivajinagar", "Hinjewadi", "Kharadi", "Aundh", "Baner", "Wakad", "Swargate", "Deccan Gymkhana", "Yerwada"],
    notes: "Undulating terrain with a river corridor and mixed IT and residential zones (synthetic).",
  },
  ahmedabad: {
    id: "ahmedabad",
    code: "AMD",
    name: "Ahmedabad",
    state: "Gujarat",
    lat: 23.0225,
    lon: 72.5714,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("ahmedabad"),
    reliefM: 3,
    means: { density: 0.66, green: 0.12, permeability: 0.18, drainageMmH: 7, storageMm: 6, blockage: 0.3, soilMmH: 7 },
    localities: ["Navrangpura", "Satellite", "Maninagar", "Bodakdev", "Vastrapur", "Naroda", "Chandkheda", "Ellisbridge", "Ghatlodia", "Bopal", "Thaltej"],
    notes: "Low-relief semi-arid profile with a riverfront corridor (synthetic).",
  },
  kochi: {
    id: "kochi",
    code: "COK",
    name: "Kochi",
    state: "Kerala",
    lat: 9.9312,
    lon: 76.2673,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("kochi"),
    reliefM: 2,
    means: { density: 0.55, green: 0.3, permeability: 0.26, drainageMmH: 9, storageMm: 7, blockage: 0.33, soilMmH: 14 },
    localities: ["Ernakulam", "Fort Kochi", "Kakkanad", "Edappally", "Vyttila", "Thevara", "Palarivattom", "Aluva", "Kaloor", "Marine Drive", "Tripunithura", "Panampilly Nagar"],
    notes: "Backwater-influenced coastal profile with high green share and sandy-laterite infiltration (synthetic).",
  },
  visakhapatnam: {
    id: "visakhapatnam",
    code: "VTZ",
    name: "Visakhapatnam",
    state: "Andhra Pradesh",
    lat: 17.6868,
    lon: 83.2185,
    timezone: "Asia/Kolkata",
    demElevationM: demElevation("visakhapatnam"),
    reliefM: 12,
    means: { density: 0.6, green: 0.2, permeability: 0.2, drainageMmH: 8, storageMm: 7, blockage: 0.3, soilMmH: 10 },
    localities: ["Dwaraka Nagar", "MVP Colony", "Siripuram", "Gajuwaka", "Madhurawada", "Rushikonda", "Seethammadhara", "Akkayyapalem", "Pendurthi", "Maharanipeta", "Asilmetta", "Kancharapalem"],
    notes: "Hilly coastal terrain with steep local gradients and a mix of hills and valleys (synthetic).",
  },
};

export const CITY_LIST: CityProfile[] = CITY_IDS.map((id) => CITY_PROFILES[id]);

export function isCityId(value: string): value is CityId {
  return (CITY_IDS as readonly string[]).includes(value);
}
