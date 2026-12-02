/**
 * Runs the real migrations in an in-process Postgres (PGlite) with a minimal stub of Supabase's
 * auth schema, then checks tenant isolation as the browser's `authenticated` role would see it.
 */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";
import { runReportFusion } from "../src/analysis/pipeline.ts";
import type { FusionCommit, FusionSnapshot, FusionStore, FusionWrite } from "../src/analysis/fusionStore.ts";
import { fusionPolicy } from "../src/analysis/fusionPolicy.ts";
import { assessCityRisk, type CityMcdmInput } from "../src/analysis/mcdm.ts";
import { buildIncidentWorkflowAdvice, type IncidentWorkflowSnapshot } from "../src/ai/incidentWorkflowSnapshot.ts";
import { validateDecisionResponse } from "../src/ai/decisionResponse.ts";
import type { Resource, Task } from "@ccc/shared";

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
    create role anon; create role authenticated; create role service_role bypassrls;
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
  await db.exec(migration("005_resolved_at_service_catalog.sql"));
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
  await db.exec(migration("006_structured_reports.sql"));
  await db.exec(migration("007_report_fusion.sql"));
  await db.exec(migration("008_incident_criteria.sql"));
  await db.exec(migration("009_city_risk_snapshot.sql"));
  await db.exec(migration("010_resource_allocation.sql"));
  await db.exec(migration("011_exercise_briefing_review.sql"));
  await db.exec(migration("012_dynamic_exercises.sql"));
  await db.exec(migration("013_synthetic_incident_ai_jobs.sql"));
  await db.exec(migration("014_reported_demo_ai.sql"));
});

describe("autonomous synthetic incident AI queue", () => {
  it("serializes generations, keeps the cooldown and retry, discards changed snapshots and stops at closure", async () => {
    const city = (await db.query<{ id: string }>("select id from cities order by city_code limit 1")).rows[0]!.id;
    const exercise = (await db.query<{ id: string }>(
      "insert into synthetic_exercises(city_id, created_by, catalog_id) values ($1,$2,'utilities-v1') returning id", [city, BS_USER])).rows[0]!.id;
    const sync = (revision: number, state: string, fingerprint: string) => db.query(
      "select sync_synthetic_incident_ai_job($1,$2,'E-R1',$3,now(),$4,$5,$6::jsonb)",
      [city, exercise, revision, state, fingerprint, JSON.stringify({ status: state })]);
    const claim = async () => (await db.query<{ job: { lease_token: string; desired_fingerprint: string; source_revision: number } | null }>(
      "select claim_synthetic_incident_ai_job() as job")).rows[0]!.job;
    const advanceCooldown = () => db.query("update synthetic_incident_ai_jobs set last_attempt_at = now() - interval '61 seconds', run_after = now() where exercise_id = $1", [exercise]);
    const dispatch = async (job: NonNullable<Awaited<ReturnType<typeof claim>>>) => (await db.query<{ started: boolean }>(
      "select begin_synthetic_incident_ai_dispatch($1,$2,'E-R1',$3,$4,$5) as started",
      [city, exercise, job.lease_token, job.source_revision, job.desired_fingerprint])).rows[0]!.started;
    const finish = async (job: NonNullable<Awaited<ReturnType<typeof claim>>>, payload: unknown, failed = false) =>
      (await db.query<{ saved: boolean }>("select finish_synthetic_incident_ai_job($1,$2,'E-R1',$3,$4,$5,$6::jsonb,'FALLBACK',$7) as saved",
        [city, exercise, job.lease_token, job.source_revision, job.desired_fingerprint, payload ? JSON.stringify(payload) : null, failed])).rows[0]!.saved;
    const append = (id: string, state: string) => db.query("select append_synthetic_exercise_operation($1,$2,$3,$4,'status',$5)",
      [city, BS_USER, exercise, id, `E-R1:${state}`]);

    await db.exec("set role service_role");
    let published!: string;
    try {
      await sync(0, "OPEN", "a");
      const first = (await claim())!;
      expect(first.desired_fingerprint).toBe("a");
      expect(await dispatch(first)).toBe(true);
      expect(await claim()).toBeNull();
      const now = Date.now();
      expect(await finish(first, { summary_he: "synthetic", exerciseAi: {
        version: 1, exerciseId: exercise, eventId: "E-R1", eventFingerprint: "a", revision: 0, inputFingerprint: "validated-input",
        humanReviewRequired: true, executionAllowed: false, status: "partial", generatedAt: new Date(now - 1000).toISOString(),
        expiresAt: new Date(now + 60_000).toISOString(), recommendations: [{ candidateId: "verify" }],
      } })).toBe(true);
      published = (await db.query<{ latest_briefing_id: string }>("select latest_briefing_id from synthetic_incident_ai_jobs where exercise_id = $1", [exercise]))
        .rows[0]!.latest_briefing_id;
      const otherCity = (await db.query<{ id: string }>("select id from cities where id <> $1 limit 1", [city])).rows[0]!.id;
      await expect(db.query(`insert into synthetic_incident_ai_jobs
        (city_id, exercise_id, event_id, source_revision, source_as_of, incident_status, desired_fingerprint, desired_signal)
        values ($1,$2,'E-R2',0,now(),'OPEN','other','{}'::jsonb)`, [otherCity, exercise])).rejects.toThrow(/foreign key constraint/);
      const approve = (revision: number) => db.query("select confirm_synthetic_incident_ai_recommendation($1,$2,$3,'E-R1',$4,$5,'verify','a')",
        [city, BS_USER, exercise, revision, published]);
      await expect(approve(0)).resolves.toBeDefined();
      await sync(0, "OPEN", "a");
      await advanceCooldown();
      expect(await claim()).toBeNull();
      await db.query(`update briefings set payload = jsonb_set(payload, '{exerciseAi,expiresAt}', to_jsonb(now() - interval '1 second'))
        where city_id = $1 and id = $2`, [city, published]);
      await expect(approve(0)).rejects.toThrow(/EXERCISE_REVIEW_STALE/);
      await db.query(`update briefings set payload = jsonb_set(payload, '{exerciseAi,expiresAt}', to_jsonb(now() + interval '15 minutes'))
        where city_id = $1 and id = $2`, [city, published]);
      await expect(approve(0)).resolves.toBeDefined();
      await db.query(`update synthetic_incident_ai_jobs set completed_fingerprint = null
        where city_id = $1 and exercise_id = $2 and event_id = 'E-R1' and source_revision = 0
          and latest_briefing_id = $3 and desired_fingerprint = 'a' and completed_fingerprint = 'a' and lease_token is null`,
      [city, exercise, published]);
      await expect(approve(0)).rejects.toThrow(/EXERCISE_REVIEW_STALE/);
      const second = (await claim())!;
      expect(second.desired_fingerprint).toBe("a");
      await append("8ed06929-617e-4d60-8cbd-5aaee3b617e1", "IN_TREATMENT");
      await sync(1, "IN_TREATMENT", "c");
      expect(await finish(second, { obsolete: true })).toBe(false);
      expect(await claim()).toBeNull();
      await expect(approve(1)).rejects.toThrow(/EXERCISE_REVIEW_STALE/);

      await advanceCooldown();
      const pending = (await claim())!;
      expect(pending.desired_fingerprint).toBe("c");
      expect(await finish(pending, null, true)).toBe(false);
      const failure = (await db.query(
        "select last_failed, failures, lease_token, run_after > now() as delayed from synthetic_incident_ai_jobs where exercise_id = $1", [exercise])).rows[0];
      expect(failure).toMatchObject({ last_failed: true, failures: 1, lease_token: null, delayed: true });
      expect(await claim()).toBeNull();
      await advanceCooldown();
      const retry = (await claim())!;
      expect(retry.desired_fingerprint).toBe("c");
      await db.query("update synthetic_incident_ai_jobs set lease_until = now() - interval '1 second' where exercise_id = $1", [exercise]);
      expect(await dispatch(retry)).toBe(false);
      await advanceCooldown();
      const recovered = (await claim())!;
      expect(recovered.lease_token).not.toBe(retry.lease_token);
      expect(await dispatch(recovered)).toBe(true);
      await append("8ed06929-617e-4d60-8cbd-5aaee3b617e2", "RESOLVED");
      await sync(2, "RESOLVED", "d");
      expect(await finish(recovered, { obsolete: true })).toBe(false);
      await advanceCooldown();
      expect(await claim()).toBeNull();
    } finally {
      await db.exec("reset role");
    }
    expect((await db.query("select id from briefings where id = $1", [published])).rows).toHaveLength(1);
    expect((await db.query("select id from decisions where briefing_id = $1", [published])).rows).toHaveLength(1);
    await expect(as(BS_USER, "select claim_synthetic_incident_ai_job()")).rejects.toThrow(/permission denied/);
  });
});

