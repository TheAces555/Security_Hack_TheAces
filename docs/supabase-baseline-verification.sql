-- Compare the app schema with 001–005 before recording baseline history.
-- Reference: PostgreSQL 17.5, search_path public, extensions. No application rows are read.
with expected(object_name, fingerprint) as (
  values
    ('Realtime publication and application role settings', 'b5b7ab7877370a7e572e1090c7eaf55f'),
    ('function public.add_catalog_to_new_city()', '4470c6e9474dedf5276311e06201ae23'),
    ('function public.create_agency(text, text, double precision)', '07418d5afc2968e554c878868a70bf59'),
    ('function public.create_city(text, double precision, double precision, integer)', '607f1f2e4fb00f3cb7bf2d2eead0790a'),
    ('function public.current_agency_id()', '4a04a03baa71202321e200cf33f87abe'),
    ('function public.current_city_id()', '8f8462c11e12ee69ef2775420e11eeda'),
    ('function public.remove_service_from_cities()', '600109b80b5caf6173ea2e47ce10f447'),
    ('function public.set_resolved_at()', '69e07f3f9105c5a9469f502f37e61d3b'),
    ('function public.set_updated_at()', '0852159a05f92cca3e6a7537cf982282'),
    ('function public.sync_service_to_cities()', '4e39a830ba6454acd389466b2d5ca9cb'),
    ('pgcrypto extension', 'b326b5062b2f0e69046810717534cb09'),
    ('table public.agencies', 'ca425033b568cf7f0a3167c9720422cf'),
    ('table public.agency_api_keys', '846fed569b022f6a30f337362bf8cc41'),
    ('table public.agency_city_access', '9b22d6794518bd8c33d029e9a2797f75'),
    ('table public.audit_log', '6858f0e675e6c146996a7ffb0949e5df'),
    ('table public.briefings', '65f114fde189ff05433643b0e2801073'),
    ('table public.cities', '0630240f5bfd68ab717e53c8d70a5950'),
    ('table public.contradictions', 'c621af776aa51e659140652c7fcd697a'),
    ('table public.decisions', '163ddc01e9d5fbcea2ba25cfc975c73a'),
    ('table public.incidents', '0977e5214e87c62c93ea773a5d9dc5b0'),
    ('table public.profiles', '99c4caefb5172dfc59b8e297b54d13a6'),
    ('table public.reports', '1bb4062db3ec03faeabc7696b4503e52'),
    ('table public.resources', '3e42423f609264619e04627af39bcc43'),
    ('table public.service_catalog', '1c573c89a811b1618a694a1803321bda'),
    ('table public.service_nodes', '86445fad0b5a5d7f507b440b854d5790'),
    ('table public.tasks', '9c7a7acaa9869a96bf85405c7b780507'),
    ('table public.timeline', '0cdafa20d3709ef55a537d259ebff247')
), baseline_tables(name) as (
  values ('cities'), ('agencies'), ('profiles'), ('agency_api_keys'), ('agency_city_access'),
    ('service_nodes'), ('resources'), ('incidents'), ('reports'), ('tasks'), ('contradictions'),
    ('timeline'), ('briefings'), ('decisions'), ('audit_log'), ('service_catalog')
), baseline_functions(name) as (
  values ('set_updated_at'), ('current_city_id'), ('current_agency_id'), ('create_city'), ('create_agency'),
    ('set_resolved_at'), ('sync_service_to_cities'), ('remove_service_from_cities'), ('add_catalog_to_new_city')
), table_objects as (
  select 'table public.' || t.relname as object_name, jsonb_build_object(
    'kind', t.relkind, 'rls', t.relrowsecurity, 'force_rls', t.relforcerowsecurity,
    'columns', (select jsonb_object_agg(a.attname, jsonb_build_array(
      pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
      pg_catalog.pg_get_expr(d.adbin, d.adrelid, false)))
      from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid = t.oid and d.adnum = a.attnum
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped),
    'constraints', (select jsonb_object_agg(c.conname, jsonb_build_array(c.convalidated,
      pg_catalog.pg_get_constraintdef(c.oid, false)))
      from pg_catalog.pg_constraint c where c.conrelid = t.oid and c.contype <> 'n'),
    'indexes', (select jsonb_object_agg(idx.relname, jsonb_build_array(i.indislive, i.indisvalid, i.indisready,
      pg_catalog.pg_get_indexdef(i.indexrelid, 0, false)))
      from pg_catalog.pg_index i join pg_catalog.pg_class idx on idx.oid = i.indexrelid where i.indrelid = t.oid),
    'policies', (select jsonb_object_agg(p.polname, jsonb_build_array(p.polcmd, p.polpermissive,
      (select jsonb_agg(coalesce(r.rolname, 'PUBLIC') order by coalesce(r.rolname, 'PUBLIC') collate "C")
        from unnest(p.polroles) ids(oid) left join pg_catalog.pg_roles r on r.oid = ids.oid),
      pg_catalog.pg_get_expr(p.polqual, p.polrelid, false), pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid, false)))
      from pg_catalog.pg_policy p where p.polrelid = t.oid),
    'triggers', (select jsonb_object_agg(g.tgname, jsonb_build_array(g.tgenabled, pg_catalog.pg_get_triggerdef(g.oid, false)))
      from pg_catalog.pg_trigger g where g.tgrelid = t.oid and not g.tgisinternal),
    'privileges', (select jsonb_object_agg(r.rolname, jsonb_build_array(
      pg_catalog.has_table_privilege(r.oid, t.oid, 'SELECT'), pg_catalog.has_table_privilege(r.oid, t.oid, 'INSERT'),
      pg_catalog.has_table_privilege(r.oid, t.oid, 'UPDATE'), pg_catalog.has_table_privilege(r.oid, t.oid, 'DELETE'),
      case when r.rolname <> 'service_role' then jsonb_build_array(pg_catalog.has_table_privilege(r.oid, t.oid, 'TRUNCATE'),
        pg_catalog.has_any_column_privilege(r.oid, t.oid, 'SELECT'), pg_catalog.has_any_column_privilege(r.oid, t.oid, 'INSERT'),
        pg_catalog.has_any_column_privilege(r.oid, t.oid, 'UPDATE')) end))
      from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')),
    'column_acl_count', (select count(*) from pg_catalog.pg_attribute a
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null)
  ) as definition
  from baseline_tables b join pg_catalog.pg_class t on t.oid = pg_catalog.to_regclass('public.' || b.name)
), function_objects as (
  select 'function public.' || p.proname || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' as object_name,
    jsonb_build_object(
      'definition', replace(pg_catalog.pg_get_functiondef(p.oid), E'\r\n', E'\n'),
      'definer_owner', case when p.prosecdef then pg_catalog.pg_get_userbyid(p.proowner) end,
      'privileges', case when p.prosecdef or p.proname in ('create_city', 'create_agency') then (
        select jsonb_object_agg(r.rolname, pg_catalog.has_function_privilege(r.oid, p.oid, 'EXECUTE'))
        from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')) end
    ) as definition
  from baseline_functions b join pg_catalog.pg_proc p on p.proname = b.name
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
), shared_settings as (
  select 'Realtime publication and application role settings' as object_name, jsonb_build_object(
    'realtime', (select jsonb_agg(p.tablename order by p.tablename collate "C") from pg_catalog.pg_publication_tables p
      join baseline_tables b on b.name = p.tablename where p.pubname = 'supabase_realtime' and p.schemaname = 'public'),
    'role_settings', (select jsonb_object_agg(r.rolname, jsonb_build_array(r.rolbypassrls,
      pg_catalog.has_schema_privilege(r.oid, 'public', 'USAGE')))
      from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')),
    'auth_uid', coalesce((select p.prorettype = 'uuid'::regtype from pg_catalog.pg_proc p
      where p.oid = pg_catalog.to_regprocedure('auth.uid()')), false)
  ) as definition
), actual as (
  select object_name, md5(definition::text) as fingerprint
  from (select * from table_objects union all select * from function_objects union all select * from shared_settings) objects
  union all
  select 'pgcrypto extension', md5((exists (select 1 from pg_catalog.pg_extension where extname = 'pgcrypto'))::text)
)
select coalesce(e.object_name, a.object_name) as object_name,
  case when e.fingerprint is null then 'unexpected'
    when a.fingerprint is null then 'missing'
    when e.fingerprint is distinct from a.fingerprint then 'different'
    else 'match' end as result,
  e.fingerprint as expected_fingerprint, a.fingerprint as actual_fingerprint,
  current_setting('search_path') as search_path
from expected e full join actual a using (object_name)
order by object_name collate "C";
