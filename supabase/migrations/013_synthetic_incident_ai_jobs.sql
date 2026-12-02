begin;
set local lock_timeout = '5s';

-- Fail closed if the installed review helpers or their tenant boundary differ from the expected baseline.
do $$
declare
  helper oid;
  protected_table text;
begin
  foreach protected_table in array array['cities', 'profiles', 'synthetic_exercises', 'briefings', 'decisions'] loop
    if not exists (select 1 from pg_catalog.pg_class
        where oid = pg_catalog.to_regclass('public.' || protected_table) and relrowsecurity) then
      raise exception '013 requires RLS on public.%', protected_table;
    end if;
  end loop;
  foreach helper in array array[
    pg_catalog.to_regprocedure('public.append_synthetic_exercise_operation(uuid,uuid,uuid,uuid,text,text)')::oid,
    pg_catalog.to_regprocedure('public.confirm_exercise_recommendation(uuid,uuid,uuid,text,text)')::oid,
    pg_catalog.to_regprocedure('public.save_dynamic_exercise_briefing(uuid,uuid,uuid,integer,jsonb,text)')::oid,
    pg_catalog.to_regprocedure('public.confirm_dynamic_exercise_recommendation(uuid,uuid,uuid,integer,uuid,text,text)')::oid
  ] loop
    if helper is null then raise exception '013 requires the existing 011 and 012 helpers'; end if;
    if not pg_catalog.has_function_privilege('service_role', helper, 'EXECUTE')
        or pg_catalog.has_function_privilege('anon', helper, 'EXECUTE')
        or pg_catalog.has_function_privilege('authenticated', helper, 'EXECUTE') then
      raise exception '013 requires a server-only RPC: %', helper::regprocedure;
    end if;
  end loop;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role' and rolbypassrls) then
    raise exception '013 requires the Supabase service_role with BYPASSRLS';
  end if;
end;
$$;

-- id is already a primary key. This index supplies the same-city target for the queue FK.
create unique index synthetic_exercises_city_job_key on public.synthetic_exercises(city_id, id);

create table public.synthetic_incident_ai_jobs (
  exercise_id uuid not null,
  city_id uuid not null references public.cities(id) on delete cascade,
  event_id text not null check (event_id ~ '^E-R[1-9][0-9]?$'),
  source_revision integer not null,
  source_as_of timestamptz not null,
  incident_status text not null check (incident_status in ('OPEN', 'IN_TREATMENT', 'CONTAINED', 'RESOLVED')),
  desired_fingerprint text not null,
  desired_signal jsonb not null,
  completed_fingerprint text,
  completed_signal jsonb,
  latest_briefing_id uuid,
  last_attempt_at timestamptz,
  run_after timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  failures integer not null default 0,
  last_failed boolean not null default false,
  primary key (exercise_id, event_id),
  foreign key (city_id, exercise_id) references public.synthetic_exercises(city_id, id) on delete cascade,
  foreign key (city_id, latest_briefing_id) references public.briefings(city_id, id) on delete set null (latest_briefing_id),
  check ((lease_token is null) = (lease_until is null))
);
create index synthetic_incident_ai_jobs_due_idx on public.synthetic_incident_ai_jobs(run_after)
  where incident_status <> 'RESOLVED';
alter table public.synthetic_incident_ai_jobs enable row level security;
revoke all on public.synthetic_incident_ai_jobs from public, anon, authenticated, service_role;
grant select, insert, update on public.synthetic_incident_ai_jobs to service_role;

