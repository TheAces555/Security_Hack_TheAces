-- Read-only preflight for the shared database while it is still on schema 001–005.
-- Returns aggregates and catalogue metadata. It does not return IDs or row contents.
with report_checks as (
  select count(*) as reports,
    count(*) filter (where domain is null or occurred_at is null or reported_severity is null)
      as missing_legacy_required_fields,
    count(*) filter (where domain not in ('CYBER', 'INFRASTRUCTURE', 'SECURITY', 'EMERGENCY', 'COMMUNICATIONS')
      or reported_severity not between 1 and 5) as unexpected_legacy_values
  from public.reports
), incident_key as (
  select exists (
    select 1
    from pg_catalog.pg_index i
    join pg_catalog.pg_attribute city on city.attrelid = i.indrelid and city.attname = 'city_id' and not city.attisdropped
    join pg_catalog.pg_attribute id on id.attrelid = i.indrelid and id.attname = 'id' and not id.attisdropped
    where i.indrelid = 'public.incidents'::regclass and i.indnkeyatts = 2
      and i.indisunique and i.indimmediate and i.indisready and i.indisvalid
      and i.indpred is null and i.indexprs is null
      and ((i.indkey[0] = city.attnum and i.indkey[1] = id.attnum)
        or (i.indkey[0] = id.attnum and i.indkey[1] = city.attnum))
  ) as supports_same_city_foreign_key
), assigned_tasks as (
  select t.city_id, t.assigned_resource_id, t.status, r.id is null as missing_resource,
    i.id is null as missing_incident, i.status as incident_status, r.available
  from public.tasks t
  left join public.resources r on r.city_id = t.city_id and r.id = t.assigned_resource_id
  left join public.incidents i on i.city_id = t.city_id and i.id = t.incident_id
  where t.assigned_resource_id is not null
), assignment_checks as (
  select count(*) filter (where status <> 'DONE') as active_assignments,
    count(*) filter (where status = 'DONE' and incident_status <> 'RESOLVED') as completed_assignments_on_unresolved_incidents,
    count(*) filter (where missing_resource or missing_incident) as assignments_with_invalid_city_reference,
    count(*) filter (where status <> 'DONE' and available is false) as active_assignments_on_unavailable_resources
  from assigned_tasks
), resource_load as (
  select city_id, assigned_resource_id, count(*) as active_assignments
  from assigned_tasks
  where status <> 'DONE'
  group by city_id, assigned_resource_id
), table_sizes as (
  select jsonb_object_agg(table_name, pg_catalog.pg_total_relation_size(('public.' || table_name)::regclass)) as bytes
  from (values ('reports'), ('incidents'), ('contradictions'), ('timeline'), ('tasks'), ('resources')) t(table_name)
), operational_counts as (
  select (select reports from report_checks) as reports,
    (select count(*) from public.incidents) as incidents,
    (select count(*) from public.contradictions) as contradictions,
    (select count(*) from public.timeline) as timeline,
    (select count(*) from public.tasks) as tasks,
    (select count(*) from public.resources) as resources,
    (select count(*) from public.briefings) as briefings,
    (select count(*) from public.decisions) as decisions
)
select jsonb_build_object(
  '006_legacy_reports', (select to_jsonb(r) from report_checks r),
  '007_incident_key', (select to_jsonb(k) from incident_key k),
  '010_existing_assignments', (select to_jsonb(a) from assignment_checks a),
  '010_resources_with_multiple_active_assignments', (select count(*) from resource_load where active_assignments > 1),
  'operational_row_counts', (select to_jsonb(c) from operational_counts c),
  'tables_total_bytes', (select bytes from table_sizes)
) as migration_preflight;
