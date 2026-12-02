begin;

alter table public.reports
  add column observed_at timestamptz,
  add column impact_basis text check (char_length(impact_basis) between 1 and 200),
  add column external_report_id text check (char_length(external_report_id) between 1 and 128),
  add column external_event_id text check (char_length(external_event_id) between 1 and 128),
  add column related_incident_id uuid,
  add column fusion_source text,
  add column submission_digest text,
  add constraint reports_related_incident_fk foreign key (city_id, related_incident_id)
    references public.incidents (city_id, id) on delete set null (related_incident_id),
  add constraint reports_external_id_source_check check (
    (external_report_id is null or (fusion_source is not null and submission_digest is not null))
    and (external_event_id is null or fusion_source is not null)
  );

create unique index reports_source_external_report_idx on public.reports (city_id, fusion_source, external_report_id)
  where external_report_id is not null;
create index reports_source_external_event_idx on public.reports (city_id, fusion_source, external_event_id)
  where external_event_id is not null and incident_id is not null and not is_duplicate;
create index reports_fusion_start_idx on public.reports (city_id, occurred_at) where incident_id is not null and not is_duplicate;
create index reports_fusion_receipt_idx on public.reports (city_id, created_at) where incident_id is not null and not is_duplicate;
create index contradictions_report_pair_idx on public.contradictions
  (city_id, incident_id, least(report_a, report_b), greatest(report_a, report_b), claim_key);
create index timeline_report_receipt_idx on public.timeline (city_id, ref_id) where kind = 'REPORT';

create table public.report_fusion_revisions (
  city_id uuid primary key references public.cities (id) on delete cascade,
  revision bigint not null default 0
);
alter table public.report_fusion_revisions enable row level security;
revoke all on public.report_fusion_revisions from public, anon, authenticated;
grant select, insert, update, delete on public.report_fusion_revisions to service_role;

-- One statement reads a coherent revision, input report and candidate set. TypeScript evaluates it.
create function public.get_report_fusion_snapshot(p_city uuid, p_report uuid, p_start_minutes int, p_receipt_minutes int)
returns jsonb language sql stable set search_path = '' as $$
  with input as (
    select * from public.reports where city_id = p_city and id = p_report
  ), candidate_ids as (
    select distinct r.incident_id as id
    from input i join public.reports r on r.city_id = i.city_id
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
    select i.id, i.city_id from public.incidents i join candidate_ids x on x.id = i.id where i.city_id = p_city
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
create function public.commit_report_fusion(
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
    insert into public.incidents (city_id, title_he, domains, affected_service_keys, correlation_reasons, risk_score, risk_breakdown)
    values (p_city, source_report.title_he, array_remove(array[source_report.domain], null), source_report.affected_asset_keys,
      p_reasons, p_new_risk, jsonb_build_object('note_he', case when p_new_risk is null
        then 'חסרה חומרה מדווחת לחישוב הציון הזמני' else 'ציון זמני לפי החומרה המדווחת בלבד' end))
    returning * into target;
    was_created := true;
    insert into public.timeline (city_id, incident_id, kind, text_he, ref_id, ts)
      values (p_city, target.id, 'INCIDENT', 'נפתח אירוע: ' || target.title_he, target.id, p_ts);
  else
    select * into target from public.incidents where city_id = p_city and id = p_target for update;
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

revoke all on function public.get_report_fusion_snapshot(uuid, uuid, int, int) from public, anon, authenticated;
revoke all on function public.commit_report_fusion(uuid, uuid, bigint, uuid, text[], jsonb, int, timestamptz) from public, anon, authenticated;
grant execute on function public.get_report_fusion_snapshot(uuid, uuid, int, int) to service_role;
grant execute on function public.commit_report_fusion(uuid, uuid, bigint, uuid, text[], jsonb, int, timestamptz) to service_role;

commit;
