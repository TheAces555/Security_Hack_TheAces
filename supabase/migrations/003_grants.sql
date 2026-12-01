-- 003_grants.sql: explicit table privileges. Run after 002_rls.sql.
--
-- Newer Supabase projects do not grant anything on tables created in SQL, so access must be
-- granted explicitly. Privileges decide WHICH operations a role may attempt; RLS (002) decides
-- WHICH ROWS it sees.
--   service_role  (server, secret key)   full access; bypasses RLS
--   authenticated (signed-in browser)    SELECT only, filtered by the RLS policies
--   anon          (signed-out browser)   nothing

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to service_role;

grant select on
  cities, agencies, profiles, agency_city_access,
  service_nodes, resources, incidents, reports, tasks,
  contradictions, timeline, briefings, decisions
to authenticated;

-- Never readable from the browser, whatever the policies say.
revoke all on table audit_log, agency_api_keys from anon, authenticated;

grant execute on function public.current_city_id() to authenticated, service_role;
grant execute on function public.current_agency_id() to authenticated, service_role;
