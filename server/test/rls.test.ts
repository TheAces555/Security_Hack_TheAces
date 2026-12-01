/**
 * Runs the real migrations in an in-process Postgres (PGlite) with a minimal stub of Supabase's
 * auth schema, then checks tenant isolation as the browser's `authenticated` role would see it.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

const migration = (f: string) => readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${f}`, import.meta.url)), "utf8");

const BS_USER = "11111111-1111-1111-1111-111111111111";
const ASH_USER = "22222222-2222-2222-2222-222222222222";
const POLICE_USER = "33333333-3333-3333-3333-333333333333";

let db: PGlite;

async function as(userId: string | null, sql: string) {
  await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${userId ?? ""}', false);`);
  try {
    return (await db.query<Record<string, unknown>>(sql)).rows;
  } finally {
    await db.exec("reset role;");
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
  `);
  await db.exec(migration("001_init.sql"));
  await db.exec(migration("002_rls.sql"));
  await db.exec(migration("003_grants.sql"));
  await db.exec(migration("004_identifiers.sql"));
  await db.exec(`
    insert into auth.users values ('${BS_USER}', 'bs'), ('${ASH_USER}', 'ash'), ('${POLICE_USER}', 'police');
    select public.create_city('באר שבע', 31.25, 34.79);
    select public.create_city('אשדוד', 31.8, 34.65);
    select public.create_agency('משטרה', 'POLIC');
    select public.create_agency('מד"א', 'RESCU');
    insert into agency_city_access (agency_id, city_id) select a.id, c.id from agencies a, cities c where a.category = 'POLIC' and c.city_code = '0000000001';
    insert into profiles (user_id, full_name, role, city_id) select '${BS_USER}', 'bs', 'city_commander', id from cities where city_code = '0000000001';
    insert into profiles (user_id, full_name, role, city_id) select '${ASH_USER}', 'ash', 'city_commander', id from cities where city_code = '0000000002';
    insert into profiles (user_id, full_name, role, agency_id) select '${POLICE_USER}', 'police', 'agency_user', id from agencies where category = 'POLIC';
    insert into incidents (city_id, title_he) select id, 'אירוע ' || city_code from cities;
    insert into reports (city_id, agency_id, source_channel, occurred_at, domain, title_he, reported_severity)
      select c.id, a.id, 'API', now(), 'SECURITY', 'דיווח משטרה ' || c.city_code, 3 from cities c, agencies a where a.category = 'POLIC';
    insert into reports (city_id, source_channel, occurred_at, domain, title_he, reported_severity)
      select id, 'MANUAL', now(), 'INFRASTRUCTURE', 'דיווח ידני ' || city_code, 2 from cities;
    insert into audit_log (actor_type, action, success) values ('SYSTEM', 'test', true);
    insert into agency_api_keys (agency_id, key_hash, label) select id, repeat('a', 64), 'k' from agencies limit 1;
  `);
});

describe("row level security", () => {
  it("a city user sees only their own city", async () => {
    expect(await as(BS_USER, "select title_he from incidents")).toEqual([{ title_he: "אירוע 0000000001" }]);
    expect(await as(BS_USER, "select city_code from cities")).toEqual([{ city_code: "0000000001" }]);
    expect(await as(ASH_USER, "select title_he from incidents")).toEqual([{ title_he: "אירוע 0000000002" }]);
  });

  it("filtering explicitly by another city's id still returns nothing", async () => {
    const rows = await as(BS_USER, "select i.* from incidents i join cities c on c.id = i.city_id where c.city_code = '0000000002'");
    expect(rows).toHaveLength(0);
  });

  it("an agency user sees only the reports it submitted, in every city", async () => {
    const rows = await as(POLICE_USER, "select title_he from reports order by title_he");
    expect(rows.map((r) => r.title_he)).toEqual(["דיווח משטרה 0000000001", "דיווח משטרה 0000000002"]);
    expect(await as(POLICE_USER, "select * from incidents")).toHaveLength(0);
  });

  it("an agency user sees only the cities that authorised it", async () => {
    expect(await as(POLICE_USER, "select city_code from cities")).toEqual([{ city_code: "0000000001" }]);
  });

  it("anonymous callers see nothing", async () => {
    expect(await as(null, "select * from incidents")).toHaveLength(0);
    expect(await as(null, "select * from reports")).toHaveLength(0);
  });

  it("audit_log and agency_api_keys are unreadable from the browser", async () => {
    await expect(as(BS_USER, "select * from audit_log")).rejects.toThrow(/permission denied/);
    await expect(as(BS_USER, "select * from agency_api_keys")).rejects.toThrow(/permission denied/);
  });

  it("browsers cannot write, even to their own city", async () => {
    await expect(as(BS_USER, "insert into incidents (city_id, title_he) select public.current_city_id(), 'x'")).rejects.toThrow(/permission denied/);
    await expect(as(BS_USER, "update incidents set risk_score = 0")).rejects.toThrow(/permission denied/);
    await expect(as(BS_USER, "delete from reports")).rejects.toThrow(/permission denied/);
  });
});

describe("identifiers", () => {
  it("assigns 10-digit city codes in creation order", async () => {
    const rows = (await db.query<{ city_code: string }>("select city_code from cities order by city_code")).rows;
    expect(rows.map((r) => r.city_code)).toEqual(["0000000001", "0000000002"]);
  });

  it("assigns agency codes as category + running number", async () => {
    await db.exec("select public.create_agency('משטרה 2', 'POLIC')");
    const rows = (await db.query<{ agency_code: string }>("select agency_code from agencies order by agency_code")).rows;
    expect(rows.map((r) => r.agency_code)).toEqual(["POLIC00000", "POLIC00001", "RESCU00000"]);
  });

  it("rejects malformed codes and mismatched categories", async () => {
    await expect(db.exec("insert into cities (city_code, name_he, center_lat, center_lng) values ('123', 'x', 0, 0)")).rejects.toThrow(/check/);
    await expect(db.exec("insert into agencies (name_he, category, agency_code) values ('x', 'POLIC', 'WATER00009')")).rejects.toThrow(/check/);
    await expect(db.exec("select public.create_agency('x', 'NOPE!')")).rejects.toThrow();
  });

  it("browsers cannot create cities or agencies", async () => {
    await expect(as(BS_USER, "select public.create_city('x', 0, 0)")).rejects.toThrow(/permission denied/);
    await expect(as(BS_USER, "select public.create_agency('x', 'CYBER')")).rejects.toThrow(/permission denied/);
  });
});

describe("cross-city integrity", () => {
  it("rejects a task in one city pointing at another city's incident", async () => {
    await expect(
      db.exec(`insert into tasks (city_id, incident_id, title_he, priority, origin)
        select (select id from cities where city_code = '0000000001'),
               (select i.id from incidents i join cities c on c.id = i.city_id where c.city_code = '0000000002'), 'x', 'HIGH', 'MANUAL'`),
    ).rejects.toThrow(/foreign key/);
  });
});