-- Keep the original role checks and append rules. Additional kinds contain only catalogue keys.
create or replace function public.append_synthetic_exercise_operation(
  p_city uuid, p_actor uuid, p_exercise uuid, p_operation uuid, p_kind text, p_key text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  exercise public.synthetic_exercises;
  operation jsonb;
begin
  if not exists (select 1 from public.profiles where city_id = p_city and user_id = p_actor
      and (role in ('city_commander', 'admin') or (role = 'city_operator' and p_kind = 'report'))) then
    raise exception 'EXERCISE_FORBIDDEN';
  end if;
  select * into exercise from public.synthetic_exercises where city_id = p_city and id = p_exercise for update;
  if not found then raise exception 'EXERCISE_NOT_FOUND'; end if;
  if p_operation is null or not coalesce(
    (p_kind = 'report' and p_key in ('power-down', 'power-followup', 'water-pressure', 'transport-unknown'))
    or (p_kind = 'resource' and p_key in ('field-busy', 'field-free', 'technician-free', 'technician-unknown'))
    or (p_kind = 'status' and p_key ~ '^E-R([1-9]|1[0-6]):(OPEN|IN_TREATMENT|CONTAINED|RESOLVED)$')
    or (p_kind = 'verification' and p_key ~ '^E-R([1-9]|1[0-6]):exercise_(power|water|hub|comms):(DOWN|DEGRADED|OK)$'), false
  ) then
    raise exception 'EXERCISE_INVALID_OPERATION';
  end if;
  operation := jsonb_build_object('id', p_operation, 'kind', p_kind, 'key', p_key);
  if exists (select 1 from jsonb_array_elements(exercise.operations) item where item->>'id' = p_operation::text) then
    if not exercise.operations @> jsonb_build_array(operation) then raise exception 'EXERCISE_OPERATION_CONFLICT'; end if;
  else
    if exercise.revision >= 16 then raise exception 'EXERCISE_FULL'; end if;
    if p_key = 'power-followup' and not exercise.operations @> '[{"kind":"report","key":"power-down"}]'::jsonb then
      raise exception 'EXERCISE_PREREQUISITE';
    end if;
    update public.synthetic_exercises
      set operations = operations || jsonb_build_array(operation), revision = revision + 1
      where city_id = p_city and id = p_exercise returning * into exercise;
  end if;
  return jsonb_build_object('id', exercise.id, 'catalog_id', exercise.catalog_id,
    'operations', exercise.operations, 'revision', exercise.revision);
end;
$$;

create function public.sync_synthetic_incident_ai_job(
  p_city uuid, p_exercise uuid, p_event text, p_revision integer, p_as_of timestamptz, p_status text, p_fingerprint text, p_signal jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.synthetic_exercises where city_id = p_city and id = p_exercise and revision = p_revision for share;
  if not found then return; end if;
  insert into public.synthetic_incident_ai_jobs
    (exercise_id, city_id, event_id, source_revision, source_as_of, incident_status, desired_fingerprint, desired_signal)
    values (p_exercise, p_city, p_event, p_revision, p_as_of, p_status, p_fingerprint, p_signal)
  on conflict (exercise_id, event_id) do update set
    source_revision = excluded.source_revision, source_as_of = excluded.source_as_of, incident_status = excluded.incident_status,
    desired_fingerprint = excluded.desired_fingerprint, desired_signal = excluded.desired_signal
  where (synthetic_incident_ai_jobs.source_revision, synthetic_incident_ai_jobs.source_as_of) <= (p_revision, p_as_of) and
    (synthetic_incident_ai_jobs.source_revision, synthetic_incident_ai_jobs.incident_status, synthetic_incident_ai_jobs.desired_fingerprint)
    is distinct from (p_revision, p_status, p_fingerprint);
end;
$$;

create function public.claim_synthetic_incident_ai_job() returns jsonb language plpgsql set search_path = '' as $$
declare
  job public.synthetic_incident_ai_jobs;
  started timestamptz := clock_timestamp();
begin
  select j.* into job from public.synthetic_incident_ai_jobs j
    join public.synthetic_exercises e on e.id = j.exercise_id and e.city_id = j.city_id and e.revision = j.source_revision
    where j.incident_status <> 'RESOLVED' and (j.completed_fingerprint is distinct from j.desired_fingerprint or j.latest_briefing_id is null)
      and j.run_after <= started and (j.lease_until is null or j.lease_until <= started)
      and (j.last_attempt_at is null or j.last_attempt_at <= started - interval '60 seconds')
    order by j.run_after, j.exercise_id, j.event_id limit 1 for update of j skip locked;
  if not found then return null; end if;
  update public.synthetic_incident_ai_jobs set last_attempt_at = started,
    lease_token = gen_random_uuid(), lease_until = started + interval '4 minutes'
    where exercise_id = job.exercise_id and event_id = job.event_id returning * into job;
  return to_jsonb(job);
end;
$$;

-- Recheck after loading the snapshot and start the cooldown at dispatch time.
create function public.begin_synthetic_incident_ai_dispatch(
  p_city uuid, p_exercise uuid, p_event text, p_token uuid, p_revision integer, p_fingerprint text
) returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.synthetic_exercises where city_id = p_city and id = p_exercise and revision = p_revision for share;
  if not found then return false; end if;
  update public.synthetic_incident_ai_jobs set last_attempt_at = clock_timestamp(), lease_until = clock_timestamp() + interval '4 minutes'
    where city_id = p_city and exercise_id = p_exercise and event_id = p_event and lease_token = p_token
      and lease_until > clock_timestamp() and source_revision = p_revision and desired_fingerprint = p_fingerprint
      and incident_status <> 'RESOLVED';
  return found;
end;
$$;

create function public.finish_synthetic_incident_ai_job(
  p_city uuid, p_exercise uuid, p_event text, p_token uuid, p_revision integer, p_fingerprint text, p_payload jsonb, p_mode text, p_failed boolean
) returns boolean language plpgsql set search_path = '' as $$
declare
  job public.synthetic_incident_ai_jobs;
  revision_now integer;
  briefing uuid;
  finished timestamptz;
begin
  select revision into revision_now from public.synthetic_exercises where city_id = p_city and id = p_exercise for update;
  if not found then return false; end if;
  select * into job from public.synthetic_incident_ai_jobs
    where city_id = p_city and exercise_id = p_exercise and event_id = p_event for update;
  finished := clock_timestamp();
  if not found or p_token is null or job.lease_token is distinct from p_token or job.lease_until <= finished then return false; end if;
  if p_failed and revision_now = p_revision and job.desired_fingerprint = p_fingerprint and job.incident_status <> 'RESOLVED' then
    update public.synthetic_incident_ai_jobs set lease_token = null, lease_until = null,
      failures = least(failures + 1, 5), last_failed = true,
      run_after = finished + make_interval(secs => least(300, 60 * (failures + 1)))
      where exercise_id = p_exercise and event_id = p_event;
    return false;
  end if;
  if revision_now is distinct from p_revision or job.desired_fingerprint is distinct from p_fingerprint
      or job.incident_status = 'RESOLVED' or p_payload is null then
    update public.synthetic_incident_ai_jobs set lease_token = null, lease_until = null
      where exercise_id = p_exercise and event_id = p_event;
    return false;
  end if;
  if p_payload->'exerciseAi'->>'exerciseId' is distinct from p_exercise::text
      or p_payload->'exerciseAi'->>'eventId' is distinct from p_event
      or p_payload->'exerciseAi'->>'eventFingerprint' is distinct from p_fingerprint
      or p_payload->'exerciseAi'->'revision' is distinct from to_jsonb(p_revision)
      or p_payload->'exerciseAi'->'executionAllowed' is distinct from 'false'::jsonb then
    raise exception 'EXERCISE_INVALID_BRIEFING';
  end if;
  insert into public.briefings(city_id, payload, generated_by)
    values (p_city, p_payload, p_mode) returning id into briefing;
  update public.synthetic_incident_ai_jobs set lease_token = null, lease_until = null, failures = 0, last_failed = false,
    run_after = finished, latest_briefing_id = briefing, completed_fingerprint = p_fingerprint, completed_signal = desired_signal
    where exercise_id = p_exercise and event_id = p_event;
  return true;
end;
$$;

create function public.confirm_synthetic_incident_ai_recommendation(
  p_city uuid, p_actor uuid, p_exercise uuid, p_event text, p_revision integer, p_briefing uuid, p_candidate text, p_event_fingerprint text
) returns uuid language plpgsql set search_path = '' as $$
declare
  current_revision integer;
  job public.synthetic_incident_ai_jobs;
  fingerprint text;
begin
  select revision into current_revision from public.synthetic_exercises where city_id = p_city and id = p_exercise for update;
  if not found then raise exception 'EXERCISE_REVIEW_NOT_FOUND'; end if;
  select * into job from public.synthetic_incident_ai_jobs
    where city_id = p_city and exercise_id = p_exercise and event_id = p_event for share;
  if not found then raise exception 'EXERCISE_REVIEW_NOT_FOUND'; end if;
  if current_revision is distinct from p_revision or job.incident_status = 'RESOLVED'
      or job.latest_briefing_id is distinct from p_briefing or job.completed_fingerprint is distinct from p_event_fingerprint
      or job.desired_fingerprint is distinct from p_event_fingerprint then raise exception 'EXERCISE_REVIEW_STALE';
  end if;
  select payload->'exerciseAi'->>'inputFingerprint' into fingerprint from public.briefings
    where city_id = p_city and id = p_briefing;
  return public.confirm_exercise_recommendation(p_city, p_actor, p_briefing, p_candidate, fingerprint);
end;
$$;

revoke all on function public.sync_synthetic_incident_ai_job(uuid, uuid, text, integer, timestamptz, text, text, jsonb),
  public.claim_synthetic_incident_ai_job(),
  public.begin_synthetic_incident_ai_dispatch(uuid, uuid, text, uuid, integer, text),
  public.finish_synthetic_incident_ai_job(uuid, uuid, text, uuid, integer, text, jsonb, text, boolean),
  public.confirm_synthetic_incident_ai_recommendation(uuid, uuid, uuid, text, integer, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.sync_synthetic_incident_ai_job(uuid, uuid, text, integer, timestamptz, text, text, jsonb),
  public.claim_synthetic_incident_ai_job(),
  public.begin_synthetic_incident_ai_dispatch(uuid, uuid, text, uuid, integer, text),
  public.finish_synthetic_incident_ai_job(uuid, uuid, text, uuid, integer, text, jsonb, text, boolean),
  public.confirm_synthetic_incident_ai_recommendation(uuid, uuid, uuid, text, integer, uuid, text, text)
  to service_role;

commit;
