-- Read-only schema inventory for CrisisMind. Paste into the existing project's SQL Editor.
-- Reads PostgreSQL catalog metadata only. Migration history is checked separately.
with expected_tables(version, table_name, private_writes) as (
  values ('001–005', 'cities', null), ('001–005', 'profiles', null), ('001–005', 'agencies', null),
    ('001–005', 'agency_api_keys', null), ('001–005', 'agency_city_access', null), ('001–005', 'audit_log', null),
    ('001–005', 'incidents', null), ('001–005', 'reports', null), ('001–005', 'timeline', null),
    ('001–005', 'contradictions', null), ('001–005', 'service_nodes', null),
    ('001–005', 'service_catalog', null), ('001–005', 'tasks', null), ('001–005', 'resources', null),
    ('001–005', 'briefings', null), ('001–005', 'decisions', null),
    ('007', 'report_fusion_revisions', true), ('012', 'synthetic_exercises', false)
), expected_columns(version, table_name, column_name, data_type, required, no_default) as (
  values ('001–005', 'cities', 'city_code', 'text', true, false),
    ('001–005', 'incidents', 'resolved_at', 'timestamp with time zone', false, false),
    ('001–005', 'service_nodes', 'depends_on', 'text[]', true, false),
    ('006', 'reports', 'occurred_at', 'timestamp with time zone', false, false),
    ('006', 'reports', 'reported_severity', 'integer', false, false),
    ('006', 'reports', 'domain', 'text', false, false),
    ('006', 'reports', 'event_type', 'text', false, true),
    ('006', 'reports', 'attack_type', 'text', false, true),
    ('006', 'reports', 'reported_status', 'text', false, true),
    ('006', 'reports', 'reported_source', 'text', false, true),
    ('006', 'reports', 'verification_level', 'text', false, true),
    ('006', 'reports', 'impact_value', 'numeric', false, true),
    ('006', 'reports', 'impact_unit', 'text', false, true),
    ('006', 'incidents', 'risk_score', 'integer', false, true),
    ('007', 'reports', 'observed_at', 'timestamp with time zone', false, true),
    ('007', 'reports', 'impact_basis', 'text', false, true),
    ('007', 'reports', 'external_report_id', 'text', false, true),
    ('007', 'reports', 'external_event_id', 'text', false, true),
    ('007', 'reports', 'related_incident_id', 'uuid', false, true),
    ('007', 'reports', 'fusion_source', 'text', false, true),
    ('007', 'reports', 'submission_digest', 'text', false, true),
    ('007', 'report_fusion_revisions', 'revision', 'bigint', true, false),
    ('008', 'timeline', 'service_key', 'text', false, true),
    ('008', 'timeline', 'observed_service_status', 'text', false, true),
    ('008', 'timeline', 'observed_by', 'uuid', false, true),
    ('010', 'resources', 'available', 'boolean', false, true),
    ('010', 'resources', 'assignment_capacity', 'integer', false, true),
    ('010', 'tasks', 'required_resource_types', 'text[]', false, true),
    ('012', 'synthetic_exercises', 'id', 'uuid', true, false),
    ('012', 'synthetic_exercises', 'city_id', 'uuid', true, true),
    ('012', 'synthetic_exercises', 'created_by', 'uuid', false, true),
    ('012', 'synthetic_exercises', 'catalog_id', 'text', true, true),
    ('012', 'synthetic_exercises', 'revision', 'integer', true, false),
    ('012', 'synthetic_exercises', 'operations', 'jsonb', true, false),
    ('012', 'synthetic_exercises', 'created_at', 'timestamp with time zone', true, false)
), expected_constraints(version, table_name, constraint_name) as (
  values ('006', 'reports', 'reports_event_type_check'), ('006', 'reports', 'reports_reported_status_check'),
    ('006', 'reports', 'reports_reported_source_check'), ('006', 'reports', 'reports_verification_level_check'),
    ('006', 'reports', 'reports_impact_value_check'), ('006', 'reports', 'reports_impact_unit_check'),
    ('006', 'reports', 'reports_event_domain_check'),
    ('006', 'reports', 'reports_attack_type_check'), ('006', 'reports', 'reports_impact_unit_value_check'),
    ('007', 'reports', 'reports_related_incident_fk'), ('007', 'reports', 'reports_external_id_source_check'),
    ('008', 'timeline', 'timeline_service_observation_check'),
    ('010', 'resources', 'resources_assignment_capacity_check'),
    ('010', 'tasks', 'tasks_required_resource_types_check'),
    ('012', 'synthetic_exercises', 'synthetic_exercises_city_id_fkey'),
    ('012', 'synthetic_exercises', 'synthetic_exercises_created_by_fkey'),
    ('012', 'synthetic_exercises', 'synthetic_exercises_catalog_id_check'),
    ('012', 'synthetic_exercises', 'synthetic_exercises_revision_check'),
    ('012', 'synthetic_exercises', 'synthetic_exercises_check')
), expected_indexes(version, table_name, index_name, unique_index) as (
  values ('007', 'reports', 'reports_source_external_report_idx', true),
    ('007', 'reports', 'reports_source_external_event_idx', false),
    ('007', 'reports', 'reports_fusion_start_idx', false),
    ('007', 'reports', 'reports_fusion_receipt_idx', false),
    ('007', 'contradictions', 'contradictions_report_pair_idx', false),
    ('007', 'timeline', 'timeline_report_receipt_idx', false),
    ('008', 'timeline', 'timeline_verified_service_idx', false),
    ('010', 'tasks', 'tasks_active_assignment_idx', false),
    ('012', 'synthetic_exercises', 'synthetic_exercises_city_created_idx', false)
), expected_functions(version, signature, argument_names, return_type) as (
  values ('007', 'get_report_fusion_snapshot(uuid,uuid,integer,integer)', 'p_city,p_report,p_start_minutes,p_receipt_minutes', 'jsonb'),
    ('007', 'commit_report_fusion(uuid,uuid,bigint,uuid,text[],jsonb,integer,timestamptz)',
      'p_city,p_report,p_revision,p_target,p_reasons,p_conflicts,p_new_risk,p_ts', 'jsonb'),
    ('008', 'record_verified_service_observation(uuid,uuid,text,text,uuid,timestamptz)', 'p_city,p_incident,p_service,p_status,p_actor,p_at', 'jsonb'),
    ('008', 'get_incident_criteria_snapshot(uuid,uuid,timestamptz)', 'p_city,p_incident,p_as_of', 'jsonb'),
    ('009', 'get_city_risk_snapshot(uuid,timestamptz)', 'p_city,p_as_of', 'jsonb'),
    ('010', 'enforce_task_resource_assignment()', '', 'trigger'),
    ('010', 'confirm_task_resource(uuid,uuid,uuid,uuid,timestamptz,text)', 'p_city,p_task,p_resource,p_actor,p_at,p_proposal_reason', 'jsonb'),
    ('010', 'get_city_allocation_snapshot(uuid,timestamptz)', 'p_city,p_as_of', 'jsonb'),
    ('011', 'confirm_exercise_recommendation(uuid,uuid,uuid,text,text)', 'p_city,p_actor,p_briefing,p_candidate,p_fingerprint', 'uuid'),
    ('012', 'append_synthetic_exercise_operation(uuid,uuid,uuid,uuid,text,text)', 'p_city,p_actor,p_exercise,p_operation,p_kind,p_key', 'jsonb'),
    ('012', 'save_dynamic_exercise_briefing(uuid,uuid,uuid,integer,jsonb,text)', 'p_city,p_actor,p_exercise,p_revision,p_payload,p_mode', 'uuid'),
    ('012', 'confirm_dynamic_exercise_recommendation(uuid,uuid,uuid,integer,uuid,text,text)',
      'p_city,p_actor,p_exercise,p_revision,p_briefing,p_candidate,p_fingerprint', 'uuid')
), roles as (
  select max(oid) filter (where rolname = 'anon') as anon,
    max(oid) filter (where rolname = 'authenticated') as authenticated,
    max(oid) filter (where rolname = 'service_role') as service_role
  from pg_catalog.pg_roles
), checks(version, item, state) as (
  select e.version, 'table ' || e.table_name,
    case when t.oid is null then 'missing'
      when t.relkind not in ('r', 'p') or not t.relrowsecurity then 'check table type / RLS'
      when e.private_writes is not null and not coalesce(
        pg_catalog.has_table_privilege(r.service_role, t.oid, 'SELECT')
        and pg_catalog.has_table_privilege(r.service_role, t.oid, 'INSERT')
        and pg_catalog.has_table_privilege(r.service_role, t.oid, 'UPDATE')
        and pg_catalog.has_table_privilege(r.service_role, t.oid, 'DELETE') = e.private_writes
        and not pg_catalog.has_table_privilege(r.anon, t.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and not pg_catalog.has_table_privilege(r.authenticated, t.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and not pg_catalog.has_any_column_privilege(r.anon, t.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
        and not pg_catalog.has_any_column_privilege(r.authenticated, t.oid, 'SELECT,INSERT,UPDATE,REFERENCES'), false)
        then 'check table grants'
      else 'ok' end
  from expected_tables e cross join roles r
  left join pg_catalog.pg_class t on t.oid = pg_catalog.to_regclass('public.' || e.table_name)
  union all
  select e.version, 'column ' || e.table_name || '.' || e.column_name,
    case when a.attnum is null then 'missing'
      when pg_catalog.format_type(a.atttypid, a.atttypmod) <> e.data_type then 'check type'
      when a.attnotnull <> e.required then 'check nullability'
      when e.no_default and a.atthasdef then 'check default'
      when not e.no_default and e.table_name in ('report_fusion_revisions', 'synthetic_exercises') and not a.atthasdef
        then 'check missing default'
      else 'ok' end
  from expected_columns e
  left join pg_catalog.pg_attribute a on a.attrelid = pg_catalog.to_regclass('public.' || e.table_name)
    and a.attname = e.column_name and a.attnum > 0 and not a.attisdropped
  union all
  select e.version, 'constraint ' || e.constraint_name,
    case when c.oid is null then 'missing' when not c.convalidated then 'check validation' else 'ok' end
  from expected_constraints e
  left join pg_catalog.pg_constraint c on c.conrelid = pg_catalog.to_regclass('public.' || e.table_name)
    and c.conname = e.constraint_name
  union all
  select e.version, 'index ' || e.index_name,
    case when i.indexrelid is null then 'missing'
      when not (i.indisready and i.indisvalid) or i.indisunique <> e.unique_index then 'check index'
      else 'ok' end
  from expected_indexes e
  left join pg_catalog.pg_index i on i.indrelid = pg_catalog.to_regclass('public.' || e.table_name)
    and i.indexrelid = pg_catalog.to_regclass('public.' || e.index_name)
  union all
  select e.version, 'function ' || e.signature,
    case when p.oid is null then 'missing'
      when coalesce(array_to_string(p.proargnames, ','), '') <> e.argument_names then 'check argument names'
      when p.proretset or p.prorettype <> pg_catalog.to_regtype(e.return_type) then 'check return type'
      when p.prosecdef then 'check SECURITY DEFINER'
      when not coalesce(pg_catalog.has_function_privilege(r.service_role, p.oid, 'EXECUTE')
        and not pg_catalog.has_function_privilege(r.anon, p.oid, 'EXECUTE')
        and not pg_catalog.has_function_privilege(r.authenticated, p.oid, 'EXECUTE'), false) then 'check execution grants'
      else 'ok' end
  from expected_functions e cross join roles r
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure('public.' || e.signature)
  union all
  select '010', 'trigger tasks.tasks_enforce_resource',
    case when t.oid is null then 'missing'
      when t.tgenabled not in ('O', 'A') or t.tgfoid is distinct from pg_catalog.to_regprocedure('public.enforce_task_resource_assignment()')::oid
        then 'check trigger configuration'
      else 'ok' end
  from (values ('tasks_enforce_resource')) e(trigger_name)
  left join pg_catalog.pg_trigger t on t.tgrelid = pg_catalog.to_regclass('public.tasks')
    and t.tgname = e.trigger_name and not t.tgisinternal
)
select version as migration,
  count(*) filter (where state = 'ok') as ok_checks,
  count(*) filter (where state = 'missing') as missing_checks,
  count(*) filter (where state not in ('ok', 'missing')) as other_differences,
  coalesce(jsonb_object_agg(item, state order by item) filter (where state <> 'ok'), '{}'::jsonb) as details,
  current_setting('server_version') as postgres_version,
  pg_catalog.to_regclass('supabase_migrations.schema_migrations') is not null as has_cli_history
from checks
group by version
order by version;
