# Contracts between teams

This file is the agreement between the foundation and teams A, B and C.
If a contract must change, update this file **in the same commit** and tell all teams.

## 1. Agreed contracts (from prompts/01_FOUNDATION_SHARED.md §5)

**Server functions**
- `processReport(cityId, reportId): Promise<void>` – `server/src/analysis/pipeline.ts`, owned by Team C. Associates a saved report and records potential contradictions in a single commit. It is safe to retry the same saved report ID.
- `createTask(cityId, input: {incidentId, titleHe, priority, origin, assignedResourceId?}): Promise<Task>` – `server/src/handling/tasks.ts`, owned by Team B. Foundation ships a basic insert + timeline entry.
- `onIncidentCreated(cityId, incident)` and `onIncidentDomainsChanged(cityId, incident, newDomains)` – `server/src/handling/hooks.ts`, owned by Team B (playbooks). Called by Team C's pipeline. Foundation ships no-ops.
- `ingestReport(identity, cityCode, payload): Promise<ReportReceipt>` – `server/src/ingestion/ingest.ts`, owned by Team A. Used by the API, portal, manual form and simulator. Calls `processReport`. Responses add `isDuplicate` alongside the existing `reportId`.

**REST routes (prefix `/api`)**
- Team A: `POST /v1/reports` (agency; body `{ cityCode, report }`, channel PORTAL for agency users, API for keys), `GET /v1/cities` (agency: authorised cities with map centre and services), `GET /v1/cities/:cityCode/verify` (agency), `GET /v1/agency/board` → `AgencyBoard` (agency: its own reports from the last `AGENCY_BOARD_HOURS`, plus older ones still open, with each incident's handling state and whether the city saw the report; nothing else about the incident), `POST /reports/manual` (city user), `POST /reports/:id/seen`, `GET /services/options` (service nodes for dropdowns), `/sim/*`.
- Team B: `GET /incidents/:id/details`, `POST /incidents/:id/status`, `POST /incidents/:id/owner`, `POST /incidents/:id/note`, `POST /tasks`, `POST /tasks/:id/assign`, `POST /tasks/:id/requirements`, `POST /tasks/:id/status`, `POST /contradictions/:id/resolve`, `POST /services/:key/status`, `GET /resources/suggest?taskId=`, `POST /resources/:id/allocation-state`.
  - Team B permissions: `POST /incidents/:id/status` and `/owner` are commander-only (`city_commander` or `admin`, denials audited); `RESOLVED` requires a `note`. Notes, tasks, ordinary service status and contradictions: any city user. `GET /incidents/:id/details` → `IncidentDetailsResponse` (owner name + assignable city users, which RLS hides from the browser); `GET /resources/suggest` → `ResourceSuggestion[]` (both in `shared/src/api.ts`). `POST /services/:key/status` takes `{ status, incidentId?, verifyImpact? }`. Explicit verification requires command authority and an incident ID.
- Team C: `GET /assessment/summary`, `GET /assessment/analytics`, `GET /assessment/incidents/:id/criteria`, `GET /assessment/resource-allocation`, `GET /briefing`, `POST /briefing`, `POST /decision`.
- Every route derives `city_id` from the authenticated identity – never from the body (the only exception is `cityCode` in agency ingestion, which is then checked against `agency_city_access`).

**Report submission** (`ReportSubmission` in `shared/src/api.ts`)

- `POST /reports/manual` takes the report directly. `POST /v1/reports` wraps it in `{ cityCode, report }`. The old contract with `domain`, `titleHe`, `occurredAt` and `reportedSeverity` remains valid. Existing rows retain their original fields and have `event_type = null`. The legacy `claims.attack_type` remains readable for cyber reports.
- A structured submission requires `eventType` and `titleHe`. `eventType` is one of `CYBER`, `POWER`, `WATER`, `COMMUNICATIONS`, `TRANSPORT`, `FIRE`, `SECURITY`, `INFRASTRUCTURE`, `OTHER`. The server derives `domain` using `REPORT_EVENT_DOMAIN`. `OTHER` has a null domain and opens an incident with no domains. `attackType` is allowed for `CYBER` only and is optional there.
- `occurredAt` (ISO timestamp with offset), `reportedSeverity` (1–5), `reportedStatus`, `reportedSource`, `verificationLevel`, and the two fields of `impact` (`value`, `unit`) may be omitted or null. Zero is a known impact value. Percentages range from 0–100. Count units accept non-negative whole numbers. The location and description are optional. `affectedAssetKeys` are checked against services in the authorised city. An empty list records that no affected service keys were supplied.
- `reportedStatus` is a claim about the event. `incidents.status` is the municipal handling state and a new incident follows its existing `OPEN` default. `reportedSource` is the submitter's stated source. Authenticated agency, user, channel and source `confidence` are set server-side. `verificationLevel` accepts `SUSPECTED`, `REPORTED` or unknown. Submission never grants independent verification or changes handling permissions.
- Both payload shapes are structured. Neither calls an extraction model, including when an optional description is supplied. Reported severity is an optional observation used by the MCDM urgency criterion. New incidents pass null for the legacy score field in the fusion RPC.
- Optional `externalReportId` identifies one submission and is scoped to the city and the authenticated agency, city user or simulator. Reusing it with the same validated payload returns the same `reportId` with `isDuplicate: true`, including after a processing failure. Reusing it with different facts returns `409 REPORT_ID_REUSED`. Omitting the ID preserves the old contract. Payload resemblance alone cannot prove a replay.
- Optional `externalEventId` is a separate, stable event reference scoped to the same authenticated source and city. `relatedIncidentId` can be supplied by a city user for an incident in their own city. These references are association evidence. Incompatible references or plausible ties require review.
- Optional `observedAt` is the time at which the **reported state** was observed. Structured reports can also supply `impact.basis`, an explicit scope or denominator label for comparing measurements. For service claims use `service.<key>.status` with an existing service-status code, and `service.<key>.affected` with a boolean. A selected affected service asserts impact. An omitted service makes no negative assertion.
- A report is registered before `processReport`. A per-city revision protects snapshot/commit from concurrent stale decisions. The commit links the report, updates the incident's reported service keys and domains, and inserts any conflict and timeline rows atomically. `incidents.status` and existing conflict resolutions stay under their current handling rules. Matching and conflict policy lives in `server/src/analysis/fusionPolicy.ts`.

**Temporal and cascade criteria** (`IncidentCriteriaResponse` in `shared/src/assessment.ts`)

- `GET /assessment/incidents/:id/criteria` accepts optional `asOf` as an ISO timestamp with offset. If absent it uses the city clock. Each request recalculates from the current snapshot of the authenticated city. `asOf` controls evaluation time and the verification cutoff. This endpoint does not reconstruct historical municipal status or catalogue versions.
- Temporal assessment uses the earliest valid reported start of a linked, non-duplicate report and also returns first receipt time separately. A closed incident's duration ends at `resolved_at`. Missing, invalid or future starts and inconsistent resolution timestamps produce a null criterion with a reason. The time-only policy is in `server/src/analysis/temporalRisk.ts`.
- Cascade analysis follows each city's `depends_on` from prerequisite to dependent. The response distinguishes reported sources, verified sources, and possible downstream impacts. It includes one shortest path per possible impact, missing catalogue keys or links, and documented backup details along that path. The catalogue duration does not establish actual backup availability. `possibleServiceCount` and `farthestHop` are null if the topology is incomplete or there is no usable source.
- The existing service status route accepts `verifyImpact: true` together with `incidentId` for a city commander or city-linked admin. This explicitly records the service observation in the timeline in the same transaction as the status update. The latest verified `DOWN` or `DEGRADED` is evidence of impact for that incident. An explicit verified `OK` excludes that service as a reported cascade source until a later reported observation. An ordinary status edit or an intake claim does not constitute verification.

**Risk assessment** (`CityRiskEvaluation` in `shared/src/assessment.ts`)

- `GET /assessment/summary` calculates weighted-sum risk and priority on demand for the authenticated city. It accepts optional offset-aware `asOf` and otherwise uses the city clock. One read-only snapshot supplies both weight profiles and `incidentCriteria`, the temporal and cascade evidence used in the same calculation. The app shell shares this result across municipal screens and refreshes it on evidence changes and elapsed time. The authenticated admin views also use MCDM. The legacy database fields remain for compatibility with existing rows and RPCs.
- Weights, risk bands, coverage requirements and normalisation are in `server/src/analysis/riskPolicy.ts`. Direct verified and reported services contribute once to criticality, using the maximum catalogue value. Possible-only services contribute to cascade exposure through maximum criticality divided by hop distance. Chain distance is not an impact probability.
- Extent is the maximum normalized share from non-duplicate reports, never the sum of overlapping populations. A reported percentage is a share of its reported scope. For CityRiskAssessment to use an absolute count, the structured report must have a nonblank `impact.basis` and a positive numeric `claims["impact.basis_total"]` measured in the same unit and scope. A count without a valid denominator stays unknown. Urgency uses the highest reported severity as a proxy, scaled from 1–5 to 0–100. The time criterion comes from Temporal Risk.
- Known weights are renormalised for the estimate. `range` assigns zero and then 100 to all missing factors. Below 50% known weight or two known factors, the result requires assessment and has no rank. Scores used for ranking are unrounded. Ties prefer greater coverage, then lexicographic incident ID. Closed incidents have no active rank. `sensitivity` repeats ranking with ten percentage points shifted from criticality to extent using the same normalised data.

**Resource allocation** (`CityResourceAllocation` in `shared/src/allocation.ts`)

- `GET /assessment/resource-allocation` accepts optional `asOf` and reads one city snapshot for live MCDM, tasks and resources. Both the assessment and incident tasks use this endpoint for live proposals. Open unranked incidents are separate. `GET /resources/suggest?taskId=` retains the existing per-task API and returns at most one proposal from the same method.
- The existing task model assigns one resource slot per task. `requiredResourceTypes` records acceptable alternatives for that slot. `null` means unknown and `[]` explicitly means no resource required. It can be recorded on task creation or through `/tasks/:id/requirements` by a city user. Legacy tasks are left as recorded. Incident domain and task text do not create requirements.
- `available` and `assignmentCapacity` may be null. A city commander or city-linked admin records both for an existing resource through `/resources/:id/allocation-state`. Capacity is the documented number of simultaneous task assignments. Existing availability values are preserved. Old resources get unknown capacity until recorded. Non-completed confirmed tasks consume slots, even if their incident is closed, until completion or release. A later capacity decrease may leave existing assignments above capacity. The plan shows it and proposes no additional slots for that resource.
- Greedy proceeds by unrounded MCDM rank, then task priority and task ID. It filters by accepted type, availability, city and remaining documented capacity. Among eligible resources it prefers the type matching fewer documented pending tasks in the ranked snapshot, then resource ID. Proposals deplete an in-memory slot ledger only.
- Assignment uses the existing city-user permission and explicit human `POST /tasks/:id/assign`. `{ resourceId, proposal: true }` first checks the current city plan. All new assignments and task reopenings are guarded in PostgreSQL. Approval atomically checks assignment, incident status, resource type, availability and capacity, serializes competing writes to the same resource row, and records the proposal explanation in the timeline on success. Manual assignment has the same hard constraints and keeps its ability to override the proposal order. Browser roles cannot invoke the RPC directly.

**Synthetic exercise briefing** (`shared/src/aiBriefing.ts`)

- `GET /assessment/ai-recommendations` returns the synthetic demo for the authenticated city, including a read-only seeded view before initialization. `POST /assessment/ai-recommendations` accepts `{}` and idempotently initializes the reserved city-scoped row in `synthetic_exercises`. Initializing the demo makes its events available to the independent worker. `/operations` appends catalogue operations under the existing permissions and cap. The existing `/decision` route reviews previously stored general briefings.
- `GET /assessment/incident-ai` returns synthetic event summaries in MCDM order. `GET /assessment/incident-ai/:id` returns current context and up to 50 saved versions of an event's recommendations and reviews. The matching `/decision` endpoint authorizes command roles and checks the current event fingerprint and the newest published briefing in the transaction before invoking the existing review procedure.
- The explicitly enabled worker reads reserved catalogue demos every 30 seconds. Each event job records its latest meaningful input signature, pending version, retry time and a four-minute lease. Claims are atomic, with at least 60 seconds between attempts. Storage rechecks the current revision and lease before publication. Gemini receives a fixed fictional scenario identity with catalogue-derived evidence and candidate actions. Source weights, independently corroborated assertions and MCDM coverage remain different values in the UI.
- `GET /exercises` lists the authenticated city's synthetic sessions. A city commander opens one with `POST /exercises` and `{}`.
- `GET /exercises/:id` returns a coherent deterministic snapshot, available catalogue options and the latest briefing. `POST /exercises/:id/operations` appends a catalogue operation with `{ id, kind, key }`. Resource changes require a city commander or city-linked administrator. The client never supplies event text, measurements or operational row references. Repeating an operation ID with the same contents is idempotent. An exercise accepts up to 16 operations, and each advances exercise time five simulated minutes.
- `POST /exercises/:id/briefing` takes `{}`. It sends a dynamic `DecisionInput` derived from the selected snapshot. `POST /exercises/:id/decision` records human review and checks the exercise revision in the same transaction. The fixture routes `GET /briefing`, `POST /briefing` and `POST /decision` retain the bundled scenario for regression coverage.
- The private Python endpoint takes the synthetic provenance envelope and the existing `DecisionInput`. Its ranking keeps the unrounded order and scales each known score by 100 to 0–1. Unranked cases are absent from the ranking array. Per-event structured context in `FusionFinding.summary` retains original service lists, report provenance, statuses, units, conflicts, coverage, ranges and computed criteria. Unsupported scalar fields use the schema's unknown/null values.
- TypeScript owns the engine snapshot and action candidates. Python receives supplied candidates and returns their rationales, evidence and support status. TypeScript compares all returned identifiers, rankings and allocation references against its snapshot, and checks quotations against approved knowledge chunks independently.
- Results are stored in `briefings.payload.exerciseAi`. A briefing is current for 15 minutes if its scenario and engine fingerprint still match. Decisions take `{ briefingId, candidateId }` and require a city commander or city-linked administrator. A review records a row in `decisions`. The separate exercise log controls only synthetic state.

**Client**
- Routes: `/login`, `/status` (Team A, default after login), `/incident/:id` (Team B), `/assessment` (Team C), `/agency` (Team A, agency users only).
- `useCityStore` (Zustand) in `client/src/app/store.ts`, filled by `useCityRealtime()` with Realtime subscriptions on `reports`, `incidents`, `tasks`, `timeline`, `service_nodes`, `contradictions`, `resources`, `briefings` filtered by `city_id`. All teams read from this store.
- `api.ts` helper that attaches the Supabase JWT to server calls.
- Navigation helpers: `openIncident(id)` → `/incident/:id`; any screen can link to an incident.
- App shell: top bar with city name and code ("עיריית באר שבע · 9000"), simulated clock, global status pill, and a nav with the three screens: "סטטוס אירועים", "טיפול באירוע", "הערכת מצב". A global toast container any team can use (`toast(...)`).

## 2. Foundation building blocks (available to every team)

**Shared package** `@ccc/shared` (`shared/src/`)
- `types.ts`: row types for every table, enum arrays (`DOMAINS`, `PRIORITIES`, ...), `REALTIME_TABLES`.
- `labels.ts`: Hebrew labels for every enum (`DOMAIN_HE`, `PRIORITY_HE`, `RISK_LEVEL_HE`, ...). Consumers display the risk band emitted by MCDM.
- `api.ts`: `MeResponse`, `ClockState`, `ApiErrorBody`, `HOME_ROUTE`.
- `severityKeywords.ts` (added by Team A, weights tuned by Team C) exports `SEVERITY_KEYWORDS` and `scoreText(text) → { score 0–100, level, hits[] }`. Each keyword counts once, negative weights lower the score, and `GROUP_LIMITS` caps each group. The add-event form uses the score to suggest a reported severity for the submitter to review. Tests are in `server/test/severityKeywords.test.ts`.
- `repeatingReports.ts`: `findRepeatingTrends(reports, since, until = Infinity) → RepeatingTrend[]` (`typeKey`, `typeHe`, `reports` newest first), the type with the latest burst first. "מגמת אירוע חוזר", across the day: every report since `since` (start of today) opens a `REPEAT_WINDOW_MS` (15 min) window; if it holds `REPEAT_MIN_REPORTS` (3) or more reports of the same `event_type` (the opener included), the type is in the trend and every report of such a burst is listed. Counts reports, not incidents; only type and `created_at` matter (location and every other field are ignored). `created_at` is the database clock, so pass real local midnight. Legacy domain-only reports join the type of the same name. Pure. UI: `client/src/app/RepeatingReports.tsx` (under the average handling time on `/status` and `/incident`). Tests: `server/test/repeatingReports.test.ts`.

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