describe("synthetic briefing human review", () => {
  it("enforces city, role, valid candidate, freshness, and idempotence without creating a task", async () => {
    const { rows: cities } = await db.query<{ id: string }>("select id from cities order by city_code");
    const [home, away] = cities.map((row) => row.id);
    const { rows: [before] } = await db.query("select count(*) as tasks from tasks");
    const operator = "98989898-9898-9898-9898-989898989898";
    const fingerprint = "fixture-fingerprint";
    await db.query("insert into auth.users values ($1, 'ai-test-operator')", [operator]);
    await db.query("insert into profiles (user_id, full_name, role, city_id) values ($1, 'AI test operator', 'city_operator', $2)", [operator, home]);
    const start = new Date(Date.now() - 60_000).toISOString();
    const end = new Date(Date.now() + 60_000).toISOString();
    const payload = { exerciseAi: {
      version: 1, humanReviewRequired: true, executionAllowed: false, status: "partial",
      recommendations: [{ candidateId: "verify-exercise" }], inputFingerprint: fingerprint, generatedAt: start, expiresAt: end,
    } };
    const { rows: [briefing] } = await db.query<{ id: string }>(
      "insert into briefings (city_id, generated_by, payload) values ($1, 'FALLBACK', $2) returning id", [home, JSON.stringify(payload)]);
    const { rows: [stale] } = await db.query<{ id: string }>(
      "insert into briefings (city_id, generated_by, payload) values ($1, 'FALLBACK', $2) returning id",
      [home, JSON.stringify({ exerciseAi: { ...payload.exerciseAi, expiresAt: start } })]);
    const routine = "select public.confirm_exercise_recommendation($1, $2, $3, $4, $5) as id";
    const review = (city = home, actor = BS_USER, id = briefing!.id, candidate = "verify-exercise", version = fingerprint) =>
      db.query<{ id: string }>(routine, [city, actor, id, candidate, version]);
    await expect(review(away, ASH_USER)).rejects.toThrow("EXERCISE_REVIEW_NOT_FOUND");
    await expect(review(home, operator)).rejects.toThrow("EXERCISE_REVIEW_FORBIDDEN");
    await expect(review(home, ASH_USER)).rejects.toThrow("EXERCISE_REVIEW_FORBIDDEN");
    await expect(review(home, BS_USER, briefing!.id, "wrong-candidate")).rejects.toThrow("EXERCISE_REVIEW_NOT_FOUND");
    await expect(review(home, BS_USER, briefing!.id, "verify-exercise", "different")).rejects.toThrow("EXERCISE_REVIEW_STALE");
    await expect(review(home, BS_USER, stale!.id)).rejects.toThrow("EXERCISE_REVIEW_STALE");
    await expect(as(BS_USER, `select confirm_exercise_recommendation('${home}', '${BS_USER}', '${briefing!.id}', 'verify-exercise', '${fingerprint}')`))
      .rejects.toThrow(/permission denied/);
    const [first, second] = await Promise.all([review(), review()]);
    expect(first.rows).toEqual(second.rows);
    expect(await as(BS_USER, `select option_id, decided_by from decisions where briefing_id = '${briefing!.id}'`))
      .toEqual([{ option_id: "verify-exercise", decided_by: BS_USER }]);
    expect(await as(ASH_USER, `select id from briefings where id = '${briefing!.id}'`)).toEqual([]);
    expect(await as(ASH_USER, `select id from decisions where briefing_id = '${briefing!.id}'`)).toEqual([]);
    expect((await db.query("select count(*) as tasks from tasks")).rows).toEqual([before]);
  });
});

