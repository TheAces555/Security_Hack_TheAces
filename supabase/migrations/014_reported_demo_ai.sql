begin;
set local lock_timeout = '5s';

-- Existing records keep the default scope. Only the server may classify a new manual report.
alter table public.incidents add column reported_ai_demo boolean not null default false;
alter table public.reports add column reported_ai_demo boolean not null default false,
  add constraint reports_demo_manual check (not reported_ai_demo or (source_channel = 'MANUAL' and agency_id is null));
create unique index incidents_reported_demo_scope_key on public.incidents(city_id, id, reported_ai_demo);
alter table public.reports add constraint reports_linked_demo_scope
  foreign key (city_id, incident_id, reported_ai_demo) references public.incidents(city_id, id, reported_ai_demo);
alter table public.reports add constraint reports_related_demo_scope
  foreign key (city_id, related_incident_id, reported_ai_demo) references public.incidents(city_id, id, reported_ai_demo);
create index incidents_reported_demo_idx on public.incidents(city_id, id) where reported_ai_demo;

create function public.keep_reported_demo_scope() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.reported_ai_demo is distinct from new.reported_ai_demo then
    raise exception 'REPORT_SCOPE_IMMUTABLE';
  end if;
  return new;
end;
$$;
revoke all on function public.keep_reported_demo_scope() from public, anon, authenticated;
create trigger reports_keep_demo_scope before update of reported_ai_demo on public.reports
  for each row execute function public.keep_reported_demo_scope();
create trigger incidents_keep_demo_scope before update of reported_ai_demo on public.incidents
  for each row execute function public.keep_reported_demo_scope();

-- Preserve the original Fusion API and permissions. Candidate selection and commits respect provenance.
-- One statement reads a coherent revision, input report and candidate set. TypeScript evaluates it.
create or replace function public.get_report_fusion_snapshot(p_city uuid, p_report uuid, p_start_minutes int, p_receipt_minutes int)
returns jsonb language sql stable set search_path = '' as $$
  with input as (
    select * from public.reports where city_id = p_city and id = p_report
  ), candidate_ids as (
    select distinct r.incident_id as id
    from input i join public.reports r on r.city_id = i.city_id and r.reported_ai_demo = i.reported_ai_demo
    where i.incident_id is null and r.incident_id is not null and not r.is_duplicate and r.id <> i.id
      and (
        (r.occurred_at between i.occurred_at - make_interval(mins => p_start_minutes)
                           and i.occurred_at + make_interval(mins => p_start_minutes))
        or ((r.occurred_at is null or i.occurred_at is null)
          and r.created_at between i.created_at - make_interval(mins => p_receipt_minutes)
                               and i.created_at + make_interval(mins => p_receipt_minutes))
        or (r.fusion_source = i.fusion_source and r.external_event_id = i.external_event_id)
      )
    union
    select i.related_incident_id from input i where i.incident_id is null and i.related_incident_id is not null
  ), candidates as (
    select i.id, i.city_id from public.incidents i join candidate_ids x on x.id = i.id
      join input origin on origin.reported_ai_demo = i.reported_ai_demo where i.city_id = p_city
  )
  select jsonb_build_object(
    'report', (select to_jsonb(i) from input i),
    'revision', coalesce((select r.revision from public.report_fusion_revisions r where r.city_id = p_city), 0),
    'incidents', coalesce((select jsonb_agg(to_jsonb(i)) from candidates i), '[]'::jsonb),
    'peers', coalesce((select jsonb_agg(to_jsonb(r)) from public.reports r join candidates i on i.id = r.incident_id
      where r.city_id = p_city and not r.is_duplicate), '[]'::jsonb)
  );
$$;

