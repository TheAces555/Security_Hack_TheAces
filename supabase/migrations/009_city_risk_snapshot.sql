begin;

-- One read-only snapshot supplies the same city state and evaluation time to both weight profiles.
create function public.get_city_risk_snapshot(p_city uuid, p_as_of timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  with local_incidents as (
    select id, city_id, title_he, domains, status, resolved_at, affected_service_keys
    from public.incidents where city_id = p_city
  ), local_reports as (
    select r.id, r.city_id, r.incident_id, r.event_type, r.domain, r.occurred_at, r.observed_at, r.created_at,
      r.is_duplicate, r.affected_asset_keys, r.claims, r.reported_severity, r.impact_value, r.impact_unit, r.impact_basis
    from public.reports r join local_incidents i on r.city_id = i.city_id and r.incident_id = i.id
    where not r.is_duplicate
  ), local_nodes as (
    select city_id, key, depends_on, criticality, backup_type, backup_minutes_remaining
    from public.service_nodes where city_id = p_city
  ), observations as (
    select o.id, o.city_id, o.incident_id, o.service_key, o.observed_service_status, o.ts, o.created_at
    from public.timeline o join local_incidents i on o.city_id = i.city_id and o.incident_id = i.id
    where o.observed_by is not null and o.ts <= p_as_of
  )
  select jsonb_build_object(
    'incidents', coalesce((select jsonb_agg(to_jsonb(i)) from local_incidents i), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(to_jsonb(r)) from local_reports r), '[]'::jsonb),
    'nodes', coalesce((select jsonb_agg(to_jsonb(s)) from local_nodes s), '[]'::jsonb),
    'catalogueKeys', coalesce((select jsonb_agg(c.key) from public.service_catalog c), '[]'::jsonb),
    'observations', coalesce((select jsonb_agg(to_jsonb(o)) from observations o), '[]'::jsonb)
  );
$$;

revoke all on function public.get_city_risk_snapshot(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.get_city_risk_snapshot(uuid, timestamptz) to service_role;

commit;