describe("dynamic exercise persistence", () => {
  it("isolates logs, makes retries idempotent and blocks stale generation or approval", async () => {
    const { rows } = await db.query<{ id: string }>("select id from cities order by city_code");
    const home = rows[0]!.id;
    const away = rows[1]!.id;
    const init = async (city: string, actor: string) => (await db.query<{ id: string }>(
      "insert into synthetic_exercises (city_id, created_by, catalog_id) values ($1, $2, 'utilities-v1') returning id", [city, actor])).rows[0]!.id;
    const exercise = await init(home, BS_USER);
    const sibling = await init(home, BS_USER);
    const foreign = await init(away, ASH_USER);
    const first = "ea5d1c98-4e0b-471d-93ec-7722fa1a572b";
    const second = "d59904be-a679-4c36-82ea-39361dbfbbe3";
    const append = (id: string, operation: string, key: string, city = home, actor = BS_USER) =>
      db.query<{ state: { revision: number } }>("select append_synthetic_exercise_operation($1,$2,$3,$4,'report',$5) as state",
        [city, actor, id, operation, key]);
    await expect(append(foreign, first, "power-down")).rejects.toThrow("EXERCISE_NOT_FOUND");
    await expect(append(exercise, first, "power-down", home, ASH_USER)).rejects.toThrow("EXERCISE_FORBIDDEN");
    await expect(append(exercise, first, "free form actual report")).rejects.toThrow("EXERCISE_INVALID_OPERATION");
    await expect(append(exercise, first, "power-followup")).rejects.toThrow("EXERCISE_PREREQUISITE");
    const [one, retry] = await Promise.all([append(exercise, first, "power-down"), append(exercise, first, "power-down")]);
    expect(one.rows[0]?.state.revision).toBe(1);
    expect(retry.rows).toEqual(one.rows);
    await expect(append(exercise, first, "water-pressure")).rejects.toThrow("EXERCISE_OPERATION_CONFLICT");
    await expect(as(BS_USER, "select * from synthetic_exercises")).rejects.toThrow(/permission denied/);

    const briefing = { exerciseAi: { exerciseId: exercise, revision: 1, version: 1, status: "partial",
      humanReviewRequired: true, executionAllowed: false, inputFingerprint: "hash-for-revision-1",
      generatedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 120_000).toISOString(),
      recommendations: [{ candidateId: "verify-1" }],
    } };
    const save = (rev: number, id = exercise) => db.query<{ id: string }>(
      "select save_dynamic_exercise_briefing($1,$2,$3,$4,$5,'FALLBACK') as id", [home, BS_USER, id, rev, JSON.stringify(briefing)]);
    const saved = (await save(1)).rows[0]!.id;
    const confirm = (id = exercise, rev = 1) => db.query(
      "select confirm_dynamic_exercise_recommendation($1,$2,$3,$4,$5,'verify-1','hash-for-revision-1')",
      [home, BS_USER, id, rev, saved]);
    await expect(confirm(sibling, 0)).rejects.toThrow("EXERCISE_REVIEW_NOT_FOUND");
    await expect(confirm()).resolves.toMatchObject({ rows: [expect.any(Object)] });
    expect((await append(exercise, second, "power-followup")).rows[0]?.state.revision).toBe(2);
    await expect(confirm(exercise, 2)).rejects.toThrow("EXERCISE_REVIEW_STALE");
    await expect(save(1)).rejects.toThrow("EXERCISE_REVIEW_STALE");
    expect((await db.query("select revision from synthetic_exercises where id = $1", [sibling])).rows).toEqual([{ revision: 0 }]);
    expect((await db.query("select revision from synthetic_exercises where id = $1", [foreign])).rows).toEqual([{ revision: 0 }]);
    expect(await as(ASH_USER, `select id from briefings where id = '${saved}'`)).toEqual([]);
  });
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

describe("service catalogue", () => {
  const count = async (sql: string) => Number((await db.query<{ n: number }>(sql)).rows[0]!.n);

  it("gives every city, including new ones, the whole catalogue", async () => {
    const perCity = (await db.query<{ n: number }>("select count(*)::int as n from service_nodes group by city_id")).rows.map((r) => r.n);
    expect(perCity).toEqual([15, 15]);
  });

  it("propagates add, edit and delete to every city and keeps each city's status", async () => {
    await db.exec("insert into service_catalog (key, name_he, type, criticality, depends_on) values ('svc_test', 'בדיקה', 'IT_SYSTEM', 2, '{power_grid}')");
    expect(await count("select count(*) as n from service_nodes where key = 'svc_test'")).toBe(2);
    await db.exec("update service_nodes set status = 'DOWN' where key = 'svc_test' and city_id = (select id from cities where city_code = '0000000001')");
    await db.exec("update service_catalog set name_he = 'שם חדש' where key = 'svc_test'");
    const rows = (await db.query<{ name_he: string; status: string }>("select n.name_he, n.status from service_nodes n join cities c on c.id = n.city_id where n.key = 'svc_test' order by c.city_code")).rows;
    expect(rows).toEqual([{ name_he: "שם חדש", status: "DOWN" }, { name_he: "שם חדש", status: "OK" }]);
    await db.exec("update service_catalog set depends_on = '{svc_test}' where key = 'municipal_email'");
    await db.exec("delete from service_catalog where key = 'svc_test'");
    expect(await count("select count(*) as n from service_nodes where key = 'svc_test' or 'svc_test' = any(depends_on)")).toBe(0);
  });

  it("is not readable or writable from the browser", async () => {
    await expect(as(BS_USER, "select * from service_catalog")).rejects.toThrow(/permission denied/);
  });
});

describe("resolution time", () => {
  const read = async () => (await db.query<{ resolved_at: string | null }>("select resolved_at from incidents where title_he = 'אירוע 0000000001'")).rows[0]!.resolved_at;
  const set = (status: string, extra = "") => db.exec(`update incidents set status = '${status}'${extra} where title_he = 'אירוע 0000000001'`);

  it("is set on resolve, kept on later edits and cleared on reopen", async () => {
    expect(await read()).toBeNull();
    await set("RESOLVED");
    const first = await read();
    expect(first).not.toBeNull();
    await set("RESOLVED", ", resolved_at = '2000-01-01'");
    expect(await read()).toEqual(first);
    await set("OPEN");
    expect(await read()).toBeNull();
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

describe("structured reports migration", () => {
  it("preserves legacy reports and leaves new fields null", async () => {
    const rows = await as(BS_USER, `select domain, occurred_at is not null as has_time, reported_severity, event_type, verification_level
      from reports where source_channel = 'MANUAL'`);
    expect(rows).toEqual([{ domain: "INFRASTRUCTURE", has_time: true, reported_severity: 2, event_type: null, verification_level: null }]);
  });

  it("preserves unknown fields and zero impact without changing municipal handling status or isolation", async () => {
    await db.exec(`
      insert into incidents (city_id, title_he)
        select id, 'טיפול עירוני בבדיקה' from cities where city_code = '0000000001';
      insert into reports (city_id, incident_id, source_channel, title_he, event_type, reported_status, impact_value, impact_unit)
        select city_id, id, 'MANUAL', 'דיווח חדש', 'OTHER', 'RESOLVED', 0, 'HOUSEHOLDS'
        from incidents where title_he = 'טיפול עירוני בבדיקה';
    `);
    const query = `select event_type, domain, reported_severity, occurred_at, impact_value::int, verification_level,
      reported_status, status, risk_score from reports r join incidents i on i.id = r.incident_id where r.title_he = 'דיווח חדש'`;
    expect(await as(BS_USER, query)).toEqual([{
      event_type: "OTHER", domain: null, reported_severity: null, occurred_at: null, impact_value: 0,
      verification_level: null, reported_status: "RESOLVED", status: "OPEN", risk_score: null,
    }]);
    expect(await as(ASH_USER, query)).toEqual([]);
    await expect(as(BS_USER, "update reports set verification_level = 'REPORTED' where title_he = 'דיווח חדש'")).rejects.toThrow(/permission denied/);
  });

  it.each([
    ["event_type, domain", "'FIRE', 'CYBER'", "reports_event_domain_check"],
    ["event_type, domain, attack_type", "'WATER', 'INFRASTRUCTURE', 'כופר'", "reports_attack_type_check"],
    ["event_type, verification_level", "'OTHER', 'VERIFIED'", "reports_verification_level_check"],
    ["event_type, impact_value, impact_unit", "'OTHER', 101, 'PERCENT'", "reports_impact_unit_value_check"],
    ["event_type, impact_value, impact_unit", "'OTHER', 1.5, 'PEOPLE'", "reports_impact_unit_value_check"],
  ])("enforces report constraints for %s", async (columns, values, constraint) => {
    await expect(db.exec(`insert into reports (city_id, source_channel, title_he, ${columns})
      select id, 'MANUAL', 'invalid', ${values} from cities where city_code = '0000000001'`)).rejects.toThrow(constraint);
  });
});

describe("atomic fusion on PostgreSQL", () => {
  const cityId = async (code = "0000000001") => (await db.query<{ id: string }>("select id from cities where city_code = $1", [code])).rows[0]!.id;
  const time = "2026-04-17T08:00:00Z";
  const insertReport = async (city: string, title: string, state = "DOWN", observedAt = time, reportId?: string, source = "agency:1") => {
    const data = await db.query<{ id: string }>(`insert into reports (city_id, source_channel, title_he, event_type,
      domain, occurred_at, observed_at, area_name, affected_asset_keys, claims, external_report_id, fusion_source, submission_digest)
      values ($1, 'API', $2, 'POWER', 'INFRASTRUCTURE', $3, $4, $2, array['power_grid'],
      jsonb_build_object('service.power_grid.status', $5::text), $6, $7, 'test-digest') returning id`,
      [city, title, time, observedAt, state, reportId ?? null, source]);
    return data.rows[0]!.id;
  };
  const commit = async (write: FusionWrite, timestamp: string | null = write.at.toISOString()) => {
    const { rows } = await db.query<{ result: FusionCommit }>(`select commit_report_fusion($1, $2, $3, $4, $5, $6, $7, $8) as result`,
      [write.cityId, write.reportId, write.revision, write.decision.incidentId, write.decision.reasons,
        JSON.stringify(write.conflicts.map((c) => ({ peer_id: c.peerId, claim_key: c.claimKey, description_he: c.descriptionHe }))), null, timestamp]);
    return rows[0]!.result;
  };
  const store: FusionStore = {
    async snapshot(city, reportId, policy) {
      const { rows } = await db.query<{ result: FusionSnapshot }>(`select get_report_fusion_snapshot($1, $2, $3, $4) as result`,
        [city, reportId, policy.maxStartMinutes, policy.receiptWindowMinutes]);
      return rows[0]!.result;
    },
    commit,
  };

  it("recomputes concurrent stale decisions and links both independent reports to one new incident", async () => {
    const city = await cityId();
    const first = await insertReport(city, "קליטה במקביל", "DOWN");
    const second = await insertReport(city, "קליטה במקביל", "OK", time, undefined, "agency:2");
    let reads = 0;
    let stale = 0;
    let release: () => void;
    const simultaneous = new Promise<void>((resolve) => { release = resolve; });
    const competing: FusionStore = {
      async snapshot(...args) {
        const view = await store.snapshot(...args);
        if (++reads === 2) release!();
        await simultaneous;
        return view;
      },
      async commit(write) {
        const result = await commit(write);
        if (result.outcome === "stale") stale++;
        return result;
      },
    };
    const results = await Promise.all([runReportFusion(competing, city, first), runReportFusion(competing, city, second)]);
    expect(stale).toBe(1);
    expect(results.filter((r) => r?.created)).toHaveLength(1);
    const incident = results[0]!.incident.id;
    expect(results[1]!.incident.id).toBe(incident);
    expect((await db.query("select id from reports where incident_id = $1", [incident])).rows).toHaveLength(2);
    const conflict = (await db.query<{ id: string; claim_key: string }>("select id, claim_key from contradictions where incident_id = $1", [incident])).rows[0]!;
    expect(conflict.claim_key).toBe("claim:service.power_grid.status");
    await db.query("update contradictions set resolved = true, resolution_note = 'checked' where id = $1", [conflict.id]);
    await runReportFusion(store, city, first);
    await runReportFusion(store, city, second);
    expect((await db.query("select resolved, resolution_note from contradictions where incident_id = $1", [incident])).rows).toEqual([{ resolved: true, resolution_note: "checked" }]);
    expect((await db.query("select kind from timeline where incident_id = $1 order by kind", [incident])).rows).toEqual([{ kind: "INCIDENT" }, { kind: "REPORT" }, { kind: "REPORT" }]);
  });

  it("rolls back a failed commit and safely resumes the saved report", async () => {
    const city = await cityId();
    const id = await insertReport(city, "התאוששות מכשל");
    await expect(runReportFusion({ ...store, commit: (write) => commit(write, null) }, city, id)).rejects.toThrow(/not-null/);
    expect((await db.query("select incident_id from reports where id = $1", [id])).rows).toEqual([{ incident_id: null }]);
    expect((await db.query("select id from incidents where title_he = 'התאוששות מכשל'")).rows).toHaveLength(0);
    const success = await runReportFusion(store, city, id);
    expect(success?.created).toBe(true);
    expect(await runReportFusion(store, city, id)).toBeUndefined();
    expect((await db.query("select id from incidents where title_he = 'התאוששות מכשל'")).rows).toHaveLength(1);
  });

  it("scopes report identifiers by city and source and refuses cross-city references", async () => {
    const city = await cityId();
    const otherCity = await cityId("0000000002");
    const registration = await Promise.allSettled([
      insertReport(city, "אירוע מקומי", "DOWN", time, "source-123"),
      insertReport(city, "אירוע מקומי", "DOWN", time, "source-123"),
    ]);
    const accepted = registration.filter((r) => r.status === "fulfilled");
    expect(accepted).toHaveLength(1);
    expect(registration.find((r) => r.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ code: "23505" }) });
    const report = accepted[0]!.value;
    await expect(insertReport(city, "אירוע מקומי", "DOWN", time, "source-123", "agency:2")).resolves.toBeDefined();
    const other = await insertReport(otherCity, "אירוע מקומי", "DOWN", time, "source-123");
    const first = await runReportFusion(store, city, report);
    const second = await runReportFusion(store, otherCity, other);
    expect((await store.snapshot(city, other, fusionPolicy)).report).toBeNull();
    expect(first?.incident.id).not.toBe(second?.incident.id);
    await expect(db.query("update reports set related_incident_id = $1 where id = $2", [first!.incident.id, other])).rejects.toThrow("reports_related_incident_fk");
    await expect(as(BS_USER, `select get_report_fusion_snapshot('${city}', '${report}', 180, 60)`)).rejects.toThrow(/permission denied/);
  });
});

describe("criterion evidence and city boundaries on PostgreSQL", () => {
  const at = "2026-08-01T10:00:00Z";
  const findIncident = async (code: string) => (await db.query<{ city_id: string; id: string }>(
    "select i.city_id, i.id from incidents i join cities c on i.city_id = c.id where c.city_code = $1 and i.title_he = 'אירוע ' || $1", [code],
  )).rows[0]!;

  it("scopes the criteria snapshot to the requested incident and rejects browser RPC access", async () => {
    const home = await findIncident("0000000001");
    const other = await findIncident("0000000002");
    const sql = "select get_incident_criteria_snapshot($1, $2, $3) as snapshot";
    const result = (await db.query<{ snapshot: { incident: { id: string }; nodes: { city_id: string }[]; observations: unknown[] } }>(
      sql, [home.city_id, home.id, at],
    )).rows[0]!.snapshot;
    expect(result.incident.id).toBe(home.id);
    expect(result.nodes).toHaveLength(15);
    expect(result.nodes.every((n) => n.city_id === home.city_id)).toBe(true);
    expect(result.observations).toEqual([]);
    expect((await db.query(sql, [home.city_id, other.id, at])).rows).toEqual([{ snapshot: { incident: null, reports: [], nodes: [], catalogueKeys: [], observations: [] } }]);
    await expect(as(BS_USER, `select get_incident_criteria_snapshot('${home.city_id}', '${home.id}', '${at}')`)).rejects.toThrow(/permission denied/);
  });

  it("records only authorised and incident-specific observations and honours the evaluation cutoff", async () => {
    const home = await findIncident("0000000001");
    const other = await findIncident("0000000002");
    const operator = "44444444-4444-4444-4444-444444444444";
    await db.query("insert into auth.users values ($1, 'operator')", [operator]);
    await db.query("insert into profiles (user_id, full_name, role, city_id) values ($1, 'operator', 'city_operator', $2)", [operator, home.city_id]);
    const sql = "select record_verified_service_observation($1, $2, 'power_grid', 'DOWN', $3, $4) as observation";
    await expect(as(BS_USER, `select record_verified_service_observation('${home.city_id}', '${home.id}', 'power_grid', 'DOWN', '${BS_USER}', '${at}')`)).rejects.toThrow(/permission denied/);
    await expect(db.query(sql, [home.city_id, home.id, operator, at])).rejects.toThrow(/command authority/);
    await expect(db.query(sql, [home.city_id, home.id, ASH_USER, at])).rejects.toThrow(/command authority/);
    expect((await db.query(sql, [home.city_id, other.id, BS_USER, at])).rows).toEqual([{ observation: null }]);
    expect((await db.query(sql, [home.city_id, home.id, BS_USER, at])).rows[0]).toMatchObject({ observation: { city_id: home.city_id, key: "power_grid", status: "DOWN" } });

    const snapshot = async (time: string) => (await db.query<{ result: { observations: unknown[] } }>(
      "select get_incident_criteria_snapshot($1, $2, $3) as result", [home.city_id, home.id, time],
    )).rows[0]!.result;
    expect((await snapshot("2026-08-01T09:59:00Z")).observations).toEqual([]);
    expect((await snapshot(at)).observations).toMatchObject([{ incident_id: home.id, service_key: "power_grid", observed_service_status: "DOWN" }]);
    expect(await as(ASH_USER, "select * from timeline where observed_by is not null")).toEqual([]);
  });
});

describe("city risk snapshot on PostgreSQL", () => {
  it("reads each city in isolation, supports real assessment inputs and keeps the RPC server-only", async () => {
    const cities = (await db.query<{ id: string }>("select id from cities order by city_code")).rows;
    const home = cities[0]!.id;
    const other = cities[1]!.id;
    const asOf = new Date("2026-08-01T11:00:00Z");
    const local = (await db.query<{ id: string }>("insert into incidents (city_id, title_he, domains) values ($1, 'אירוע מדורג', array['INFRASTRUCTURE']) returning id", [home])).rows[0]!.id;
    await db.query(`insert into reports (city_id, incident_id, source_channel, title_he, occurred_at, domain, event_type,
      reported_severity, affected_asset_keys, impact_unit, impact_value, impact_basis, claims)
      values ($1, $2, 'MANUAL', 'דיווח להערכת סיכון', '2026-08-01T10:00:00Z', 'INFRASTRUCTURE', 'POWER', 4,
      array['power_grid'], 'HOUSEHOLDS', 200, 'שכונה א׳', '{"impact.basis_total":800}')`, [home, local]);

    const sql = "select get_city_risk_snapshot($1, $2) as snapshot";
    const read = async (city: string) => (await db.query<{ snapshot: Omit<CityMcdmInput, "cityId" | "asOf"> }>(sql, [city, asOf.toISOString()])).rows[0]!.snapshot;
    const homeSnapshot = await read(home);
    const otherSnapshot = await read(other);
    for (const [city, current] of [[home, homeSnapshot], [other, otherSnapshot]] as const) {
      expect(current.incidents.every((i) => i.city_id === city)).toBe(true);
      expect(current.nodes).toHaveLength(15);
      expect(current.nodes.every((n) => n.city_id === city)).toBe(true);
      expect(current.reports.every((r) => r.city_id === city)).toBe(true);
      expect(current.observations.every((o) => o.city_id === city)).toBe(true);
    }
    expect(otherSnapshot.incidents.some((i) => i.id === local)).toBe(false);
    const assessment = assessCityRisk({ ...homeSnapshot, cityId: home, asOf }).active.find((i) => i.incidentId === local);
    expect(assessment).toMatchObject({ assessment: "complete", coveragePercent: 100, reportedSeverity: 4 });
    expect(assessment?.criteria.find((c) => c.key === "extent")?.value).toBe(25);
    await expect(as(BS_USER, `select get_city_risk_snapshot('${other}', '${asOf.toISOString()}')`)).rejects.toThrow(/permission denied/);
  });
});

describe("atomic resource approval on PostgreSQL", () => {
  const at = "2026-08-01T11:00:00Z";
  const city = async (code = "0000000001") => (await db.query<{ id: string }>("select id from cities where city_code = $1", [code])).rows[0]!.id;
  const incident = async (cityId: string) => (await db.query<{ id: string }>("insert into incidents (city_id, title_he) values ($1, 'Allocation test') returning id", [cityId])).rows[0]!.id;
  const resource = async (cityId: string, capacity: number | null, availability: boolean | null = true) => (await db.query<{ id: string }>(
    "insert into resources (city_id, name_he, type, available, assignment_capacity) values ($1, 'Test technician', 'TECHNICIAN', $2, $3) returning id",
    [cityId, availability, capacity],
  )).rows[0]!.id;
  const task = async (cityId: string, incidentId: string, types: string[] | null = ["TECHNICIAN"]) => (await db.query<{ id: string }>(
    "insert into tasks (city_id, incident_id, title_he, priority, origin, required_resource_types) values ($1, $2, 'Task', 'HIGH', 'MANUAL', $3) returning id",
    [cityId, incidentId, types],
  )).rows[0]!.id;
  const approve = (cityId: string, taskId: string, resourceId: string | null, actor = BS_USER, reason: string | null = "התאמה לבדיקה") => db.query<{ approved: Task }>(
    "select confirm_task_resource($1, $2, $3, $4, $5, $6) as approved", [cityId, taskId, resourceId, actor, at, reason],
  );

  it("lets only one competing approval take the last slot and persists exactly one explanation", async () => {
    const home = await city();
    const event = await incident(home);
    const technician = await resource(home, 1);
    const a = await task(home, event);
    const b = await task(home, event);
    const outcomes = await Promise.allSettled([approve(home, a, technician), approve(home, b, technician)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((outcome) => outcome.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ message: "RESOURCE_AT_CAPACITY" }) });
    expect((await db.query("select id from tasks where assigned_resource_id = $1", [technician])).rows).toHaveLength(1);
    const written = (await db.query<{ text_he: string }>("select text_he from timeline where incident_id = $1 and kind = 'TASK'", [event])).rows;
    expect(written).toHaveLength(1);
    expect(written[0]?.text_he).toContain("נימוק ההצעה בעת החישוב: התאמה לבדיקה");
  });

  it("rechecks changed or unknown availability and capacity without writing assignments or notes", async () => {
    const home = await city();
    const event = await incident(home);
    const technician = await resource(home, 2);
    const pending = await task(home, event);
    await db.query("update resources set available = false where id = $1", [technician]);
    await expect(approve(home, pending, technician)).rejects.toThrow("RESOURCE_UNAVAILABLE");
    await db.query("update resources set available = null where id = $1", [technician]);
    await expect(approve(home, pending, technician)).rejects.toThrow("RESOURCE_AVAILABILITY_UNKNOWN");
    await db.query("update resources set available = true, assignment_capacity = null where id = $1", [technician]);
    await expect(approve(home, pending, technician)).rejects.toThrow("RESOURCE_CAPACITY_UNKNOWN");
    await db.query("update resources set assignment_capacity = 0 where id = $1", [technician]);
    await expect(approve(home, pending, technician)).rejects.toThrow("RESOURCE_AT_CAPACITY");
    expect((await db.query("select assigned_resource_id from tasks where id = $1", [pending])).rows).toEqual([{ assigned_resource_id: null }]);
    expect((await db.query("select * from timeline where ref_id = $1", [pending])).rows).toEqual([]);
  });

  it("guards manual and preassigned writes, reopening, closures and cross-city isolation", async () => {
    const home = await city();
    const other = await city("0000000002");
    const event = await incident(home);
    const technician = await resource(home, 1);
    const foreign = await resource(other, 1);
    const a = await task(home, event);
    const b = await task(home, event);
    const unknown = await task(home, event, null);
    const wrong = await task(home, event, ["GENERATOR"]);
    await expect(approve(home, unknown, technician)).rejects.toThrow("RESOURCE_REQUIREMENT_UNKNOWN");
    await expect(approve(home, wrong, technician)).rejects.toThrow("RESOURCE_NOT_COMPATIBLE");
    await expect(approve(home, a, foreign)).rejects.toThrow("RESOURCE_NOT_FOUND");
    await expect(approve(home, a, technician, ASH_USER)).rejects.toThrow("TASK_ASSIGNMENT_NOT_AUTHORISED");
    await expect(as(BS_USER, `select confirm_task_resource('${home}', '${a}', '${technician}', '${BS_USER}', '${at}', null)`)).rejects.toThrow(/permission denied/);
    await approve(home, a, technician);
    await expect(approve(home, b, technician, BS_USER, null)).rejects.toThrow("RESOURCE_AT_CAPACITY");
    await expect(db.query(`insert into tasks (city_id, incident_id, title_he, priority, origin, assigned_resource_id, required_resource_types)
      values ($1, $2, 'Preassigned', 'HIGH', 'MANUAL', $3, array['TECHNICIAN'])`, [home, event, technician])).rejects.toThrow("RESOURCE_AT_CAPACITY");
    await db.query("update tasks set status = 'DONE' where id = $1", [a]);
    await approve(home, b, technician);
    await expect(db.query("update tasks set status = 'OPEN' where id = $1", [a])).rejects.toThrow("RESOURCE_AT_CAPACITY");
    await db.query("update incidents set status = 'RESOLVED' where id = $1", [event]);
    await approve(home, b, null, BS_USER, null);
    await expect(approve(home, b, technician)).rejects.toThrow("INCIDENT_CLOSED");
    const back = (await db.query<{ result: { tasks: Task[]; resources: Resource[] } }>("select get_city_allocation_snapshot($1, $2) as result", [home, at])).rows[0]!.result;
    expect(back.tasks.every((row) => row.city_id === home && row.status !== "DONE")).toBe(true);
    expect(back.resources.every((row) => row.city_id === home)).toBe(true);
    expect(back.resources.some((row) => row.id === foreign)).toBe(false);
  });

  it("keeps city-operator approval and prevents a stale proposal from replacing an existing assignment", async () => {
    const home = await city();
    const event = await incident(home);
    const first = await resource(home, 1);
    const alternative = await resource(home, 1);
    const pending = await task(home, event);
    const operator = "55555555-5555-4555-8555-555555555555";
    await db.query("insert into auth.users values ($1, 'allocation operator')", [operator]);
    await db.query("insert into profiles (user_id, full_name, role, city_id) values ($1, 'allocation operator', 'city_operator', $2)", [operator, home]);
    await approve(home, pending, first, operator, null);
    await expect(approve(home, pending, alternative, operator)).rejects.toThrow("PROPOSAL_STALE");
    await approve(home, pending, first, operator, null);
    expect((await db.query("select assigned_resource_id from tasks where id = $1", [pending])).rows).toEqual([{ assigned_resource_id: first }]);
    expect((await db.query("select id from timeline where ref_id = $1 and kind = 'TASK'", [pending])).rows).toHaveLength(1);
  });
});

describe("regular incident AI queue", () => {
  it("includes existing and new incidents, builds the six-engine context and manages a single reviewable result", async () => {
    const cities = (await db.query<{ id: string }>("select id from cities order by city_code")).rows;
    const city = cities[0]!.id;
    const otherCity = cities[1]!.id;
    const legacy = (await db.query<{ id: string }>(
      "select id from incidents where city_id = $1 order by created_at limit 1", [city])).rows[0]!;
    const priorIncident = (await db.query<{ id: string }>(
      "insert into incidents(city_id,title_he,reported_ai_demo) values ($1,'Prior AI incident',true) returning id", [city])).rows[0]!.id;
    const priorBriefing = (await db.query<{ id: string }>(`insert into briefings(city_id,payload,generated_by)
      values ($1,$2,'AI') returning id`, [city, JSON.stringify({
      exerciseAi: { version: 1, scenarioId: "SYN-REPORTED-DEMO-V1", eventId: priorIncident },
    })])).rows[0]!.id;
    await db.query("insert into decisions(city_id,briefing_id,option_id,decided_by) values ($1,$2,'prior',$3)", [city, priorBriefing, BS_USER]);
    await db.query(`insert into reported_demo_ai_jobs(city_id,incident_id,source_as_of,source_token,desired_fingerprint,
        latest_briefing_id,last_attempt_at,lease_token,lease_until,dispatched)
      values ($1,$2,now(),'prior-source','prior-event',$3,now(),gen_random_uuid(),now()+interval '1 minute',true)`,
    [city, priorIncident, priorBriefing]);
    await expect(db.exec(migration("015_incident_ai.sql"))).rejects.toThrow(/previous AI jobs to finish/);
    await db.exec("rollback");
    expect((await db.query("select to_regclass('public.incident_ai_jobs') as queue")).rows[0]).toEqual({ queue: null });
    await db.query("update reported_demo_ai_jobs set lease_until = now() - interval '1 second' where incident_id = $1", [priorIncident]);
    await db.exec(migration("015_incident_ai.sql"));
    expect((await db.query("select id from briefings where id = $1", [priorBriefing])).rows).toHaveLength(1);
    expect((await db.query("select id from decisions where briefing_id = $1", [priorBriefing])).rows).toHaveLength(1);
    const at = new Date();
    const reportedAt = new Date(at.getTime() - 2 * 86_400_000).toISOString();
    const add = async (status: string, related: string | null = null) =>
      (await db.query<{ id: string }>(`insert into reports(city_id, source_channel, submitted_by, title_he, description_he,
        domain, event_type, occurred_at, observed_at, reported_severity, reported_status, affected_asset_keys, related_incident_id)
        values ($1,'MANUAL',$2,'PRIVATE_TITLE','PRIVATE_BODY','INFRASTRUCTURE','POWER',$3,$3,4,$4,array['power_grid'],$5) returning id`,
      [city, BS_USER, reportedAt, status, related])).rows[0]!.id;
    const store: FusionStore = {
      snapshot: async (cityId, report, policy) => (await db.query<{ value: FusionSnapshot }>(
        "select get_report_fusion_snapshot($1,$2,$3,$4) as value", [cityId, report, policy.maxStartMinutes, policy.receiptWindowMinutes])).rows[0]!.value,
      commit: async ({ cityId, reportId, revision, decision, conflicts, at: ts }: FusionWrite) => (await db.query<{ value: FusionCommit }>(
        "select commit_report_fusion($1,$2,$3,$4,$5,$6,null,$7) as value", [cityId, reportId, revision, decision.incidentId, decision.reasons,
          JSON.stringify(conflicts.map((c) => ({ peer_id: c.peerId, claim_key: c.claimKey, description_he: c.descriptionHe }))), ts.toISOString()])).rows[0]!.value,
    };
    const raw = () => db.query<{ value: IncidentWorkflowSnapshot }>("select get_incident_ai_snapshot($1) as value", [city]);
    const claim = async () => (await db.query<{ value: { lease_token: string; incident_id: string } | null }>(
      "select claim_incident_ai_job() as value")).rows[0]!.value;
    const regular = await runReportFusion(store, city, await add("ACTIVE"));
    const id = regular!.incident.id;
    expect(id).not.toBe(legacy.id);
    await runReportFusion(store, city, await add("OPERATIONAL", id));
    expect((await runReportFusion(store, city, await add("ACTIVE", priorIncident)))?.incident.id).toBe(priorIncident);
    await db.query(`insert into tasks(city_id,incident_id,title_he,priority,origin,required_resource_types)
      values ($1,$2,'PRIVATE_TASK','HIGH','MANUAL',array['POLICE_UNIT'])`, [city, id]);
    await db.query(`insert into resources(city_id,name_he,type,available,assignment_capacity)
      values ($1,'PRIVATE_RESOURCE','POLICE_UNIT',true,1)`, [city]);
    const snapshot = (await raw()).rows[0]!.value;
    const events = buildIncidentWorkflowAdvice(snapshot, city, new Date(at.getTime() + 1000));
    expect(events.has(legacy.id)).toBe(true);
    expect(snapshot.incidents.every((item) => item.city_id === city)).toBe(true);
    const event = events.get(id)!;
    expect(snapshot.reports.filter((item) => item.incident_id === id)).toHaveLength(2);
    expect(event.context.openConflicts).toBe(1);
    expect(event.criteria.temporal.score).not.toBeNull();
    expect(event.criteria.cascade.reported.length).toBeGreaterThan(0);
    expect(event.criteria.cascade.possible.length).toBeGreaterThan(0);
    expect(event.risk.criteria).toHaveLength(5);
    const input = event.decision();
    expect(input.request.decision.synthetic).toBe(true);
    expect(input.request.decision.candidates).not.toHaveLength(0);
    expect(input.engine.allocation.ranked.find((item) => item.incidentId === event.id)?.proposals).toHaveLength(1);
    const outbound = JSON.stringify(input.request);
    for (const secret of [city, id, BS_USER, "PRIVATE_TITLE", "PRIVATE_BODY", "power_grid", "PRIVATE_TASK", "PRIVATE_RESOURCE"]) {
      expect(outbound).not.toContain(secret);
    }
    if (process.env.CRISISMIND_TEST_PYTHON) {
      const python = spawnSync(process.env.CRISISMIND_TEST_PYTHON,
        ["-B", "-m", "ai_service.tests.test_service", "--contract-probe", "valid"],
        { cwd: fileURLToPath(new URL("../../", import.meta.url)), input: outbound, encoding: "utf8",
          env: { ...process.env, PYTHONUTF8: "1" }, timeout: 15_000 });
      expect(python.status, python.stderr).toBe(0);
      const decoded = JSON.parse(python.stdout);
      expect(decoded.status).toBe(200);
      expect(validateDecisionResponse(decoded.body, input).recommendations.length).toBeGreaterThan(0);
    }

    await db.exec("set role service_role");
    try {
      const sync = (targetCity: string, targetId: string) => db.query("select sync_incident_ai_job($1,$2,now(),$3,$4)",
        [targetCity, targetId, snapshot.token, event.fingerprint]);
      await expect(db.query("select claim_reported_demo_ai_job($1::uuid[])", [[city]])).rejects.toThrow(/permission denied/);
      await expect(db.query("select claim_synthetic_incident_ai_job()")).rejects.toThrow(/permission denied/);
      await sync(city, priorIncident);
      expect((await db.query(`select latest_briefing_id, completed_fingerprint, run_after > now() as cooling_down
        from incident_ai_jobs where incident_id = $1`, [priorIncident])).rows[0]).toEqual({
        latest_briefing_id: priorBriefing, completed_fingerprint: null, cooling_down: true,
      });
      await sync(otherCity, id);
      expect(await claim()).toBeNull();
      await sync(city, id);
      const job = (await claim())!;
      expect(job.incident_id).toBe(id);
      await db.query("update incident_ai_jobs set last_attempt_at = null, run_after = now() where incident_id = $1", [priorIncident]);
      expect(await claim()).toBeNull();
      await db.query("update incident_ai_jobs set run_after = now()+interval '2 minutes' where incident_id = $1", [priorIncident]);
      const lease = [city, id, job.lease_token, snapshot.token, event.fingerprint];
      expect((await db.query("select begin_incident_ai_dispatch($1,$2,$3,$4,$5) as ok", lease)).rows[0]).toEqual({ ok: true });
      expect((await db.query("select begin_incident_ai_dispatch($1,$2,$3,$4,$5) as ok", lease)).rows[0]).toEqual({ ok: false });
      const candidateId = input.request.decision.candidates[0]!.candidate_id;
      const payload = { exerciseAi: { version: 1, scenarioId: input.request.decision.scenario_id, modelEventId: event.id,
        eventId: id, eventFingerprint: event.fingerprint, inputFingerprint: input.inputFingerprint,
        executionAllowed: false, humanReviewRequired: true, status: "partial", recommendations: [{ candidateId }],
        generatedAt: at.toISOString(), expiresAt: new Date(at.getTime() + 60_000).toISOString() } };
      expect((await db.query("select finish_incident_ai_job($1,$2,$3,$4,$5,$6,'AI',$7,false) as ok",
        [...lease, JSON.stringify(payload), JSON.stringify(event.signal)])).rows[0]).toEqual({ ok: true });
      const briefingId = (await db.query<{ latest_briefing_id: string }>("select latest_briefing_id from incident_ai_jobs where incident_id=$1", [id]))
        .rows[0]!.latest_briefing_id;
      const approve = () => db.query("select confirm_incident_ai_recommendation($1,$2,$3,$4,$5,$6,$7)",
        [city, BS_USER, id, briefingId, candidateId, snapshot.token, event.fingerprint]);
      await expect(db.query("select confirm_incident_ai_recommendation($1,$2,$3,$4,$5,$6,$7)",
        [city, ASH_USER, id, briefingId, candidateId, snapshot.token, event.fingerprint])).rejects.toThrow(/EXERCISE_REVIEW_FORBIDDEN/);
      await expect(approve()).resolves.toBeDefined();
      await db.query("update reports set reported_severity = 5 where incident_id = $1", [id]);
      const changed = (await raw()).rows[0]!.value;
      const updated = buildIncidentWorkflowAdvice(changed, city, new Date(at.getTime() + 1000)).get(id)!;
      expect(updated.fingerprint).not.toBe(event.fingerprint);
      await expect(approve()).rejects.toThrow(/EXERCISE_REVIEW_STALE/);
      await db.query("select sync_incident_ai_job($1,$2,now(),$3,$4)", [city, id, changed.token, updated.fingerprint]);
      expect(await claim()).toBeNull();
      await db.query("update incident_ai_jobs set last_attempt_at = now() - interval '61 seconds' where incident_id = $1", [id]);
      expect((await claim())?.incident_id).toBe(id);
      await db.query("update incidents set status = 'RESOLVED' where id = $1", [id]);
      await expect(approve()).rejects.toThrow(/EXERCISE_REVIEW_STALE/);
      expect(await claim()).toBeNull();
    } finally {
      await db.exec("reset role");
    }
    await expect(as(BS_USER, "select * from public.incident_ai_jobs")).rejects.toThrow(/permission denied/);
    await expect(as(ASH_USER, `select id from public.incidents where id = '${id}'`)).resolves.toEqual([]);
    await expect(as(ASH_USER, `select get_incident_ai_snapshot('${city}')`)).rejects.toThrow(/permission denied/);
  });
});