-- Serialize mutations only for the affected city. A stale decision is discarded and recomputed.
create or replace function public.commit_report_fusion(
  p_city uuid, p_report uuid, p_revision bigint, p_target uuid, p_reasons text[],
  p_conflicts jsonb, p_new_risk int, p_ts timestamptz
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  current_revision bigint;
  source_report public.reports;
  target public.incidents;
  was_created boolean := false;
  new_domains text[] := '{}';
begin
  insert into public.report_fusion_revisions (city_id) values (p_city) on conflict do nothing;
  select revision into current_revision from public.report_fusion_revisions where city_id = p_city for update;
  select * into source_report from public.reports where id = p_report and city_id = p_city for update;
  if not found then return jsonb_build_object('outcome', 'missing'); end if;
  if source_report.incident_id is not null then return jsonb_build_object('outcome', 'already_linked'); end if;
  if current_revision <> p_revision then return jsonb_build_object('outcome', 'stale'); end if;

  if p_target is null then
    insert into public.incidents (city_id, title_he, domains, affected_service_keys, correlation_reasons, risk_score, risk_breakdown, reported_ai_demo)
    values (p_city, source_report.title_he, array_remove(array[source_report.domain], null), source_report.affected_asset_keys,
      p_reasons, p_new_risk, jsonb_build_object('note_he', case when p_new_risk is null
        then 'חסרה חומרה מדווחת לחישוב הציון הזמני' else 'ציון זמני לפי החומרה המדווחת בלבד' end), source_report.reported_ai_demo)
    returning * into target;
    was_created := true;
    insert into public.timeline (city_id, incident_id, kind, text_he, ref_id, ts)
      values (p_city, target.id, 'INCIDENT', 'נפתח אירוע: ' || target.title_he, target.id, p_ts);
  else
    select * into target from public.incidents where city_id = p_city and id = p_target and reported_ai_demo = source_report.reported_ai_demo for update;
    if not found then return jsonb_build_object('outcome', 'stale'); end if;
    if source_report.domain is not null and not (source_report.domain = any(target.domains)) then
      new_domains := array[source_report.domain];
    end if;
    update public.incidents set
      domains = target.domains || new_domains,
      affected_service_keys = array(select distinct key from unnest(target.affected_service_keys || source_report.affected_asset_keys) as key order by key),
      correlation_reasons = array(select distinct reason from unnest(target.correlation_reasons || p_reasons) as reason order by reason)
    where city_id = p_city and id = target.id returning * into target;
  end if;

  update public.reports set incident_id = target.id where city_id = p_city and id = p_report;

  -- A report registered before this migration may already have a receipt in the append-only log.
  insert into public.timeline (city_id, incident_id, kind, text_he, ref_id, ts)
    select p_city, target.id, 'REPORT', 'התקבל דיווח: ' || source_report.title_he, p_report, p_ts
    where not exists (select 1 from public.timeline where city_id = p_city and kind = 'REPORT' and ref_id = p_report);

  insert into public.contradictions (city_id, incident_id, report_a, report_b, claim_key, description_he)
    select distinct p_city, target.id, least(p_report, peer.id), greatest(p_report, peer.id), c.claim_key, c.description_he
    from jsonb_to_recordset(p_conflicts) as c(peer_id uuid, claim_key text, description_he text)
    join public.reports peer on peer.city_id = p_city and peer.id = c.peer_id and peer.incident_id = target.id
    where peer.id <> p_report and not peer.is_duplicate and not exists (
      select 1 from public.contradictions previous
      where previous.city_id = p_city and previous.incident_id = target.id and previous.claim_key = c.claim_key
        and least(previous.report_a, previous.report_b) = least(p_report, peer.id)
        and greatest(previous.report_a, previous.report_b) = greatest(p_report, peer.id)
    );

  update public.report_fusion_revisions set revision = current_revision + 1 where city_id = p_city;
  return jsonb_build_object('outcome', 'linked', 'incident', to_jsonb(target), 'created', was_created, 'newDomains', new_domains);
end;
$$;

-- Only the city scope approved in the runtime is requested by the worker. No operational incident rows enter this snapshot.
create function public.get_reported_demo_ai_snapshot(p_city uuid)
returns jsonb language sql stable set search_path = '' as $$
  with eligible as materialized (
    select i.* from public.incidents i where i.city_id = p_city and i.reported_ai_demo
      and exists (select 1 from public.reports r where r.city_id = i.city_id and r.incident_id = i.id and r.reported_ai_demo and not r.is_duplicate)
  ), snapshot as (
    select jsonb_build_object(
      'incidents', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from eligible i), '[]'::jsonb),
      'reports', coalesce((select jsonb_agg(to_jsonb(r) - 'seen_by_city' order by r.id)
        from public.reports r join eligible i on r.city_id = i.city_id and r.incident_id = i.id where r.reported_ai_demo and not r.is_duplicate), '[]'::jsonb),
      'contradictions', coalesce((select jsonb_agg(to_jsonb(c) order by c.id)
        from public.contradictions c join eligible i on c.city_id = i.city_id and c.incident_id = i.id), '[]'::jsonb),
      'observations', coalesce((select jsonb_agg(jsonb_build_object(
          'id',t.id,'city_id',t.city_id,'incident_id',t.incident_id,'service_key',t.service_key,
          'observed_service_status',t.observed_service_status,'ts',t.ts,'created_at',t.created_at) order by t.id)
        from public.timeline t join eligible i on t.city_id = i.city_id and t.incident_id = i.id where t.observed_by is not null), '[]'::jsonb),
      'tasks', coalesce((select jsonb_agg(to_jsonb(t) order by t.id)
        from public.tasks t join eligible i on t.city_id = i.city_id and t.incident_id = i.id), '[]'::jsonb),
      'nodes', coalesce((select jsonb_agg(to_jsonb(n) - 'lat' - 'lng' - 'updated_at' order by n.key)
        from public.service_nodes n where n.city_id = p_city), '[]'::jsonb),
      'catalogueKeys', coalesce((select jsonb_agg(c.key order by c.key) from public.service_catalog c), '[]'::jsonb),
      'resources', coalesce((select jsonb_agg(to_jsonb(r) - 'lat' - 'lng' order by r.id)
        from public.resources r where r.city_id = p_city), '[]'::jsonb)
    ) as data
  )
  select data || jsonb_build_object('token', md5(data::text)) from snapshot;
