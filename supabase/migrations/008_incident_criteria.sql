begin;

-- The existing timeline can record an incident-scoped service check with verifiable provenance.
alter table public.timeline
  add column service_key text,
  add column observed_service_status text,
  add column observed_by uuid,
  add constraint timeline_service_observation_check check (
    (service_key is null and observed_service_status is null and observed_by is null)
    or (service_key is not null and service_key ~ '^[a-z0-9_]+$'
      and observed_service_status is not null and observed_service_status in ('OK', 'DEGRADED', 'DOWN', 'AT_RISK', 'RECOVERING')
      and observed_by is not null and kind in ('ALERT', 'RECOVERY'))
  );

create index timeline_verified_service_idx on public.timeline (city_id, incident_id, ts) where observed_by is not null;

-- Store the status change and its explicit verification evidence in the same transaction.
create function public.record_verified_service_observation(
  p_city uuid, p_incident uuid, p_service text, p_status text, p_actor uuid, p_at timestamptz
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  service_row public.service_nodes%rowtype;
begin
  if not exists (select 1 from public.profiles where user_id = p_actor and city_id = p_city and role in ('city_commander', 'admin')) then
    raise exception 'Incident service verification requires city command authority' using errcode = '42501';
  end if;
  if not exists (select 1 from public.incidents where id = p_incident and city_id = p_city) then return null; end if;

  update public.service_nodes set status = p_status where city_id = p_city and key = p_service returning * into service_row;
  if not found then return null; end if;

  insert into public.timeline (city_id, incident_id, ts, kind, text_he, ref_id, service_key, observed_service_status, observed_by)
  values (p_city, p_incident, p_at, case when p_status in ('OK', 'RECOVERING') then 'RECOVERY' else 'ALERT' end,
    'אומת מצב השירות: ' || service_row.name_he || ' · ' || case p_status
      when 'OK' then 'תקין' when 'DOWN' then 'מושבת' when 'DEGRADED' then 'פגוע חלקית'
      when 'RECOVERING' then 'בהתאוששות' else 'בסיכון' end,
    service_row.id, p_service, p_status, p_actor);
  return to_jsonb(service_row);
end;
$$;

-- Read one city and one incident in a single statement snapshot, without REST row limits.
create function public.get_incident_criteria_snapshot(p_city uuid, p_incident uuid, p_as_of timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  with target as (
    select id, city_id, domains, status, resolved_at, affected_service_keys
    from public.incidents where city_id = p_city and id = p_incident
  ), local_reports as (
    select r.id, r.city_id, r.incident_id, r.event_type, r.domain, r.occurred_at, r.observed_at, r.created_at, r.is_duplicate, r.affected_asset_keys, r.claims
    from public.reports r join target i on i.city_id = r.city_id and i.id = r.incident_id where not r.is_duplicate
  ), local_nodes as (
    select s.city_id, s.key, s.depends_on, s.criticality, s.backup_type, s.backup_minutes_remaining
    from public.service_nodes s where s.city_id = p_city and exists (select 1 from target)
  ), observations as (
    select o.id, o.city_id, o.incident_id, o.service_key, o.observed_service_status, o.ts, o.created_at
    from public.timeline o join target i on i.city_id = o.city_id and i.id = o.incident_id
    where o.observed_by is not null and o.ts <= p_as_of
  )
  select jsonb_build_object(
    'incident', (select to_jsonb(i) from target i),
    'reports', coalesce((select jsonb_agg(to_jsonb(r)) from local_reports r), '[]'::jsonb),
    'nodes', coalesce((select jsonb_agg(to_jsonb(s)) from local_nodes s), '[]'::jsonb),
    'catalogueKeys', coalesce((select jsonb_agg(c.key) from public.service_catalog c where exists (select 1 from target)), '[]'::jsonb),
    'observations', coalesce((select jsonb_agg(to_jsonb(o)) from observations o), '[]'::jsonb)
  );
$$;

revoke all on function public.record_verified_service_observation(uuid, uuid, text, text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.get_incident_criteria_snapshot(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.record_verified_service_observation(uuid, uuid, text, text, uuid, timestamptz) to service_role;
grant execute on function public.get_incident_criteria_snapshot(uuid, uuid, timestamptz) to service_role;

commit;
