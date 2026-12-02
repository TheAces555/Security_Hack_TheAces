-- Read-only catalogue checks. Run separately from migration 013 in the target project's SQL Editor.
with required_helpers(signature, argument_names, returns) as (
  values
    ('public.append_synthetic_exercise_operation(uuid,uuid,uuid,uuid,text,text)', 'p_city,p_actor,p_exercise,p_operation,p_kind,p_key', 'jsonb'),
    ('public.confirm_exercise_recommendation(uuid,uuid,uuid,text,text)', 'p_city,p_actor,p_briefing,p_candidate,p_fingerprint', 'uuid'),
    ('public.save_dynamic_exercise_briefing(uuid,uuid,uuid,integer,jsonb,text)', 'p_city,p_actor,p_exercise,p_revision,p_payload,p_mode', 'uuid'),
    ('public.confirm_dynamic_exercise_recommendation(uuid,uuid,uuid,integer,uuid,text,text)', 'p_city,p_actor,p_exercise,p_revision,p_briefing,p_candidate,p_fingerprint', 'uuid')
), required_tables(name, worker_privileges) as (
  values ('cities', array['SELECT']), ('profiles', array['SELECT']),
    ('synthetic_exercises', array['SELECT','INSERT','UPDATE']),
    ('briefings', array['SELECT','INSERT','UPDATE']), ('decisions', array['SELECT','INSERT'])
), new_objects(name, is_function) as (
  values
    ('public.synthetic_incident_ai_jobs', false),
    ('public.synthetic_incident_ai_jobs_due_idx', false),
    ('public.synthetic_exercises_city_job_key', false),
    ('public.sync_synthetic_incident_ai_job(uuid,uuid,text,integer,timestamptz,text,text,jsonb)', true),
    ('public.claim_synthetic_incident_ai_job()', true),
    ('public.begin_synthetic_incident_ai_dispatch(uuid,uuid,text,uuid,integer,text)', true),
    ('public.finish_synthetic_incident_ai_job(uuid,uuid,text,uuid,integer,text,jsonb,text,boolean)', true),
    ('public.confirm_synthetic_incident_ai_recommendation(uuid,uuid,text,integer,uuid,text,text)', true)
), checks(check_name, passed) as (
  select 'baseline helper ' || h.signature,
    p.oid is not null and not p.prosecdef and not p.proretset
    and array_to_string(p.proargnames, ',') = h.argument_names
    and p.prorettype = pg_catalog.to_regtype(h.returns)
    and pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
    and not pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
    and not pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
  from required_helpers h
  left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(h.signature)
  union all
  select 'baseline RLS and worker privileges on public.' || t.name,
    c.oid is not null and c.relrowsecurity and not exists (
      select 1 from unnest(t.worker_privileges) as v(privilege)
      where not pg_catalog.has_table_privilege('service_role', c.oid, v.privilege)
    )
  from required_tables t
  left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass('public.' || t.name)
  union all
  select 'service_role can run invoker functions under RLS',
    exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role' and rolbypassrls)
  union all
  select 'baseline briefings same-city key',
    exists (
      select 1 from pg_catalog.pg_constraint
      where conrelid = pg_catalog.to_regclass('public.briefings')
        and contype = 'u' and convalidated
        and pg_catalog.pg_get_constraintdef(oid) = 'UNIQUE (city_id, id)'
    )
  union all
  select 'new object absent ' || n.name,
    case when n.is_function then pg_catalog.to_regprocedure(n.name) is null
      else pg_catalog.to_regclass(n.name) is null end
  from new_objects n
)
select check_name, coalesce(passed, false) as passed
from checks
order by passed, check_name;
