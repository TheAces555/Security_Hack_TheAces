begin;

-- Existing assignments and availability values remain as recorded. New facts require explicit input.
alter table public.resources
  alter column available drop not null,
  alter column available drop default,
  add column assignment_capacity integer check (assignment_capacity >= 0);

alter table public.tasks add column required_resource_types text[] check (
  required_resource_types <@ array['FIELD_TEAM', 'CYBER_TEAM', 'GENERATOR', 'POLICE_UNIT', 'TECHNICIAN', 'AMBULANCE']::text[]
  and array_position(required_resource_types, null) is null
);

create index tasks_active_assignment_idx on public.tasks (city_id, assigned_resource_id)
  where assigned_resource_id is not null and status <> 'DONE';

-- Protect every writer: manual assignment, preassigned inserts, proposal approval and task reopening.
create function public.enforce_task_resource_assignment() returns trigger language plpgsql set search_path = '' as $$
declare
  resource_row public.resources%rowtype;
  incident_status text;
  occupied bigint;
  holds_same_slot boolean := false;
begin
  if new.assigned_resource_id is null or new.status = 'DONE' then return new; end if;
  if tg_op = 'UPDATE' then
    holds_same_slot := old.status <> 'DONE' and old.assigned_resource_id is not distinct from new.assigned_resource_id
      and old.city_id = new.city_id and old.incident_id = new.incident_id;
    if holds_same_slot and old.required_resource_types is not distinct from new.required_resource_types then return new; end if;
  end if;

  if not holds_same_slot then
    -- Hold a shared incident lock through commit so approval and closure have a definite order.
    select status into incident_status from public.incidents where city_id = new.city_id and id = new.incident_id for share;
    if not found then raise exception 'INCIDENT_NOT_FOUND' using errcode = 'P0002'; end if;
    if incident_status = 'RESOLVED' then raise exception 'INCIDENT_CLOSED'; end if;
  end if;
  if new.required_resource_types is null then raise exception 'RESOURCE_REQUIREMENT_UNKNOWN'; end if;

  -- A row update serializes approvals and capacity changes, also detecting stale snapshots at stronger isolation.
  update public.resources set assignment_capacity = assignment_capacity
    where city_id = new.city_id and id = new.assigned_resource_id returning * into resource_row;
  if not found then raise exception 'RESOURCE_NOT_FOUND' using errcode = 'P0002'; end if;
  if not (resource_row.type = any(new.required_resource_types)) then raise exception 'RESOURCE_NOT_COMPATIBLE'; end if;
  if holds_same_slot then return new; end if;
  if resource_row.available is null then raise exception 'RESOURCE_AVAILABILITY_UNKNOWN'; end if;
  if not resource_row.available then raise exception 'RESOURCE_UNAVAILABLE'; end if;
  if resource_row.assignment_capacity is null then raise exception 'RESOURCE_CAPACITY_UNKNOWN'; end if;

  select count(*) into occupied from public.tasks
    where city_id = new.city_id and assigned_resource_id = new.assigned_resource_id and status <> 'DONE' and id <> new.id;
  if occupied >= resource_row.assignment_capacity then raise exception 'RESOURCE_AT_CAPACITY'; end if;
  return new;
end;
$$;

create trigger tasks_enforce_resource before insert or update of assigned_resource_id, status, required_resource_types, city_id, incident_id on public.tasks
  for each row execute function public.enforce_task_resource_assignment();

create function public.confirm_task_resource(
  p_city uuid, p_task uuid, p_resource uuid, p_actor uuid, p_at timestamptz, p_proposal_reason text
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  task_row public.tasks%rowtype;
  resource_name text;
  line text;
begin
  if not exists (select 1 from public.profiles where user_id = p_actor and city_id = p_city and role in ('city_operator', 'city_commander', 'admin')) then
    raise exception 'TASK_ASSIGNMENT_NOT_AUTHORISED' using errcode = '42501';
  end if;

  select * into task_row from public.tasks where city_id = p_city and id = p_task for update;
  if not found then raise exception 'TASK_NOT_FOUND' using errcode = 'P0002'; end if;
  if task_row.assigned_resource_id is not distinct from p_resource then return to_jsonb(task_row); end if;
  if p_resource is not null and task_row.status = 'DONE' then raise exception 'TASK_COMPLETED'; end if;
  if p_proposal_reason is not null and task_row.assigned_resource_id is not null then raise exception 'PROPOSAL_STALE'; end if;

  -- The task trigger rechecks every hard constraint against the current data under locks.
  update public.tasks set assigned_resource_id = p_resource where city_id = p_city and id = p_task returning * into task_row;
  if p_resource is null then
    line := 'בוטל השיבוץ למשימה: ' || task_row.title_he;
  else
    select name_he into resource_name from public.resources where city_id = p_city and id = p_resource;
    line := 'שובץ ' || resource_name || ' למשימה: ' || task_row.title_he;
    if p_proposal_reason is not null then line := line || ' · נימוק ההצעה בעת החישוב: ' || p_proposal_reason; end if;
  end if;
  insert into public.timeline (city_id, incident_id, ts, kind, text_he, ref_id)
    values (p_city, task_row.incident_id, p_at, 'TASK', left(line, 1000), p_task);
  return to_jsonb(task_row);
end;
$$;

create function public.get_city_allocation_snapshot(p_city uuid, p_as_of timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  select public.get_city_risk_snapshot(p_city, p_as_of) || jsonb_build_object(
    'tasks', coalesce((select jsonb_agg(to_jsonb(t)) from public.tasks t where t.city_id = p_city and t.status <> 'DONE'), '[]'::jsonb),
    'resources', coalesce((select jsonb_agg(to_jsonb(r)) from public.resources r where r.city_id = p_city), '[]'::jsonb)
  );
$$;

revoke all on function public.enforce_task_resource_assignment() from public, anon, authenticated;
revoke all on function public.confirm_task_resource(uuid, uuid, uuid, uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function public.get_city_allocation_snapshot(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.confirm_task_resource(uuid, uuid, uuid, uuid, timestamptz, text) to service_role;
grant execute on function public.get_city_allocation_snapshot(uuid, timestamptz) to service_role;
grant execute on function public.enforce_task_resource_assignment() to service_role;

commit;