$$;

create table public.reported_demo_ai_jobs (
  city_id uuid not null,
  incident_id uuid not null,
  demo_only boolean generated always as (true) stored,
  source_as_of timestamptz not null,
  source_token text not null,
  desired_fingerprint text not null,
  completed_fingerprint text,
  completed_signal jsonb,
  latest_briefing_id uuid,
  run_after timestamptz not null default now(),
  last_attempt_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  dispatched boolean not null default false,
  failures integer not null default 0,
  primary key (city_id, incident_id),
  foreign key (city_id, incident_id, demo_only) references public.incidents(city_id, id, reported_ai_demo) on delete cascade,
  foreign key (city_id, latest_briefing_id) references public.briefings(city_id, id) on delete set null (latest_briefing_id),
  check ((lease_token is null) = (lease_until is null))
);
create index reported_demo_ai_due_idx on public.reported_demo_ai_jobs(run_after);
alter table public.reported_demo_ai_jobs enable row level security;
revoke all on public.reported_demo_ai_jobs from public, anon, authenticated, service_role;
grant select, insert, update on public.reported_demo_ai_jobs to service_role;

create function public.sync_reported_demo_ai_job(p_city uuid, p_incident uuid, p_as_of timestamptz, p_token text, p_fingerprint text)
returns void language sql set search_path = '' as $$
  insert into public.reported_demo_ai_jobs (city_id, incident_id, source_as_of, source_token, desired_fingerprint)
  select p_city, p_incident, p_as_of, p_token, p_fingerprint from public.incidents i
    where i.city_id = p_city and i.id = p_incident and i.reported_ai_demo and i.status <> 'RESOLVED'
      and exists (select 1 from public.reports r where r.city_id = i.city_id and r.incident_id = i.id and r.reported_ai_demo and not r.is_duplicate)
  on conflict (city_id, incident_id) do update set
    source_as_of = excluded.source_as_of, source_token = excluded.source_token, desired_fingerprint = excluded.desired_fingerprint
  where reported_demo_ai_jobs.source_as_of <= excluded.source_as_of and
    (reported_demo_ai_jobs.source_token, reported_demo_ai_jobs.desired_fingerprint) is distinct from (excluded.source_token, excluded.desired_fingerprint);
