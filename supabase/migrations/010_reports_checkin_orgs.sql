-- Yoltlalli · reportes de impacto con folio, check-in por QR, grupos, perfil público y zona de atención.
-- Todas las cuentas tienen todos los beneficios: los planes son solo documentación (sin límites). Ejecutar después de 001-009. Idempotente.

-- ───────────── Perfil público de la organización ─────────────
alter table public.profiles add column if not exists logo_url text;
alter table public.profiles add column if not exists towns text[] not null default '{}';   -- municipios que atiende

-- ───────────── Grupos y matrícula en la inscripción ─────────────
alter table public.enrollments add column if not exists group_name text check (group_name is null or char_length(group_name) <= 80);
alter table public.enrollments add column if not exists member_code text check (member_code is null or char_length(member_code) <= 40);

-- ───────────── Antes / durante / después ─────────────
alter table public.measurements add column if not exists evidence_stage text check (evidence_stage in ('antes','durante','despues'));

-- ───────────── Check-in por QR ─────────────
create table if not exists public.event_checkin (
  event_id uuid primary key references public.events(id) on delete cascade,
  code text not null,
  created_at timestamptz not null default now()
);
alter table public.event_checkin enable row level security;
drop policy if exists checkin_read on public.event_checkin;
create policy checkin_read on public.event_checkin for select to authenticated using (public.can_moderate_event(event_id));
drop policy if exists checkin_insert on public.event_checkin;
create policy checkin_insert on public.event_checkin for insert to authenticated with check (public.can_moderate_event(event_id));
drop policy if exists checkin_update on public.event_checkin;
create policy checkin_update on public.event_checkin for update to authenticated using (public.can_moderate_event(event_id)) with check (public.can_moderate_event(event_id));

-- La persona inscrita escanea el QR de la jornada: registra su asistencia (solo el día de la jornada)
create or replace function public.check_in(p_event uuid, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid()); ev public.events%rowtype; en public.enrollments%rowtype;
begin
  if uid is null then raise exception 'Inicia sesión para registrar tu asistencia'; end if;
  if not exists (select 1 from public.event_checkin c where c.event_id = p_event and c.code = p_code) then raise exception 'El código de asistencia no es válido'; end if;
  select * into ev from public.events where id = p_event;
  if not found or ev.status <> 'Activo' then raise exception 'La jornada no está activa'; end if;
  if ev.event_date is distinct from (now() at time zone 'America/Mexico_City')::date then raise exception 'El registro de asistencia solo funciona el día de la jornada'; end if;
  select * into en from public.enrollments where event_id = p_event and user_id = uid;
  if not found then raise exception 'No estás inscrita en esta jornada'; end if;
  if en.attendance = 'inscrito' then update public.enrollments set attendance = 'registrada' where event_id = p_event and user_id = uid; end if;
  return json_build_object('title', ev.title, 'status', case when en.attendance = 'inscrito' then 'registrada' else en.attendance end);
end $$;
grant execute on function public.check_in(uuid, text) to authenticated;

