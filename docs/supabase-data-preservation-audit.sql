-- Compare before and after migrations 006–012, before application writers resume.
-- Reads the 16 pre-existing application tables. Only counts and fingerprints are returned.
with baseline_rows(table_name, row_data) as (
  select 'agencies', to_jsonb(t) from public.agencies t union all
  select 'agency_api_keys', to_jsonb(t) from public.agency_api_keys t union all
  select 'agency_city_access', to_jsonb(t) from public.agency_city_access t union all
  select 'audit_log', to_jsonb(t) from public.audit_log t union all
  select 'briefings', to_jsonb(t) from public.briefings t union all
  select 'cities', to_jsonb(t) from public.cities t union all
  select 'contradictions', to_jsonb(t) from public.contradictions t union all
  select 'decisions', to_jsonb(t) from public.decisions t union all
  select 'incidents', to_jsonb(t) from public.incidents t union all
  select 'profiles', to_jsonb(t) from public.profiles t union all
  select 'reports', to_jsonb(t) - array[
    'event_type', 'attack_type', 'reported_status', 'reported_source', 'verification_level', 'impact_value', 'impact_unit',
    'observed_at', 'impact_basis', 'external_report_id', 'external_event_id', 'related_incident_id', 'fusion_source', 'submission_digest'
  ] from public.reports t union all
  select 'resources', to_jsonb(t) - 'assignment_capacity' from public.resources t union all
  select 'service_catalog', to_jsonb(t) from public.service_catalog t union all
  select 'service_nodes', to_jsonb(t) from public.service_nodes t union all
  select 'tasks', to_jsonb(t) - 'required_resource_types' from public.tasks t union all
  select 'timeline', to_jsonb(t) - array['service_key', 'observed_service_status', 'observed_by'] from public.timeline t
), baseline_tables(table_name) as (
  values ('agencies'), ('agency_api_keys'), ('agency_city_access'), ('audit_log'), ('briefings'), ('cities'),
    ('contradictions'), ('decisions'), ('incidents'), ('profiles'), ('reports'), ('resources'), ('service_catalog'),
    ('service_nodes'), ('tasks'), ('timeline')
), row_digests as (
  select table_name, md5(row_data::text) as digest from baseline_rows
)
select t.table_name, count(r.digest) as row_count,
  md5(coalesce(string_agg(r.digest, '' order by r.digest collate "C"), '')) as contents_fingerprint,
  current_setting('TimeZone') as timezone
from baseline_tables t left join row_digests r using (table_name)
group by t.table_name
order by t.table_name collate "C";