$$;

create function public.claim_reported_demo_ai_job(p_cities uuid[]) returns jsonb language plpgsql set search_path = '' as $$
declare
  job public.reported_demo_ai_jobs;
  started timestamptz := clock_timestamp();
begin
  select j.* into job from public.reported_demo_ai_jobs j
    join public.incidents i on i.city_id = j.city_id and i.id = j.incident_id
    where j.city_id = any(p_cities) and i.reported_ai_demo and i.status <> 'RESOLVED'
      and exists (select 1 from public.reports r where r.city_id = i.city_id and r.incident_id = i.id and r.reported_ai_demo and not r.is_duplicate)
      and (j.completed_fingerprint is distinct from j.desired_fingerprint or j.latest_briefing_id is null)
      and j.run_after <= started and (j.lease_until is null or j.lease_until <= started)
      and (j.last_attempt_at is null or j.last_attempt_at <= started - interval '60 seconds')
    order by j.run_after, j.incident_id limit 1 for update of j skip locked;
  if not found then return null; end if;
  update public.reported_demo_ai_jobs set lease_token = gen_random_uuid(), lease_until = started + interval '4 minutes',
    last_attempt_at = started, dispatched = false
    where city_id = job.city_id and incident_id = job.incident_id returning * into job;
  return to_jsonb(job);
end;
$$;

