-- 005_resolved_at_service_catalog.sql. Run after 004_identifiers.sql. Safe to run on live data.
--
-- 1. incidents.resolved_at: when an incident became RESOLVED (for response-time metrics),
--    maintained by the database so every screen and route gets it right.
-- 2. service_catalog: one system-wide list of city services, managed by the system admin.
--    Triggers copy it into every city's service_nodes. Each city keeps its OWN status.

begin;

-- ---------------------------------------------------------------------------
-- Resolution time
-- ---------------------------------------------------------------------------

alter table incidents add column if not exists resolved_at timestamptz;

-- Backfill without touching updated_at: the closing entry in the timeline, else (approximation) updated_at.
alter table incidents disable trigger incidents_updated_at;
update incidents i
set resolved_at = coalesce(
  (select max(t.ts) from timeline t where t.incident_id = i.id and t.kind = 'RECOVERY'),
  i.updated_at
)
where i.status = 'RESOLVED' and i.resolved_at is null;
alter table incidents enable trigger incidents_updated_at;

create or replace function set_resolved_at() returns trigger
language plpgsql as $$
begin
  if new.status <> 'RESOLVED' then
    new.resolved_at := null;              -- reopened
  elsif tg_op = 'INSERT' then
    new.resolved_at := coalesce(new.resolved_at, now());
  elsif old.status <> 'RESOLVED' then
    new.resolved_at := now();
  else
    new.resolved_at := old.resolved_at;   -- already resolved: keep the first time
  end if;
  return new;
end;
$$;

drop trigger if exists incidents_resolved_at on incidents;
create trigger incidents_resolved_at before insert or update on incidents for each row execute function set_resolved_at();

-- ---------------------------------------------------------------------------
-- Service catalogue
-- ---------------------------------------------------------------------------

create table service_catalog (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name_he text not null check (char_length(name_he) between 2 and 120),
  type text not null check (type in ('CRITICAL_SERVICE', 'INFRASTRUCTURE', 'IT_SYSTEM', 'COMMS')),
  criticality int not null check (criticality between 1 and 5),
  depends_on text[] not null default '{}',
  backup_type text,
  backup_minutes int check (backup_minutes >= 0),
  -- Marker position relative to a city's centre.
  d_lat double precision not null default 0 check (d_lat between -0.2 and 0.2),
  d_lng double precision not null default 0 check (d_lng between -0.2 and 0.2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (key = any (depends_on)))
);
create trigger service_catalog_updated_at before update on service_catalog for each row execute function set_updated_at();

-- Server only (the admin API). Browsers read their own city's service_nodes as before.
alter table service_catalog enable row level security;
revoke all on table service_catalog from anon, authenticated;
grant select, insert, update, delete on table service_catalog to service_role;

-- A new or edited service reaches every city. status, position, population and remaining
-- backup minutes belong to the city and are never overwritten.
create or replace function sync_service_to_cities() returns trigger
language plpgsql as $$
begin
  insert into service_nodes (city_id, key, name_he, type, criticality, depends_on, backup_type, backup_minutes_remaining, lat, lng)
  select c.id, new.key, new.name_he, new.type, new.criticality, new.depends_on, new.backup_type, new.backup_minutes,
         c.center_lat + new.d_lat, c.center_lng + new.d_lng
  from cities c
  on conflict (city_id, key) do update
    set name_he = excluded.name_he,
        type = excluded.type,
        criticality = excluded.criticality,
        depends_on = excluded.depends_on,
        backup_type = excluded.backup_type;
  return new;
end;
$$;
create trigger service_catalog_sync after insert or update on service_catalog for each row execute function sync_service_to_cities();

create or replace function remove_service_from_cities() returns trigger
language plpgsql as $$
begin
  delete from service_nodes where key = old.key;
  update service_catalog set depends_on = array_remove(depends_on, old.key) where old.key = any (depends_on);
  return old;
end;
$$;
create trigger service_catalog_remove after delete on service_catalog for each row execute function remove_service_from_cities();

-- A new city starts with the whole catalogue.
create or replace function add_catalog_to_new_city() returns trigger
language plpgsql as $$
begin
  insert into service_nodes (city_id, key, name_he, type, criticality, depends_on, backup_type, backup_minutes_remaining, lat, lng)
  select new.id, s.key, s.name_he, s.type, s.criticality, s.depends_on, s.backup_type, s.backup_minutes,
         new.center_lat + s.d_lat, new.center_lng + s.d_lng
  from service_catalog s
  on conflict (city_id, key) do nothing;
  return new;
end;
$$;
create trigger cities_add_catalog after insert on cities for each row execute function add_catalog_to_new_city();

-- ---------------------------------------------------------------------------
-- Initial catalogue (inserting it also fills every existing city)
-- ---------------------------------------------------------------------------

insert into service_catalog (key, name_he, type, criticality, depends_on, backup_type, backup_minutes, d_lat, d_lng) values
  ('power_grid', 'רשת החשמל העירונית', 'INFRASTRUCTURE', 5, '{}', null, null, 0.012, -0.018),
  ('city_network', 'רשת התקשורת העירונית', 'COMMS', 5, '{power_grid}', 'אל־פסק', 60, 0.002, 0.004),
  ('data_center', 'חדר השרתים העירוני', 'IT_SYSTEM', 5, '{power_grid}', 'גנרטור', 240, 0.001, 0.001),
  ('hotline_106', 'מוקד 106', 'CRITICAL_SERVICE', 5, '{city_network,data_center}', 'מוקד ידני חלופי', null, -0.003, 0.006),
  ('emergency_alerts', 'מערכת התרעה והודעות לתושבים', 'COMMS', 5, '{city_network}', null, null, 0.004, -0.005),
  ('water_scada', 'מערכת השליטה בתחנות השאיבה', 'INFRASTRUCTURE', 5, '{city_network,power_grid}', 'הפעלה ידנית בתחנה', null, 0.02, 0.022),
  ('water_supply', 'אספקת מים', 'CRITICAL_SERVICE', 5, '{water_scada,power_grid}', 'מאגר', 480, 0.018, 0.03),
  ('traffic_lights', 'רמזורים ובקרת תנועה', 'INFRASTRUCTURE', 4, '{city_network,power_grid}', 'הכוונה ידנית', null, -0.008, -0.01),
  ('hospital_access', 'צירי גישה לבית החולים', 'CRITICAL_SERVICE', 5, '{traffic_lights}', null, null, -0.012, 0.014),
  ('cctv', 'מצלמות אבטחה עירוניות', 'IT_SYSTEM', 3, '{city_network}', null, null, 0.007, 0.012),
  ('billing', 'גבייה ותשלומים מקוונים', 'IT_SYSTEM', 3, '{data_center}', null, null, -0.001, -0.003),
  ('city_website', 'אתר העירייה והאזור האישי', 'IT_SYSTEM', 3, '{data_center}', null, null, 0.003, 0.009),
  ('parking_app', 'חניה עירונית', 'IT_SYSTEM', 2, '{data_center}', null, null, -0.006, 0.002),
  ('education_network', 'רשת החינוך העירונית', 'IT_SYSTEM', 3, '{city_network}', null, null, 0.01, -0.008),
  ('municipal_email', 'דואר ארגוני', 'IT_SYSTEM', 2, '{data_center}', null, null, 0.0, -0.002);

commit;
