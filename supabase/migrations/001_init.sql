-- 001_init.sql: Unified Crisis Command Center schema
-- Run once in the Supabase SQL editor, before 002_rls.sql. Never edit after it is applied:
-- add a new numbered migration instead.
--
-- Tenancy: every operational row carries city_id. Child rows reference their parent with a
-- composite (city_id, id) foreign key, so a row can never point at another city's data,
-- even through a server bug.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tenants, agencies, users
-- ---------------------------------------------------------------------------

create table cities (
  id uuid primary key default gen_random_uuid(),
  city_code int not null unique check (city_code > 0), -- CBS locality code (סמל יישוב)
  name_he text not null,
  center_lat double precision not null check (center_lat between -90 and 90),
  center_lng double precision not null check (center_lng between -180 and 180),
  default_zoom int not null default 13 check (default_zoom between 1 and 19),
  created_at timestamptz not null default now()
);

create table agencies (
  id uuid primary key default gen_random_uuid(),
  name_he text not null,
  type text not null check (type in ('POLICE', 'MDA', 'FIRE', 'SOC', 'INFRA', 'CALL_CENTER_106', 'TELECOM', 'FIELD')),
  default_confidence double precision not null default 0.7 check (default_confidence between 0 and 1),
  created_at timestamptz not null default now()
);

create table profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('city_commander', 'city_operator', 'agency_user', 'admin')),
  city_id uuid references cities (id) on delete restrict,
  agency_id uuid references agencies (id) on delete restrict,
  created_at timestamptz not null default now(),
  -- A city user belongs to exactly one city; an agency user to exactly one agency.
  check (
    (role in ('city_commander', 'city_operator') and city_id is not null and agency_id is null)
    or (role = 'agency_user' and agency_id is not null and city_id is null)
    or (role = 'admin' and agency_id is null)
  )
);
create index profiles_city_id_idx on profiles (city_id);
create index profiles_agency_id_idx on profiles (agency_id);

