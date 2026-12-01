-- 002_rls.sql: tenant isolation with Row Level Security. Run after 001_init.sql.
--
-- Model:
--   * Browsers (anon / authenticated roles) may only SELECT, and only their own city's rows.
--   * Agency users may SELECT only the reports their own agency submitted.
--   * All writes go through the server, which uses the service-role key (bypasses RLS)
--     and resolves city_id from the authenticated identity.
--   * audit_log and agency_api_keys are never readable from the browser.

-- ---------------------------------------------------------------------------
-- Identity helpers. SECURITY DEFINER so policies can read profiles without
-- recursive RLS; search_path is pinned to prevent hijacking.
-- ---------------------------------------------------------------------------

create or replace function public.current_city_id() returns uuid
language sql stable security definer set search_path = public as $$
  select city_id from public.profiles where user_id = auth.uid()
$$;

create or replace function public.current_agency_id() returns uuid
language sql stable security definer set search_path = public as $$
  select agency_id from public.profiles where user_id = auth.uid()
$$;

revoke all on function public.current_city_id() from public, anon;
revoke all on function public.current_agency_id() from public, anon;
grant execute on function public.current_city_id() to authenticated;
grant execute on function public.current_agency_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Defence in depth: browsers can never write, whatever the policies say.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on table public.audit_log, public.agency_api_keys from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

alter table cities enable row level security;
alter table agencies enable row level security;
alter table profiles enable row level security;
alter table agency_api_keys enable row level security;
alter table agency_city_access enable row level security;
alter table service_nodes enable row level security;
alter table resources enable row level security;
alter table incidents enable row level security;
alter table reports enable row level security;
alter table tasks enable row level security;
alter table contradictions enable row level security;
alter table timeline enable row level security;
alter table briefings enable row level security;
alter table decisions enable row level security;
alter table audit_log enable row level security;

-- ---------------------------------------------------------------------------
-- SELECT policies (authenticated only; anon gets nothing).
-- (select fn()) is evaluated once per query instead of once per row.
-- ---------------------------------------------------------------------------

create policy "own profile" on profiles
  for select to authenticated using (user_id = (select auth.uid()));

-- A city user sees their city; an agency user sees the cities that authorised it.
create policy "own or authorised city" on cities
  for select to authenticated using (
    id = (select public.current_city_id())
    or id in (select city_id from agency_city_access where agency_id = (select public.current_agency_id()))
  );

-- A city user sees the agencies authorised for their city; an agency user sees itself.
create policy "related agencies" on agencies
  for select to authenticated using (
    id = (select public.current_agency_id())
    or id in (select agency_id from agency_city_access where city_id = (select public.current_city_id()))
  );

create policy "own access rows" on agency_city_access
  for select to authenticated using (
    city_id = (select public.current_city_id())
    or agency_id = (select public.current_agency_id())
  );

-- City-scoped operational tables: own city only.
create policy "own city" on service_nodes for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on resources for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on incidents for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on tasks for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on contradictions for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on timeline for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on briefings for select to authenticated using (city_id = (select public.current_city_id()));
create policy "own city" on decisions for select to authenticated using (city_id = (select public.current_city_id()));

-- Reports: the city sees its reports; an agency sees only what it submitted.
create policy "own city or own agency" on reports
  for select to authenticated using (
    city_id = (select public.current_city_id())
    or (agency_id is not null and agency_id = (select public.current_agency_id()))
  );

-- audit_log, agency_api_keys: RLS on and no policies, so no browser access at all.

-- ---------------------------------------------------------------------------
-- Realtime: changes on these tables are pushed to subscribed browsers.
-- Realtime applies the SELECT policies above, so each user only receives their city's rows.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['reports', 'incidents', 'tasks', 'timeline', 'service_nodes', 'contradictions', 'resources', 'briefings']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
