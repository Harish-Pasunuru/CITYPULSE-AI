import { CITY_PROFILES } from "@/lib/cities";

export function findDifferentCityMention(question: string, selectedCity: string): string | null {
  const normalise = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase();
  const selected = normalise(selectedCity);
  const candidates = Object.values(CITY_PROFILES).map((city) => city.name).sort((a, b) => b.length - a.length);

  for (const city of candidates) {
    if (normalise(city) === selected) continue;
    const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(question)) return city;
  }
  return null;
}
