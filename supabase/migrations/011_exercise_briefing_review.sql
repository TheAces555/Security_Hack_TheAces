-- Human review of a synthetic recommendation is recorded as a decision only.
create function public.confirm_exercise_recommendation(
  p_city uuid, p_actor uuid, p_briefing uuid, p_candidate text, p_fingerprint text
) returns uuid language plpgsql set search_path = '' as $$
declare
  details jsonb;
  decision_id uuid;
begin
  if not exists (
    select 1 from public.profiles
    where user_id = p_actor and city_id = p_city and role in ('city_commander', 'admin')
  ) then
    raise exception 'EXERCISE_REVIEW_FORBIDDEN';
  end if;

  -- Serialise competing reviews for this briefing, including repeated approvals.
  select payload->'exerciseAi' into details from public.briefings
    where city_id = p_city and id = p_briefing for update;
  if details is null or details->'version' is distinct from '1'::jsonb
     or details->'humanReviewRequired' is distinct from 'true'::jsonb
     or details->'executionAllowed' is distinct from 'false'::jsonb
     or coalesce(details->>'status', '') not in ('supported', 'partial')
     or not exists (
       select 1 from jsonb_array_elements(details->'recommendations') as recommendation
       where recommendation->>'candidateId' = p_candidate
     ) then
    raise exception 'EXERCISE_REVIEW_NOT_FOUND';
  end if;
  if p_fingerprint is null or details->>'inputFingerprint' is distinct from p_fingerprint
     or details->>'generatedAt' is null or details->>'expiresAt' is null
     or (details->>'generatedAt')::timestamptz > clock_timestamp()
     or (details->>'expiresAt')::timestamptz <= clock_timestamp() then
    raise exception 'EXERCISE_REVIEW_STALE';
  end if;

  select id into decision_id from public.decisions
    where city_id = p_city and briefing_id = p_briefing and option_id = p_candidate order by created_at, id limit 1;
  if decision_id is null then
    insert into public.decisions(city_id, briefing_id, option_id, decided_by)
      values (p_city, p_briefing, p_candidate, p_actor) returning id into decision_id;
  end if;
  return decision_id;
end;
$$;

revoke all on function public.confirm_exercise_recommendation(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.confirm_exercise_recommendation(uuid, uuid, uuid, text, text) to service_role;
