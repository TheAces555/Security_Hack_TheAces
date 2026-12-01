# 01 – Shared foundation (build FIRST, by one person, before the teams split; target: ~2–3 hours)
Read CLAUDE.md first. Build only this part. Its goal is to unblock all three teams: after this part, each team can work on its own screen with real auth, real tables, demo data and agreed contracts.

## 1. Scaffold
- Monorepo: `shared/` (TS package imported by server and client), `server/`, `client/`, `supabase/`. Root `package.json` with `npm run dev` (server + client via `concurrently`), `.env.example`, `.gitignore`.
- Server: Express app in `server/src/index.ts` that mounts routers from `ingestion/`, `handling/`, `analysis/`, `ai/` (create empty routers in each folder so teams only fill them in).
- Client: React + Vite + Tailwind + react-router + Zustand + `@supabase/supabase-js`, RTL Hebrew, Heebo font, dark command-center theme tokens in one Tailwind config.

## 2. Database (`supabase/migrations/001_init.sql`, `002_rls.sql`)
Tables (uuid PKs, `created_at timestamptz default now()`, index on `city_id` for every city-scoped table):
- `cities` – `city_code int unique` (CBS code: Be'er Sheva 9000, Ashdod 70), `name_he`, `center_lat`, `center_lng`, `default_zoom`.
- `profiles` – `user_id` → auth.users, `full_name`, `role` (`city_commander` | `city_operator` | `agency_user` | `admin`), `city_id` (city roles), `agency_id` (agency users).
- `agencies` – `name_he`, `type` (`POLICE` | `MDA` | `FIRE` | `SOC` | `INFRA` | `CALL_CENTER_106` | `TELECOM` | `FIELD`), `default_confidence` 0–1.
- `agency_api_keys` – `agency_id`, `key_hash`, `label`, `revoked`, `last_used_at`.
- `agency_city_access` – `agency_id`, `city_id`, unique pair.
- `service_nodes` – `city_id`, `key`, `name_he`, `type` (`CRITICAL_SERVICE` | `INFRASTRUCTURE` | `IT_SYSTEM` | `COMMS`), `criticality` 1–5, `population_served`, `depends_on text[]`, `backup_type`, `backup_minutes_remaining`, `status` (`OK` | `DEGRADED` | `DOWN` | `AT_RISK` | `RECOVERING`), `lat`, `lng`.
- `reports` – `city_id`, `agency_id` (nullable), `submitted_by`, `source_channel` (`PORTAL` | `API` | `SIMULATOR` | `MANUAL`), `occurred_at`, `domain` (`CYBER` | `INFRASTRUCTURE` | `SECURITY` | `EMERGENCY` | `COMMUNICATIONS`), `title_he`, `description_he`, `lat`, `lng`, `area_name`, `affected_asset_keys text[]`, `reported_severity` 1–5, `claims jsonb`, `confidence`, `incident_id`, `is_duplicate`, `seen_by_city bool default false`.
- `incidents` – `city_id`, `title_he`, `domains text[]`, `correlation_reasons text[]`, `affected_service_keys text[]`, `risk_score` 0–100, `risk_breakdown jsonb`, `trend` (`ESCALATING` | `STABLE` | `IMPROVING`), `predicted_impacts jsonb`, `status` (`OPEN` | `IN_TREATMENT` | `CONTAINED` | `RESOLVED`), `owner_user_id`.
- `contradictions` – `city_id`, `incident_id`, `report_a`, `report_b`, `claim_key`, `description_he`, `verification_task_id`, `resolved`, `resolution_note`.
- `resources` – `city_id`, `name_he`, `type` (`FIELD_TEAM` | `CYBER_TEAM` | `GENERATOR` | `POLICE_UNIT` | `TECHNICIAN` | `AMBULANCE`), `available`, `lat`, `lng`.
- `tasks` – `city_id`, `incident_id`, `title_he`, `priority` (`CRITICAL` | `HIGH` | `MEDIUM` | `LOW`), `assigned_resource_id`, `status` (`OPEN` | `IN_PROGRESS` | `DONE`), `origin` (`PLAYBOOK` | `DECISION` | `VERIFICATION` | `MANUAL`), `due_at`.
- `timeline` – `city_id`, `incident_id` (nullable), `ts`, `kind` (`REPORT` | `INCIDENT` | `ALERT` | `DECISION` | `TASK` | `RECOVERY` | `NOTE`), `text_he`, `ref_id`.
- `briefings` – `city_id`, `payload jsonb`, `generated_by` (`AI` | `FALLBACK`).
- `decisions` – `city_id`, `briefing_id`, `option_id`, `decided_by`, `note`.
- `audit_log` – `actor_type`, `actor_id`, `action`, `city_code`, `city_id`, `ip`, `success`, `details jsonb`.

RLS: enable on all tables; SQL helper `current_city_id()`; city users SELECT only their city's rows; agency users SELECT only their own reports; no client writes anywhere (all writes go through the server with the service role); no client access to `audit_log` and `agency_api_keys`. Add the operational tables to the `supabase_realtime` publication.

## 3. Shared code
- `shared/types.ts` – TS types mirroring every table, plus the enums above.
- `shared/contracts.md` – copy section 5 below into it. This is the agreement between the teams.
- `server/src/core/db.ts` – service-role Supabase client. `server/src/core/auth.ts` – `requireCityUser` (verify JWT → `{userId, role, cityId, cityCode}`), `requireRole(...roles)`, `requireAgency` (agency user JWT or `X-Agency-Key` hash). `server/src/core/audit.ts` – `audit(...)`. `server/src/core/timeline.ts` – `addTimeline(cityId, entry)`. `server/src/core/clock.ts` – per-city simulated clock (`now(cityId)`), real time by default.

## 4. Seed (`server/scripts/seed.ts`, `npm run seed`)
- Cities Be'er Sheva (9000) and Ashdod (70); agencies (police south, MDA, fire, municipal SOC, electric company, water corporation, call center 106) with access to Be'er Sheva, only some to Ashdod.
- Users: `commander.bs@demo.local`, `operator.bs@demo.local`, `commander.ashdod@demo.local`, `police.south@demo.local`, `mda.south@demo.local`, `admin@demo.local` (print passwords in the README). One API key per agency (print plaintext once).
- Be'er Sheva graph: 12–15 service nodes with real-looking coordinates (Soroka hospital with a 120-minute generator, water pumping station, power substation, north/south communications hubs, traffic control center, CCTV network, municipal IT servers, payments portal, call center 106, school complex, public shelters) and realistic `depends_on`. About 10 resources. Ashdod: 5–6 nodes and a few resources.
- `npm run seed:demo` – inserts a frozen demo state for Be'er Sheva (3 incidents with reports, risk scores, predicted impacts, some tasks, one contradiction, timeline entries, one briefing) so every team can build UI before the engines exist.

## 5. Contracts between teams (write into `shared/contracts.md`)
**Server functions**
- `processReport(cityId, reportId): Promise<void>` – `server/src/analysis/pipeline.ts`, owned by Team C. Foundation ships a stub: attach the report to a new incident with `risk_score = reported_severity*20`.
- `createTask(cityId, input: {incidentId, titleHe, priority, origin, assignedResourceId?}): Promise<Task>` – `server/src/handling/tasks.ts`, owned by Team B. Foundation ships a basic insert + timeline entry.
- `onIncidentCreated(cityId, incident)` and `onIncidentDomainsChanged(cityId, incident, newDomains)` – `server/src/handling/hooks.ts`, owned by Team B (playbooks). Called by Team C's pipeline. Foundation ships no-ops.
- `ingestReport(identity, cityCode, payload): Promise<{reportId}>` – `server/src/ingestion/ingest.ts`, owned by Team A. Used by the API, portal, manual form and simulator. Calls `processReport`.

**REST routes (prefix `/api`)**
- Team A: `POST /v1/reports` (agency), `GET /v1/cities/:cityCode/verify` (agency), `POST /reports/manual` (city user), `POST /reports/:id/seen`, `GET /services/options` (service nodes for dropdowns), `/sim/*`.
- Team B: `GET /incidents/:id/details`, `POST /incidents/:id/status`, `POST /incidents/:id/owner`, `POST /incidents/:id/note`, `POST /tasks`, `POST /tasks/:id/assign`, `POST /tasks/:id/status`, `POST /contradictions/:id/resolve`, `POST /services/:key/status`, `GET /resources/suggest?taskId=`.
- Team C: `GET /assessment/summary`, `GET /assessment/analytics`, `POST /briefing`, `POST /decision` (commander only; creates tasks via `createTask`).
- Every route derives `city_id` from the authenticated identity – never from the body (the only exception is `cityCode` in agency ingestion, which is then checked against `agency_city_access`).

**Client**
- Routes: `/login`, `/status` (Team A, default after login), `/incident/:id` (Team B), `/assessment` (Team C), `/agency` (Team A, agency users only).
- `useCityStore` (Zustand) in `client/src/app/store.ts`, filled by `useCityRealtime()` with Realtime subscriptions on `reports`, `incidents`, `tasks`, `timeline`, `service_nodes`, `contradictions`, `resources`, `briefings` filtered by `city_id`. All teams read from this store.
- `api.ts` helper that attaches the Supabase JWT to server calls.
- Navigation helpers: `openIncident(id)` → `/incident/:id`; any screen can link to an incident.
- App shell: top bar with city name and code ("עיריית באר שבע · 9000"), simulated clock, global status pill, and a nav with the three screens: "סטטוס אירועים", "טיפול באירוע", "הערכת מצב". A global toast container any team can use (`toast(...)`).

## Acceptance criteria
- `npm run seed && npm run seed:demo && npm run dev` works on a fresh Supabase project (steps in the README).
- Logging in as each demo user lands on the right screen; all three screens show placeholder content fed by the demo data through the store.
- Be'er Sheva users never see Ashdod rows, even with direct Supabase queries from the browser console.
- `shared/contracts.md` is committed and merged to `main` before the teams branch off.
