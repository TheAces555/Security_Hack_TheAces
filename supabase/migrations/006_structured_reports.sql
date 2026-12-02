-- Add structured report fields. Existing rows keep their original domain, time and severity.
begin;

alter table reports
  alter column occurred_at drop not null,
  alter column reported_severity drop not null,
  alter column domain drop not null,
  add column event_type text check (event_type in ('CYBER', 'POWER', 'WATER', 'COMMUNICATIONS', 'TRANSPORT', 'FIRE', 'SECURITY', 'INFRASTRUCTURE', 'OTHER')),
  add column attack_type text,
  add column reported_status text check (reported_status in ('ACTIVE', 'CONTAINED', 'RESOLVED', 'OPERATIONAL')),
  add column reported_source text check (reported_source in ('FIELD_TEAM', 'MUNICIPAL_HOTLINE', 'SOC', 'MONITORING_SYSTEM', 'RESIDENT', 'MUNICIPAL_DEPARTMENT', 'EXTERNAL_AGENCY', 'OTHER')),
  add column verification_level text check (verification_level in ('SUSPECTED', 'REPORTED')),
  add column impact_value numeric check (impact_value between 0 and 9007199254740991),
  add column impact_unit text check (impact_unit in ('PEOPLE', 'HOUSEHOLDS', 'FACILITIES', 'CONNECTIONS', 'PERCENT', 'KILOMETERS')),
  add constraint reports_event_domain_check check (
    case
      when event_type is null then domain is not null and occurred_at is not null and reported_severity is not null
      when event_type = 'OTHER' then domain is null
      when event_type in ('POWER', 'WATER', 'TRANSPORT', 'INFRASTRUCTURE') then domain is not distinct from 'INFRASTRUCTURE'
      when event_type = 'FIRE' then domain is not distinct from 'EMERGENCY'
      else domain is not distinct from event_type
    end
  ),
  add constraint reports_attack_type_check check (
    attack_type is null or (event_type is not distinct from 'CYBER' and char_length(btrim(attack_type)) between 1 and 200)
  ),
  add constraint reports_impact_unit_value_check check (
    (impact_unit is distinct from 'PERCENT' or impact_value <= 100)
    and (impact_unit not in ('PEOPLE', 'HOUSEHOLDS', 'FACILITIES', 'CONNECTIONS') or impact_value = trunc(impact_value))
  );

-- The existing temporary score can be calculated only when a severity was reported.
alter table incidents alter column risk_score drop not null, alter column risk_score drop default;

commit;
