/**
 * Seeds a city's response resources from the reference catalogue (Team A).
 * City services are no longer seeded here: the system admin manages one list for all cities
 * (service_catalog, migration 005), and the database copies it into every city.
 *
 *   npx tsx --env-file=../.env src/data/seedCity.ts --all                 # dry run: what would change
 *   npx tsx --env-file=../.env src/data/seedCity.ts --city 0000000001 --apply
 *
 * Safe to re-run: resources are added only when the city has no resource with that name.
 */
import { CITY_CODE_PATTERN } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { RESOURCE_CATALOGUE } from "./cityCatalogue.ts";

interface CityRow {
  id: string;
  city_code: string;
  name_he: string;
}

export interface SeedResult {
  resourcesAdded: number;
}

export async function seedCity(city: CityRow, opts: { apply: boolean }): Promise<SeedResult> {
  const existing = must(await db().from("resources").select("name_he").eq("city_id", city.id), "seed: existing resources") as { name_he: string }[];
  const have = new Set(existing.map((r) => r.name_he));
  const resources = RESOURCE_CATALOGUE.filter((r) => !have.has(r.nameHe)).map((r) => ({ city_id: city.id, name_he: r.nameHe, type: r.type, available: true }));
  if (opts.apply && resources.length) must(await db().from("resources").insert(resources), "seed: insert resources");
  return { resourcesAdded: resources.length };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const all = args.includes("--all");
  const code = args[args.indexOf("--city") + 1];

  if (!all && !(args.includes("--city") && code && CITY_CODE_PATTERN.test(code))) {
    console.error("Usage: seedCity.ts (--all | --city <10-digit code>) [--apply]");
    process.exit(1);
  }

  let q = db().from("cities").select("id, city_code, name_he").order("city_code");
  if (!all) q = q.eq("city_code", code!);
  const cities = must(await q, "seed: cities") as CityRow[];
  if (cities.length === 0) {
    console.error("No matching city.");
    process.exit(1);
  }

  console.log(apply ? "Applying:" : "Dry run (add --apply to write):");
  for (const c of cities) {
    const r = await seedCity(c, { apply });
    console.log(`  ${c.city_code} ${c.name_he}: +${r.resourcesAdded} resources`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
