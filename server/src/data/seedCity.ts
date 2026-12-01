/**
 * Seeds a city's service nodes and resources from the reference catalogue (Team A).
 *
 *   npx tsx --env-file=../.env src/data/seedCity.ts --all                 # dry run: what would change
 *   npx tsx --env-file=../.env src/data/seedCity.ts --city 0000000001 --apply
 *   npx tsx --env-file=../.env src/data/seedCity.ts --all --population 200000 --apply
 *
 * Safe to re-run: services are upserted on (city_id, key) and keep their current status;
 * resources are added only when the city has no resource with that name.
 */
import { CITY_CODE_PATTERN } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { RESOURCE_CATALOGUE, SERVICE_CATALOGUE } from "./cityCatalogue.ts";

interface CityRow {
  id: string;
  city_code: string;
  name_he: string;
  center_lat: number;
  center_lng: number;
}

export interface SeedResult {
  servicesAdded: number;
  servicesUpdated: number;
  resourcesAdded: number;
}

export async function seedCity(city: CityRow, opts: { population: number; apply: boolean }): Promise<SeedResult> {
  const existing = must(await db().from("service_nodes").select("key").eq("city_id", city.id), "seed: existing nodes") as { key: string }[];
  const have = new Set(existing.map((n) => n.key));
  const existingRes = must(await db().from("resources").select("name_he").eq("city_id", city.id), "seed: existing resources") as { name_he: string }[];
  const haveRes = new Set(existingRes.map((r) => r.name_he));

  const nodes = SERVICE_CATALOGUE.map((s) => ({
    city_id: city.id,
    key: s.key,
    name_he: s.nameHe,
    type: s.type,
    criticality: s.criticality,
    population_served: Math.round(opts.population * s.share),
    depends_on: s.dependsOn,
    backup_type: s.backupType ?? null,
    backup_minutes_remaining: s.backupMinutes ?? null,
    lat: city.center_lat + s.dLat,
    lng: city.center_lng + s.dLng,
  }));
  const resources = RESOURCE_CATALOGUE.filter((r) => !haveRes.has(r.nameHe)).map((r) => ({ city_id: city.id, name_he: r.nameHe, type: r.type, available: true }));

  const result = { servicesAdded: nodes.filter((n) => !have.has(n.key)).length, servicesUpdated: nodes.filter((n) => have.has(n.key)).length, resourcesAdded: resources.length };
  if (!opts.apply) return result;

  // `status` is not in the payload, so a re-run never resets a service that is mid-incident.
  must(await db().from("service_nodes").upsert(nodes, { onConflict: "city_id,key" }), "seed: upsert nodes");
  if (resources.length) must(await db().from("resources").insert(resources), "seed: insert resources");
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const all = args.includes("--all");
  const code = args[args.indexOf("--city") + 1];
  const population = Number(args[args.indexOf("--population") + 1]) || 200_000;

  if (!all && !(args.includes("--city") && code && CITY_CODE_PATTERN.test(code))) {
    console.error("Usage: seedCity.ts (--all | --city <10-digit code>) [--population N] [--apply]");
    process.exit(1);
  }

  let q = db().from("cities").select("id, city_code, name_he, center_lat, center_lng").order("city_code");
  if (!all) q = q.eq("city_code", code!);
  const cities = must(await q, "seed: cities") as CityRow[];
  if (cities.length === 0) {
    console.error("No matching city.");
    process.exit(1);
  }

  console.log(apply ? "Applying:" : "Dry run (add --apply to write):");
  for (const c of cities) {
    const r = await seedCity(c, { population, apply });
    console.log(`  ${c.city_code} ${c.name_he}: +${r.servicesAdded} services (${r.servicesUpdated} updated), +${r.resourcesAdded} resources`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
