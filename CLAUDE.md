# 00 – Project context (save as CLAUDE.md in the repo root; every other part assumes it)

## What we are building
**Unified Crisis Command Center** – a multi-tenant web app for Israeli municipalities, built for a 2-day smart-city cyber hackathon (Challenge 3).

A city is in a multi-domain emergency: communications outage, a cyber attack reported by the SOC, abnormal crowd load, damage to water/power, and a physical/security incident – all at once. Reports come from many organizations (police, ambulance/MDA, fire, SOC, infrastructure sensors, call center 106, field teams) and sometimes contradict each other.

The app is a **decision-support system for the municipal incident commander** (a manager, NOT a cyber analyst). It turns reports into decisions: correlate related reports into incidents → assess impact on city services → prioritize → allocate resources and tasks → warn about deterioration ("what happens in 30 minutes?") → present alternative courses of action. The commander decides; the AI only summarizes and proposes.

**Out of scope:** cyber detection. Reports arrive already detected. Never show raw IPs, malware names or logs to the commander – translate everything into service impact.

## Multi-tenancy (core requirement)
- Every city is a tenant with a unique **city code**: 10 digits assigned in creation order by the system admin (Be'er Sheva = `0000000001`). Stored as text. It replaces the CBS locality code.
- Every agency has an **agency code**: a 5-letter category + 5-digit running number within the category (e.g. `SECUR00000`, `CYBER00000`). Codes never change once issued. Categories: SECUR, CYBER, POLIC, RESCU, ENRGY, WATER, HLTHS, FINAN, TRANS, TELCO, GOVDI, PRIVC, INFRA.
- A **system admin** (role `admin`, created with `npm run create-admin`) creates cities and agencies, authorises agencies per city, opens user accounts and issues agency API keys at `/admin`. There is no demo data. The admin also has a read-only, system-wide situation screen (`/admin/situation`: incident titles, scores and statuses across cities, through server routes only). City users still see only their own city; RLS is unchanged.
- Municipal users log in with Supabase Auth and are linked to exactly one city. They see ONLY their city's data (enforced by Postgres RLS, not just by the UI).
- External agencies (police, MDA, fire, etc.) submit a report together with the target **city code**. The report is routed to that city, processed by the engines, and appears in real time on that city's dashboard.
- **Security principle:** the city code is a routing address, NOT a credential. An agency must authenticate (agency user login or agency API key), and it can submit only to cities that have authorized it (`agency_city_access`). Every submission is validated, rate-limited and written to an audit log. This is a security hackathon – the judges will check this.

## Tech stack
- Monorepo: `server/`, `client/`, `supabase/` (SQL migrations + seed). TypeScript everywhere. Root `npm run dev` runs server + client via `concurrently`.
- **Supabase:** Postgres, Auth, Realtime, RLS.
- **Server:** Node.js + Express. It holds the service-role key and runs the ingestion API, the deterministic engines, the simulator and the AI assistant. All mutations go through the server; it verifies the caller's Supabase JWT (or agency API key) and resolves `city_id` on the server, never trusting a client-supplied city id for authorization.
- **Client:** React + Vite + TypeScript + Tailwind + react-leaflet + `@supabase/supabase-js` (auth, reads under RLS, Realtime subscriptions).
- **AI:** `@anthropic-ai/sdk`, output validated with `zod`, with a deterministic fallback.
- `.env.example`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL=claude-sonnet-5-5`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`. Never commit `.env`; never expose the service-role key to the client.

## Language
- The whole UI is in Hebrew with `dir="rtl"` (keep the Leaflet map container LTR). Wrap numbers/times inside Hebrew text with `<bdi>` when needed. Font: Heebo or Assistant.
- Code, identifiers and comments are in English. The README is in Hebrew.

## Team structure and ownership (IMPORTANT – three teams work in parallel on one repo)
The app has three main screens, each owned by one team. A small shared foundation is built first.

| Owner | Screen / area | Server folders | Client folders |
|---|---|---|---|
| Foundation (shared) | App shell, auth, DB, shared types, realtime store, system admin | `supabase/`, `shared/`, `server/src/core/`, `server/src/admin/`, `server/src/index.ts`, `server/scripts/` | `client/src/app/`, `client/src/lib/`, `client/src/features/admin/` |
| Team A – Event status | "סטטוס אירועים": map + incidents overview, add-event form, external-updates popup, agency portal, ingestion API, simulator | `server/src/ingestion/`, `server/src/simulator/`, `server/src/data/` | `client/src/features/status/`, `client/src/features/agency-portal/` |
| Team B – Incident handling | "טיפול באירוע": incident window, tasks, resources, verification, incident timeline, status/recovery, playbooks | `server/src/handling/` | `client/src/features/handling/` |
| Team C – Assessment & AI | "הערכת מצב וניתוח נתונים": correlation, dependency graph, risk score, contradictions, alerts, analytics, AI briefing, decisions | `server/src/analysis/`, `server/src/ai/` | `client/src/features/assessment/` |

Rules:
- Edit only the folders your team owns. Changes to `shared/`, `supabase/migrations/` or `client/src/app/` must be small, announced to all teams, and merged quickly.
- Communicate between areas only through the contracts in `shared/contracts.md` (functions, routes, realtime tables, client routes). If a contract must change, update `shared/contracts.md` in the same commit.
- Git: one branch per team (`team-a`, `team-b`, `team-c`), merge to `main` at least every 2–3 hours, never force-push `main`. New migrations are numbered files; never edit an applied migration.

## Working rules
- Work only on the part you were given. Stop when its acceptance criteria are met, make sure `npm run dev` runs, and summarize what changed and how to test it.
- Small typed modules; engines are pure functions where possible.
