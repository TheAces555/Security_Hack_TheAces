begin;

-- Exercise state contains an operation log of catalogue keys, isolated from city reports.
create table public.synthetic_exercises (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  catalog_id text not null check (catalog_id = 'utilities-v1'),
  revision integer not null default 0 check (revision between 0 and 16),
  operations jsonb not null default '[]'::jsonb check (jsonb_array_length(operations) = revision),
  created_at timestamptz not null default now()
);
create index synthetic_exercises_city_created_idx on public.synthetic_exercises(city_id, created_at desc);
alter table public.synthetic_exercises enable row level security;
revoke all on public.synthetic_exercises from public, anon, authenticated;
grant select, insert, update on public.synthetic_exercises to service_role;

create function public.append_synthetic_exercise_operation(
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
    or (p_kind = 'resource' and p_key in ('field-busy', 'field-free', 'technician-free', 'technician-unknown')), false
  ) then raise exception 'EXERCISE_INVALID_OPERATION'; end if;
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

create function public.save_dynamic_exercise_briefing(
  p_city uuid, p_actor uuid, p_exercise uuid, p_revision integer, p_payload jsonb, p_mode text
) returns uuid language plpgsql set search_path = '' as $$
declare
  current_revision integer;
  briefing_id uuid;
begin
  if not exists (select 1 from public.profiles where city_id = p_city and user_id = p_actor
      and role in ('city_commander', 'city_operator', 'admin')) then
    raise exception 'EXERCISE_FORBIDDEN';
  end if;
  select revision into current_revision from public.synthetic_exercises where city_id = p_city and id = p_exercise for update;
  if not found then raise exception 'EXERCISE_NOT_FOUND'; end if;
  if current_revision is distinct from p_revision then raise exception 'EXERCISE_REVIEW_STALE'; end if;
  if p_payload->'exerciseAi'->>'exerciseId' is distinct from p_exercise::text
      or p_payload->'exerciseAi'->'revision' is distinct from to_jsonb(p_revision) then
    raise exception 'EXERCISE_INVALID_BRIEFING';
  end if;
  insert into public.briefings(city_id, payload, generated_by) values (p_city, p_payload, p_mode) returning id into briefing_id;
  return briefing_id;
end;
$$;

create function public.confirm_dynamic_exercise_recommendation(
  p_city uuid, p_actor uuid, p_exercise uuid, p_revision integer, p_briefing uuid, p_candidate text, p_fingerprint text
) returns uuid language plpgsql set search_path = '' as $$
declare
  current_revision integer;
  details jsonb;
begin
  select revision into current_revision from public.synthetic_exercises where city_id = p_city and id = p_exercise for update;
  if not found then raise exception 'EXERCISE_NOT_FOUND'; end if;
  select payload->'exerciseAi' into details from public.briefings where city_id = p_city and id = p_briefing;
  if details->>'exerciseId' is distinct from p_exercise::text then raise exception 'EXERCISE_REVIEW_NOT_FOUND'; end if;
  if current_revision is distinct from p_revision or details->'revision' is distinct from to_jsonb(p_revision) then
    raise exception 'EXERCISE_REVIEW_STALE';
  end if;
  return public.confirm_exercise_recommendation(p_city, p_actor, p_briefing, p_candidate, p_fingerprint);
end;
$$;

revoke all on function public.append_synthetic_exercise_operation(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.save_dynamic_exercise_briefing(uuid, uuid, uuid, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.confirm_dynamic_exercise_recommendation(uuid, uuid, uuid, integer, uuid, text, text) from public, anon, authenticated;
grant execute on function public.append_synthetic_exercise_operation(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.save_dynamic_exercise_briefing(uuid, uuid, uuid, integer, jsonb, text) to service_role;
grant execute on function public.confirm_dynamic_exercise_recommendation(uuid, uuid, uuid, integer, uuid, text, text) to service_role;

commit;
