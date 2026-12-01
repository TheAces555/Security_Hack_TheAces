-- 004_identifiers.sql: system identifiers for cities and agencies. Run after 003_grants.sql,
-- on an EMPTY database (run `npm run wipe` first).
--
-- City code:   10 digits, assigned in creation order by the system admin. Be'er Sheva = 0000000001.
--              Replaces the CBS locality code. Stored as text to keep leading zeros.
-- Agency code: 5-letter category + 5-digit running number within the category, e.g. SECUR00000.
--              A code never changes once issued.
-- Both codes are routing addresses, not credentials: agencies still authenticate.

-- Cities ---------------------------------------------------------------------

alter table cities drop constraint if exists cities_city_code_check;
alter table cities alter column city_code type text using lpad(city_code::text, 10, '0');
alter table cities add constraint cities_city_code_format check (city_code ~ '^[0-9]{10}$');

alter table audit_log alter column city_code type text using lpad(city_code::text, 10, '0');

-- Agencies -------------------------------------------------------------------

alter table agencies drop constraint if exists agencies_type_check;
alter table agencies rename column type to category;
alter table agencies add constraint agencies_category_check check (category in (
  'SECUR', -- security services
  'CYBER', -- national cyber directorate / CERT
  'POLIC', -- police and law enforcement
  'RESCU', -- emergency and rescue (EMS, fire, home front)
  'ENRGY', -- energy sector
  'WATER', -- water sector
  'HLTHS', -- health sector
  'FINAN', -- finance sector
  'TRANS', -- transport sector
  'TELCO', -- communications sector
  'GOVDI', -- government digital / ministries
  'PRIVC', -- privacy protection
  'INFRA'  -- infrastructure operators
));

alter table agencies add column agency_code text unique;
alter table agencies add constraint agencies_code_format check (agency_code ~ '^[A-Z]{5}[0-9]{5}$');
alter table agencies add constraint agencies_code_matches_category check (left(agency_code, 5) = category);
alter table agencies alter column agency_code set not null;
alter table agencies add column active boolean not null default true;

-- Creation with code allocation --------------------------------------------
-- Called by the server (service role) only. The code is allocated and the row inserted in one
-- transaction under an advisory lock, so concurrent requests can never receive the same code.

create or replace function public.create_city(p_name_he text, p_center_lat double precision, p_center_lng double precision, p_default_zoom int default 13)
returns public.cities
language plpgsql as $$
declare
  n bigint;
  created public.cities;
begin
  perform pg_advisory_xact_lock(hashtext('create_city'));
  select coalesce(max(city_code::bigint), 0) + 1 into n from public.cities;
  insert into public.cities (city_code, name_he, center_lat, center_lng, default_zoom)
  values (lpad(n::text, 10, '0'), p_name_he, p_center_lat, p_center_lng, p_default_zoom)
  returning * into created;
  return created;
end;
$$;

create or replace function public.create_agency(p_name_he text, p_category text, p_default_confidence double precision default 0.7)
returns public.agencies
language plpgsql as $$
declare
  n bigint;
  created public.agencies;
begin
  perform pg_advisory_xact_lock(hashtext('create_agency:' || p_category));
  select coalesce(max(right(agency_code, 5)::bigint) + 1, 0) into n from public.agencies where category = p_category;
  if n > 99999 then
    raise exception 'category % has no free codes', p_category;
  end if;
  insert into public.agencies (name_he, category, default_confidence, agency_code)
  values (p_name_he, p_category, p_default_confidence, p_category || lpad(n::text, 5, '0'))
  returning * into created;
  return created;
end;
$$;

revoke all on function public.create_city(text, double precision, double precision, int) from public, anon, authenticated;
revoke all on function public.create_agency(text, text, double precision) from public, anon, authenticated;
grant execute on function public.create_city(text, double precision, double precision, int) to service_role;
grant execute on function public.create_agency(text, text, double precision) to service_role;
