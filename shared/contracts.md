# Contracts between teams

This file is the agreement between the foundation and teams A, B and C.
If a contract must change, update this file **in the same commit** and tell all teams.

## 1. Agreed contracts (from prompts/01_FOUNDATION_SHARED.md §5)

**Server functions**
- `processReport(cityId, reportId): Promise<void>` – `server/src/analysis/pipeline.ts`, owned by Team C. Foundation ships a stub: attach the report to a new incident with `risk_score = reported_severity*20`.
- `createTask(cityId, input: {incidentId, titleHe, priority, origin, assignedResourceId?}): Promise<Task>` – `server/src/handling/tasks.ts`, owned by Team B. Foundation ships a basic insert + timeline entry.
- `onIncidentCreated(cityId, incident)` and `onIncidentDomainsChanged(cityId, incident, newDomains)` – `server/src/handling/hooks.ts`, owned by Team B (playbooks). Called by Team C's pipeline. Foundation ships no-ops.
- `ingestReport(identity, cityCode, payload): Promise<{reportId}>` – `server/src/ingestion/ingest.ts`, owned by Team A. Used by the API, portal, manual form and simulator. Calls `processReport`.

**REST routes (prefix `/api`)**
- Team A: `POST /v1/reports` (agency; body `{ cityCode, report }`, channel PORTAL for agency users, API for keys), `GET /v1/cities` (agency: authorised cities with map centre and services), `GET /v1/cities/:cityCode/verify` (agency), `GET /v1/agency/board` → `AgencyBoard` (agency: its own reports from the last `AGENCY_BOARD_HOURS`, plus older ones still open, with each incident's handling state and whether the city saw the report; nothing else about the incident), `POST /reports/manual` (city user), `POST /reports/:id/seen`, `GET /services/options` (service nodes for dropdowns), `/sim/*`.
- Team B: `GET /incidents/:id/details`, `POST /incidents/:id/status`, `POST /incidents/:id/owner`, `POST /incidents/:id/note`, `POST /tasks`, `POST /tasks/:id/assign`, `POST /tasks/:id/status`, `POST /contradictions/:id/resolve`, `POST /services/:key/status`, `GET /resources/suggest?taskId=`.
  - Team B permissions: `POST /incidents/:id/status` and `/owner` are commander-only (`city_commander` or `admin`, denials audited); `RESOLVED` requires a `note`. Notes, tasks, service status and contradictions: any city user. `GET /incidents/:id/details` → `IncidentDetailsResponse` (owner name + assignable city users, which RLS hides from the browser); `GET /resources/suggest` → `ResourceSuggestion[]` (both in `shared/src/api.ts`). `POST /services/:key/status` takes `{ status, incidentId? }`.
- Team C: `GET /assessment/summary`, `GET /assessment/analytics`, `POST /briefing`, `POST /decision` (commander only; creates tasks via `createTask`).
- Every route derives `city_id` from the authenticated identity – never from the body (the only exception is `cityCode` in agency ingestion, which is then checked against `agency_city_access`).

**Client**
- Routes: `/login`, `/status` (Team A, default after login), `/incident/:id` (Team B), `/assessment` (Team C), `/agency` (Team A, agency users only).
- `useCityStore` (Zustand) in `client/src/app/store.ts`, filled by `useCityRealtime()` with Realtime subscriptions on `reports`, `incidents`, `tasks`, `timeline`, `service_nodes`, `contradictions`, `resources`, `briefings` filtered by `city_id`. All teams read from this store.
- `api.ts` helper that attaches the Supabase JWT to server calls.
- Navigation helpers: `openIncident(id)` → `/incident/:id`; any screen can link to an incident.
- App shell: top bar with city name and code ("עיריית באר שבע · 9000"), simulated clock, global status pill, and a nav with the three screens: "סטטוס אירועים", "טיפול באירוע", "הערכת מצב". A global toast container any team can use (`toast(...)`).

## 2. Foundation building blocks (available to every team)

**Shared package** `@ccc/shared` (`shared/src/`)
- `types.ts`: row types for every table, enum arrays (`DOMAINS`, `PRIORITIES`, ...), `REALTIME_TABLES`.
- `labels.ts`: Hebrew labels for every enum (`DOMAIN_HE`, `PRIORITY_HE`, ...), `riskLevel(score)`.
- `api.ts`: `MeResponse`, `ClockState`, `ApiErrorBody`, `HOME_ROUTE`.
- `severityKeywords.ts` (added by Team A, weights tuned by Team C): `SEVERITY_KEYWORDS` (Hebrew terms + aliases, weight, group: attack / service / scale / state; negative weights lower the score), `scoreText(text) → { score 0–100, level, hits[] }`. Pure and deterministic; each keyword counts once and every group is capped (`GROUP_LIMITS`), so repeated words cannot inflate a report. Used by the add-event form as an advisory suggestion. Intended use in `processReport`: one `RiskFactor` (`key: "keywords"`, `value: score`, `explanation_he` listing `hits`) and the fallback when the AI is unavailable. Pass `hits` to the LLM as data, never the raw text as instructions. Tests: `server/test/severityKeywords.test.ts`.

**Server core** (`server/src/core/`)
- `db.ts`: `db`, the service-role Supabase client. Server only.
- `auth.ts`:
  - `requireCityUser` → `req.city = { userId, role, cityId, cityCode }` (`cityCode` is the 10-digit string).
  - `requireRole(...roles)`.
  - `requireAgency` → `req.agency = { agencyId, via: "user" | "key", userId?, keyId? }`, from an agency-user JWT or the `X-Agency-Key` header.
  - `requireAdmin` → `req.admin = { userId }`.
  - `agencyMayAccessCity(agencyId, cityCode: string)` → `{ cityId } | null`. Rejects malformed codes, unknown cities and inactive access the same way.
  - Inactive agencies (`agencies.active = false`) cannot authenticate.
- `audit.ts`: `audit({ actorType, actorId, action, cityCode?, cityId?, ip?, success, details? })`. Never throws.
- `timeline.ts`: `addTimeline(cityId, { kind, textHe, incidentId?, refId?, ts? })`.
- `clock.ts`: `now(cityId)`, `getClock(cityId)`, `setClock(cityId, { now?, speed? })`, `resetClock(cityId)`.
- `rateLimit.ts`: `agencyRateLimit`, `cityRateLimit` (express-rate-limit).
- `errors.ts`: `HttpError`, `validate(schema, value)` (zod → 400), `asyncRoute`.

**Client** (`client/src/app/`, `client/src/lib/`)
- `useCityStore` (`app/store.ts`): `city`, `profile`, `reports`, `incidents`, `tasks`, `timeline`, `serviceNodes`, `contradictions`, `resources`, `briefings`, `status` (`idle | loading | live | error`).
- `useCityRealtime()` is mounted once by the app shell. Teams only read the store.
- `api.get/post` (`lib/api.ts`): adds the JWT and throws `ApiError` with the server's message.
- `openIncident(id)` / `useOpenIncident()` (`app/nav.ts`).
- `toast(message, { tone })` (`app/toast.tsx`).
- `<Num>` / `formatTime` / `formatRelative` (`lib/format.tsx`): numbers and times inside Hebrew text, wrapped in `<bdi>`.
- Design tokens in `client/src/app/theme.css`. Use them; do not add new colours.

## 3. Database rules

- Every new table that holds city data gets `city_id uuid not null`, an index on it, RLS enabled, and a `select ... using (city_id = (select public.current_city_id()))` policy.
- New tables get no privileges by default in this Supabase project. Every new migration must add `grant select, insert, update, delete on <table> to service_role;` and, if browsers should read it, `grant select on <table> to authenticated;`. Never grant writes to `anon` or `authenticated`. See `003_grants.sql`.
- Child rows reference parents with composite `(city_id, id)` foreign keys, as in `001_init.sql`.
- Migrations are numbered (`003_...sql`) and never edited once applied.

## 4. Identifiers and administration (foundation)

- City code: 10 digits as text (`"0000000001"`), validated with `CITY_CODE_PATTERN`. Never parse it as a number.
- Agency code: `AGENCY_CODE_PATTERN` (`SECUR00000`). Category = first 5 letters (`AGENCY_CATEGORIES`, Hebrew in `AGENCY_CATEGORY_HE`).
- Codes are allocated by the database functions `create_city` and `create_agency` (004_identifiers.sql), called only by `/api/admin/*`.
- Admin routes (role `admin` only): `GET /admin/overview`, `POST /admin/cities`, `POST /admin/cities/:id`, `POST /admin/agencies`, `POST /admin/agencies/:id`, `POST /admin/agencies/:id/access`, `POST /admin/agencies/:id/keys`, `POST /admin/keys/:id/revoke`, `POST /admin/users`, `POST /admin/users/:id/disable`, `POST /admin/users/:id/reset-password`.
- Edit / delete (admin only): `POST /admin/users/:id` (full user fields; cannot change own role), `POST /admin/users/:id/delete` (not yourself, not the last admin), `POST /admin/agencies/:id/delete` (only with no reports and no users), `POST /admin/cities/:id/delete` (only with no users, reports or incidents). Renames use the existing `POST /admin/cities/:id` and `POST /admin/agencies/:id`.
- Full city deletion (admin only, irreversible): `GET /admin/cities/:id/contents` → `AdminCityContents`; `POST /admin/cities/:id/purge` with `{ confirm_code: <city_code> }` deletes the city, its city users and all its data. Admin accounts are never deleted. The UI uses this for every city deletion.
- Service catalogue (admin only): `GET /admin/services` → `AdminServices`; `POST /admin/services`, `POST /admin/services/:id`, `POST /admin/services/:id/delete` (blocked while an open incident affects the service). Migration 005: `service_catalog` is the single list for all cities; triggers copy it into every city's `service_nodes` (a new city gets all of it) and never overwrite a city's `status`. Do not insert into `service_nodes` directly; `seedCity.ts` now seeds resources only.
- `incidents.resolved_at` is maintained by the database (005). Never write it from code.
- `processReport` stub scores reported severity 1..5 as 10, 30, 50, 70, 90.
- Situation (admin only, read only): `GET /admin/situation` → `AdminSituation`; `GET /admin/incidents?cityId=|agencyId=` → `AdminIncidentRow[]` (titles, scores, statuses; never report descriptions). City rankings and average handling time cover all incidents; agency figures cover the last `AGENCY_WINDOW_MINUTES`.
- Client routes `/admin/situation` (admin home) and `/admin`.