create function public.begin_reported_demo_ai_dispatch(p_city uuid, p_incident uuid, p_lease uuid, p_token text, p_fingerprint text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.reported_demo_ai_jobs j
    set last_attempt_at = clock_timestamp(), lease_until = clock_timestamp() + interval '4 minutes', dispatched = true
    where j.city_id = p_city and j.incident_id = p_incident and j.lease_token = p_lease and j.lease_until > clock_timestamp() and not j.dispatched
      and j.source_token = p_token and j.desired_fingerprint = p_fingerprint and j.source_token = public.get_reported_demo_ai_snapshot(p_city)->>'token'
      and exists (select 1 from public.incidents i where i.city_id = p_city and i.id = p_incident and i.reported_ai_demo and i.status <> 'RESOLVED');
  return found;
end;
$$;

create function public.finish_reported_demo_ai_job(p_city uuid, p_incident uuid, p_lease uuid, p_token text, p_fingerprint text,
  p_payload jsonb, p_mode text, p_signal jsonb, p_failed boolean) returns boolean language plpgsql set search_path = '' as $$
declare
  job public.reported_demo_ai_jobs;
  finished timestamptz;
  result_id uuid;
  incident_state text;
begin
  -- Same lock order as review, so the incident cannot close while an approval or result is being recorded.
  select status into incident_state from public.incidents where city_id = p_city and id = p_incident and reported_ai_demo for share;
  if not found then return false; end if;
  select * into job from public.reported_demo_ai_jobs where city_id = p_city and incident_id = p_incident for update;
  finished := clock_timestamp();
  if not found or p_lease is null or job.lease_token is distinct from p_lease or job.lease_until <= finished then return false; end if;
  if incident_state <> 'RESOLVED' and job.source_token = p_token and job.desired_fingerprint = p_fingerprint
      and p_token = public.get_reported_demo_ai_snapshot(p_city)->>'token' then
    if p_failed then
      update public.reported_demo_ai_jobs set failures = least(failures + 1, 5),
        run_after = finished + make_interval(secs => least(300, 60 * (failures + 1)))
      where city_id = p_city and incident_id = p_incident;
    elsif p_payload is not null and job.dispatched then
      if p_payload->'exerciseAi'->>'scenarioId' is distinct from 'SYN-REPORTED-DEMO-V1'
          or p_payload->'exerciseAi'->>'modelEventId' is null
          or p_payload->'exerciseAi'->>'eventId' is distinct from p_incident::text
          or p_payload->'exerciseAi'->>'eventFingerprint' is distinct from p_fingerprint
          or p_payload->'exerciseAi'->'humanReviewRequired' is distinct from 'true'::jsonb
          or p_payload->'exerciseAi'->'executionAllowed' is distinct from 'false'::jsonb then
        raise exception 'EXERCISE_INVALID_BRIEFING';
      end if;
      insert into public.briefings(city_id, payload, generated_by) values (p_city, p_payload, p_mode) returning id into result_id;
      update public.reported_demo_ai_jobs set failures = 0, run_after = finished, latest_briefing_id = result_id,
        completed_fingerprint = p_fingerprint, completed_signal = p_signal where city_id = p_city and incident_id = p_incident;
    end if;
  end if;
  update public.reported_demo_ai_jobs set lease_token = null, lease_until = null, dispatched = false
    where city_id = p_city and incident_id = p_incident;
  return result_id is not null;
end;
$$;

create function public.confirm_reported_demo_ai_recommendation(p_city uuid, p_actor uuid, p_incident uuid,
  p_briefing uuid, p_candidate text, p_token text, p_fingerprint text) returns uuid language plpgsql set search_path = '' as $$
declare
  job public.reported_demo_ai_jobs;
  fingerprint text;
begin
  perform 1 from public.incidents where city_id = p_city and id = p_incident and reported_ai_demo and status <> 'RESOLVED' for share;
  if not found then raise exception 'EXERCISE_REVIEW_STALE'; end if;
  select * into job from public.reported_demo_ai_jobs where city_id = p_city and incident_id = p_incident for share;
  if not found or job.latest_briefing_id is distinct from p_briefing or job.desired_fingerprint is distinct from p_fingerprint
      or job.completed_fingerprint is distinct from p_fingerprint or p_token is distinct from public.get_reported_demo_ai_snapshot(p_city)->>'token' then
    raise exception 'EXERCISE_REVIEW_STALE';
  end if;
  select payload->'exerciseAi'->>'inputFingerprint' into fingerprint from public.briefings where city_id = p_city and id = p_briefing
    and payload->'exerciseAi'->>'scenarioId' = 'SYN-REPORTED-DEMO-V1' and payload->'exerciseAi'->>'eventId' = p_incident::text;
  return public.confirm_exercise_recommendation(p_city, p_actor, p_briefing, p_candidate, fingerprint);
end;
$$;

revoke all on function public.get_reported_demo_ai_snapshot(uuid),
  public.sync_reported_demo_ai_job(uuid,uuid,timestamptz,text,text), public.claim_reported_demo_ai_job(uuid[]),
  public.begin_reported_demo_ai_dispatch(uuid,uuid,uuid,text,text), public.finish_reported_demo_ai_job(uuid,uuid,uuid,text,text,jsonb,text,jsonb,boolean),
  public.confirm_reported_demo_ai_recommendation(uuid,uuid,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.get_reported_demo_ai_snapshot(uuid),
  public.sync_reported_demo_ai_job(uuid,uuid,timestamptz,text,text), public.claim_reported_demo_ai_job(uuid[]),
  public.begin_reported_demo_ai_dispatch(uuid,uuid,uuid,text,text), public.finish_reported_demo_ai_job(uuid,uuid,uuid,text,text,jsonb,text,jsonb,boolean),
  public.confirm_reported_demo_ai_recommendation(uuid,uuid,uuid,uuid,text,text,text) to service_role;

commit;