-- ───────────── Totales de impacto (solo mediciones verificadas, sin doble conteo) ─────────────
create or replace function public.impact_totals(p_projects uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (select * from public.measurements where status = 'verificada' and project_id = any(p_projects)),
  latest as (select distinct on (project_id, coalesce(plot_id::text, '-')) * from v where kind = 'revision' order by project_id, coalesce(plot_id::text, '-'), measured_on desc),
  areas as (
    select max(area_m2) as a from v where kind in ('plantacion','superficie') and plot_id is not null and area_m2 is not null group by project_id, plot_id
    union all
    select area_m2 from v where kind in ('plantacion','superficie') and plot_id is null and area_m2 is not null)
  select jsonb_build_object(
    'planted', coalesce((select sum(planted) from v where kind = 'plantacion'), 0),
    'reviewed', coalesce((select sum(reviewed) from latest), 0),
    'alive', coalesce((select sum(alive) from latest), 0),
    'area_m2', coalesce((select sum(a) from areas), 0),
    'waste_kg', coalesce((select sum(waste_kg) from v), 0));
$$;
grant execute on function public.impact_totals(uuid[]) to anon, authenticated;

-- ───────────── Reporte de impacto con folio verificable ─────────────
create table if not exists public.impact_reports (
  folio text primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.impact_reports enable row level security;
drop policy if exists reports_read on public.impact_reports;
create policy reports_read on public.impact_reports for select to authenticated using (public.owns_project(project_id) or public.is_admin());

create or replace function public.create_impact_report(p_project uuid)
returns text language plpgsql security definer set search_path = public as $$
declare snap jsonb; f text;
begin
  if not (public.owns_project(p_project) or public.is_admin()) then raise exception 'Solo la organización del proyecto puede generar su reporte'; end if;
  snap := jsonb_build_object(
    'generated_at', now(),
    'project', (select jsonb_build_object('id', p.id, 'title', p.title, 'category', p.category, 'town', p.town, 'site', p.site_label, 'lat', p.lat, 'lng', p.lng, 'goal', p.goal, 'goal_plants', p.goal_plants, 'goal_area_m2', p.goal_area_m2, 'is_demo', p.is_demo) from public.projects p where p.id = p_project),
    'org', (select jsonb_build_object('name', coalesce(nullif(pr.organization, ''), pr.full_name), 'status', pr.org_status) from public.projects p left join public.profiles pr on pr.id = p.owner_id where p.id = p_project),
    'totals', public.impact_totals(array[p_project]),
    'events', coalesce((select jsonb_agg(jsonb_build_object('title', e.title, 'date', e.event_date, 'status', e.status,
        'joined', (select count(*) from public.enrollments en where en.event_id = e.id),
        'confirmed', (select count(*) from public.enrollments en where en.event_id = e.id and en.attendance = 'confirmada')) order by e.event_date)
      from public.events e where e.project_id = p_project and e.status <> 'Borrador'), '[]'::jsonb),
    'measurements', coalesce((select jsonb_agg(jsonb_build_object('kind', m.kind, 'date', m.measured_on, 'plot', pl.name, 'planted', m.planted, 'reviewed', m.reviewed, 'alive', m.alive,
        'replaced', m.replaced, 'area_m2', m.area_m2, 'waste_kg', m.waste_kg, 'method', m.method, 'action_needed', m.action_needed, 'evidence_url', m.evidence_url,
        'caption', m.evidence_caption, 'stage', m.evidence_stage) order by m.measured_on)
      from public.measurements m left join public.plots pl on pl.id = m.plot_id where m.project_id = p_project and m.status = 'verificada'), '[]'::jsonb),
    'pending', jsonb_build_object(
      'reported', (select count(*) from public.measurements where project_id = p_project and status = 'reportada'),
      'open_tasks', (select count(*) from public.tasks where project_id = p_project and status <> 'atendida')));
  f := 'RI-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.impact_reports (folio, project_id, created_by, snapshot) values (f, p_project, (select auth.uid()), snap);
  return f;
end $$;
grant execute on function public.create_impact_report(uuid) to authenticated;

create or replace function public.verify_report(p_folio text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('folio', folio, 'created_at', created_at, 'snapshot', snapshot) from public.impact_reports where folio = upper(trim(p_folio));
$$;
grant execute on function public.verify_report(text) to anon, authenticated;

-- ───────────── Perfil público de impacto de una organización ─────────────
create or replace function public.org_impact(p_org uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with ps as (select id, title, town, category from public.projects where owner_id = p_org and not is_demo)
  select case when exists (select 1 from public.profiles where id = p_org and role in ('empresa','institucion')) then jsonb_build_object(
    'org', (select jsonb_build_object('id', id, 'name', coalesce(nullif(organization, ''), full_name), 'role', role, 'status', org_status, 'logo', logo_url, 'towns', towns) from public.profiles where id = p_org),
    'totals', public.impact_totals(coalesce((select array_agg(id) from ps), '{}'::uuid[])),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'town', town, 'category', category)) from ps), '[]'::jsonb),
    'events', (select count(*) from public.events e where e.organizer_id = p_org and e.status <> 'Borrador' and not e.is_demo),
    'people', (select count(*) from public.enrollments en join public.events e on e.id = en.event_id where e.organizer_id = p_org and not e.is_demo and en.attendance = 'confirmada'))
  else null end;
$$;
grant execute on function public.org_impact(uuid) to anon, authenticated;

-- ───────────── Desglose de indicadores con municipio y organización ─────────────
drop function if exists public.indicator_breakdown();
create or replace function public.indicator_breakdown()
returns table (measurement_id uuid, project_id uuid, project text, plot text, measured_on date, kind text,
               planted integer, reviewed integer, alive integer, area_m2 numeric, waste_kg numeric, method text, town text, org text)
language sql stable security definer set search_path = public as $$
  select m.id, p.id, p.title, pl.name, m.measured_on, m.kind, m.planted, m.reviewed, m.alive, m.area_m2, m.waste_kg, m.method, p.town,
         coalesce(nullif(pr.organization, ''), pr.full_name)
  from public.measurements m join public.projects p on p.id = m.project_id left join public.plots pl on pl.id = m.plot_id left join public.profiles pr on pr.id = p.owner_id
  where m.status = 'verificada' and not p.is_demo
  order by m.measured_on desc;
$$;
grant execute on function public.indicator_breakdown() to anon, authenticated;