-- Only a SHA-256 hash of each key is stored. Keys are high-entropy random strings.
create table agency_api_keys (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  label text not null,
  revoked boolean not null default false,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index agency_api_keys_agency_id_idx on agency_api_keys (agency_id);

-- Which agencies may submit reports to which cities. The city code is an address, not a credential.
create table agency_city_access (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies (id) on delete cascade,
  city_id uuid not null references cities (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (agency_id, city_id)
);
create index agency_city_access_city_id_idx on agency_city_access (city_id);

-- ---------------------------------------------------------------------------
-- City model
-- ---------------------------------------------------------------------------

create table service_nodes (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]+$'),
  name_he text not null,
  type text not null check (type in ('CRITICAL_SERVICE', 'INFRASTRUCTURE', 'IT_SYSTEM', 'COMMS')),
  criticality int not null check (criticality between 1 and 5),
  population_served int not null default 0 check (population_served >= 0),
  depends_on text[] not null default '{}', -- keys of other service_nodes in the same city
  backup_type text,
  backup_minutes_remaining int check (backup_minutes_remaining >= 0),
  status text not null default 'OK' check (status in ('OK', 'DEGRADED', 'DOWN', 'AT_RISK', 'RECOVERING')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (city_id, key)
);
create index service_nodes_city_id_idx on service_nodes (city_id);

create table resources (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  name_he text not null,
  type text not null check (type in ('FIELD_TEAM', 'CYBER_TEAM', 'GENERATOR', 'POLICE_UNIT', 'TECHNICIAN', 'AMBULANCE')),
  available boolean not null default true,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  unique (city_id, id)
);
create index resources_city_id_idx on resources (city_id);

-- ---------------------------------------------------------------------------
-- Incidents and reports
-- ---------------------------------------------------------------------------

create table incidents (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  title_he text not null check (char_length(title_he) between 1 and 200),
  domains text[] not null default '{}',
  correlation_reasons text[] not null default '{}',
  affected_service_keys text[] not null default '{}',
  risk_score int not null default 0 check (risk_score between 0 and 100),
  risk_breakdown jsonb not null default '{}',
  trend text not null default 'STABLE' check (trend in ('ESCALATING', 'STABLE', 'IMPROVING')),
  predicted_impacts jsonb not null default '[]',
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_TREATMENT', 'CONTAINED', 'RESOLVED')),
  owner_user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (city_id, id),
  check (domains <@ array['CYBER', 'INFRASTRUCTURE', 'SECURITY', 'EMERGENCY', 'COMMUNICATIONS']::text[])
);
create index incidents_city_id_idx on incidents (city_id);
create index incidents_city_status_idx on incidents (city_id, status);

-- Original reports are kept as received. Engines link them to incidents; they never rewrite them.
create table reports (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  agency_id uuid references agencies (id) on delete set null,
  submitted_by uuid references auth.users (id) on delete set null,
  source_channel text not null check (source_channel in ('PORTAL', 'API', 'SIMULATOR', 'MANUAL')),
  occurred_at timestamptz not null,
  domain text not null check (domain in ('CYBER', 'INFRASTRUCTURE', 'SECURITY', 'EMERGENCY', 'COMMUNICATIONS')),
  title_he text not null check (char_length(title_he) between 1 and 200),
  description_he text not null default '' check (char_length(description_he) <= 4000),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  area_name text,
  affected_asset_keys text[] not null default '{}',
  reported_severity int not null check (reported_severity between 1 and 5),
  claims jsonb not null default '{}',
  confidence double precision not null default 0.7 check (confidence between 0 and 1),
  incident_id uuid,
  is_duplicate boolean not null default false,
  seen_by_city boolean not null default false,
  created_at timestamptz not null default now(),
  unique (city_id, id),
  foreign key (city_id, incident_id) references incidents (city_id, id) on delete set null (incident_id)
);
create index reports_city_id_idx on reports (city_id);
create index reports_incident_id_idx on reports (incident_id);
create index reports_agency_id_idx on reports (agency_id);

-- ---------------------------------------------------------------------------
-- Handling
-- ---------------------------------------------------------------------------

create table tasks (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  incident_id uuid not null,
  title_he text not null check (char_length(title_he) between 1 and 200),
  priority text not null check (priority in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  assigned_resource_id uuid,
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'DONE')),
  origin text not null check (origin in ('PLAYBOOK', 'DECISION', 'VERIFICATION', 'MANUAL')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (city_id, id),
  foreign key (city_id, incident_id) references incidents (city_id, id) on delete cascade,
  foreign key (city_id, assigned_resource_id) references resources (city_id, id) on delete set null (assigned_resource_id)
);
create index tasks_city_id_idx on tasks (city_id);
create index tasks_incident_id_idx on tasks (incident_id);

create table contradictions (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  incident_id uuid not null,
  report_a uuid not null,
  report_b uuid not null,
  claim_key text not null,
  description_he text not null,
  verification_task_id uuid,
  resolved boolean not null default false,
  resolution_note text,
  created_at timestamptz not null default now(),
  check (report_a <> report_b),
  foreign key (city_id, incident_id) references incidents (city_id, id) on delete cascade,
  foreign key (city_id, report_a) references reports (city_id, id) on delete cascade,
  foreign key (city_id, report_b) references reports (city_id, id) on delete cascade,
  foreign key (city_id, verification_task_id) references tasks (city_id, id) on delete set null (verification_task_id)
);
create index contradictions_city_id_idx on contradictions (city_id);

-- Audit trail of what happened in the city, shown to the commander. Append-only.
create table timeline (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  incident_id uuid,
  ts timestamptz not null default now(),
  kind text not null check (kind in ('REPORT', 'INCIDENT', 'ALERT', 'DECISION', 'TASK', 'RECOVERY', 'NOTE')),
  text_he text not null check (char_length(text_he) between 1 and 1000),
  ref_id uuid,
  created_at timestamptz not null default now(),
  foreign key (city_id, incident_id) references incidents (city_id, id) on delete set null (incident_id)
);
create index timeline_city_ts_idx on timeline (city_id, ts desc);

-- ---------------------------------------------------------------------------
-- Assessment
-- ---------------------------------------------------------------------------

create table briefings (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  payload jsonb not null,
  generated_by text not null check (generated_by in ('AI', 'FALLBACK')),
  created_at timestamptz not null default now(),
  unique (city_id, id)
);
create index briefings_city_id_idx on briefings (city_id, created_at desc);

create table decisions (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities (id) on delete cascade,
  briefing_id uuid,
  option_id text not null,
  decided_by uuid references auth.users (id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  foreign key (city_id, briefing_id) references briefings (city_id, id) on delete set null (briefing_id)
);
create index decisions_city_id_idx on decisions (city_id);

-- ---------------------------------------------------------------------------
-- Security audit (server-only, never readable from the browser)
-- ---------------------------------------------------------------------------

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('CITY_USER', 'AGENCY_USER', 'AGENCY_KEY', 'SYSTEM', 'ANONYMOUS')),
  actor_id text,
  action text not null,
  city_code int,
  city_id uuid references cities (id) on delete set null,
  ip text,
  success boolean not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_log_city_id_idx on audit_log (city_id, created_at desc);
create index audit_log_actor_idx on audit_log (actor_type, actor_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger service_nodes_updated_at before update on service_nodes for each row execute function set_updated_at();
create trigger incidents_updated_at before update on incidents for each row execute function set_updated_at();
create trigger tasks_updated_at before update on tasks for each row execute function set_updated_at();
