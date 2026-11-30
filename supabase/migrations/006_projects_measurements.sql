-- Yoltlalli · proyecto → lote → jornada → medición, verificación, asistencia y constancias.
-- Ejecutar después de 001-003. Idempotente.

-- ───────────── Roles, verificación de organizaciones y administración ─────────────
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('ciudadano','empresa','institucion','admin'));
alter table public.profiles add column if not exists org_status text not null default 'aprobada' check (org_status in ('pendiente','aprobada','rechazada'));
alter table public.profiles add column if not exists org_note text;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

-- Las cuentas nuevas de empresa/institución quedan «pendiente» hasta que un administrador las verifique.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'ciudadano');
begin
  if r not in ('ciudadano','empresa','institucion') then r := 'ciudadano'; end if;
  insert into public.profiles (id, full_name, role, organization, org_status)
  values (new.id,
          left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), 120),
          r,
          left(nullif(trim(new.raw_user_meta_data->>'organization'), ''), 160),
          case when r = 'ciudadano' then 'aprobada' else 'pendiente' end)
  on conflict (id) do nothing;
  return new;
end $$;

-- Solo un administrador cambia rol o estado de verificación (desde el SQL Editor, auth.uid() es nulo y se permite).
create or replace function public.guard_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    new.role := old.role; new.org_status := old.org_status; new.org_note := old.org_note;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_admin()) with check (id = (select auth.uid()) or public.is_admin());

-- ───────────── Proyectos (el lugar y el objetivo que se mantienen en el tiempo) ─────────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(trim(title)) between 3 and 140),
  category text not null check (category in ('Reforestación','Limpieza','Conservación')),
  description text,
  goal text,
  town text not null,
  site_label text,
  lat double precision not null,
  lng double precision not null,
  goal_plants integer check (goal_plants >= 0),
  goal_area_m2 numeric check (goal_area_m2 >= 0),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint projects_in_hidalgo check (lat between 19.59 and 21.41 and lng between -99.87 and -97.97)
);
create index if not exists projects_owner_idx on public.projects (owner_id);

create or replace function public.check_project_location()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.point_in_hidalgo(new.lat, new.lng) then raise exception 'La ubicación debe estar dentro del estado de Hidalgo'; end if;
  return new;
end $$;
drop trigger if exists projects_location_check on public.projects;
create trigger projects_location_check before insert or update of lat, lng on public.projects
  for each row execute function public.check_project_location();

-- Lotes o zonas dentro del proyecto
create table if not exists public.plots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  area_m2 numeric check (area_m2 >= 0),
  notes text,
  unique (project_id, name)
);

-- ───────────── Jornadas (eventos) ─────────────
alter table public.events add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.events add column if not exists activity text not null default 'Plantación'
  check (activity in ('Evaluación del predio','Plantación','Riego','Revisión de supervivencia','Mantenimiento','Limpieza','Conservación','Otra'));
alter table public.events add column if not exists end_time time;
alter table public.events add column if not exists support_type text not null default 'Brigada general';
alter table public.events add column if not exists instructions text;
alter table public.events add column if not exists is_demo boolean not null default false;
alter table public.events add column if not exists plan jsonb;
alter table public.events add column if not exists plan_version integer;
alter table public.events add column if not exists source_post_id uuid;
create index if not exists events_project_idx on public.events (project_id);

drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (organizer_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('empresa','institucion'))
    and (project_id is null or exists (select 1 from public.projects pr where pr.id = project_id and pr.owner_id = (select auth.uid()))));
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (organizer_id = (select auth.uid()))
  with check (organizer_id = (select auth.uid()) and (project_id is null or exists (select 1 from public.projects pr where pr.id = project_id and pr.owner_id = (select auth.uid()))));

-- ───────────── Mediciones: metas ≠ reportado ≠ verificado ─────────────
create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  plot_id uuid references public.plots(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  kind text not null check (kind in ('plantacion','revision','residuos','superficie')),
  measured_on date not null,
  planted integer check (planted >= 0),
  reviewed integer check (reviewed >= 0),
  alive integer check (alive >= 0),
  replaced integer check (replaced >= 0),
  area_m2 numeric check (area_m2 >= 0),
  waste_kg numeric check (waste_kg >= 0),
  condition_note text,                      -- condición observada (viva / muerta / sin evaluar)
  action_needed text not null default 'ninguna' check (action_needed in ('ninguna','riego','reposicion','nueva_visita')),
  method text,
  notes text,
  evidence_url text,
  evidence_caption text,
  status text not null default 'reportada' check (status in ('reportada','verificada','devuelta','rechazada')),
  review_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint measurements_alive_le_reviewed check (alive is null or reviewed is null or alive <= reviewed)
);
create index if not exists measurements_project_idx on public.measurements (project_id, measured_on);
create index if not exists measurements_status_idx on public.measurements (status);

-- Un propietario no puede verificar sus propias mediciones; solo un administrador cambia estado y revisión.
create or replace function public.guard_measurement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'reportada'; new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
    else
      if old.status = 'verificada' then raise exception 'Una medición verificada ya no se puede editar'; end if;
      new.status := 'reportada'; new.review_note := old.review_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
    end if;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.reviewed_by := (select auth.uid()); new.reviewed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists measurements_guard on public.measurements;
create trigger measurements_guard before insert or update on public.measurements for each row execute function public.guard_measurement();

-- ───────────── Tareas de mantenimiento y revisiones 30/90/180 ─────────────
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  plot_id uuid references public.plots(id) on delete set null,
  measurement_id uuid references public.measurements(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,   -- jornada convocada para resolverla
  title text not null check (char_length(trim(title)) between 3 and 160),
  kind text not null default 'otra' check (kind in ('revision','riego','reposicion','visita','otra')),
  due_on date,
  responsible text,
  status text not null default 'abierta' check (status in ('abierta','asignada','atendida')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists tasks_project_idx on public.tasks (project_id, status);

-- ───────────── Asistencia y constancias ─────────────
alter table public.enrollments add column if not exists attendance text not null default 'inscrito' check (attendance in ('inscrito','registrada','confirmada'));
alter table public.enrollments add column if not exists attended_at timestamptz;

create or replace function public.guard_enrollment()
returns trigger language plpgsql set search_path = public as $$
begin
  new.event_id := old.event_id; new.user_id := old.user_id; new.created_at := old.created_at;
  if new.attendance is distinct from old.attendance then new.attended_at := now(); end if;
  return new;
end $$;
drop trigger if exists enrollments_guard on public.enrollments;
create trigger enrollments_guard before update on public.enrollments for each row execute function public.guard_enrollment();

drop policy if exists enrollments_organizer_update on public.enrollments;
create policy enrollments_organizer_update on public.enrollments for update to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())))
  with check (exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())));

create table if not exists public.certificates (
  folio text primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  issued_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create or replace function public.issue_certificate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.attendance = 'confirmada' and old.attendance is distinct from 'confirmada' then
    insert into public.certificates (folio, event_id, user_id)
    values ('YH-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), new.event_id, new.user_id)
    on conflict (event_id, user_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists enrollments_certificate on public.enrollments;
create trigger enrollments_certificate after update on public.enrollments for each row execute function public.issue_certificate();

create or replace function public.verify_certificate(p_folio text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('folio', c.folio, 'name', p.full_name, 'event', e.title, 'date', e.event_date, 'town', e.town,
                           'organization', e.organization, 'issued_at', c.issued_at)
  from public.certificates c join public.profiles p on p.id = c.user_id join public.events e on e.id = c.event_id
  where c.folio = upper(trim(p_folio));
$$;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ───────────── Foro con función local ─────────────
alter table public.posts add column if not exists kind text not null default 'pregunta' check (kind in ('pregunta','propuesta','apoyo'));
alter table public.posts add column if not exists town text;
alter table public.posts add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.posts add column if not exists status text not null default 'abierta' check (status in ('abierta','cerrada'));

drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated using (author_id = (select auth.uid()) or public.is_admin());

-- ───────────── Seguridad (RLS) de las tablas nuevas ─────────────
alter table public.projects enable row level security;
alter table public.plots enable row level security;
alter table public.measurements enable row level security;
alter table public.tasks enable row level security;
alter table public.certificates enable row level security;

create or replace function public.owns_project(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects where id = p_id and owner_id = (select auth.uid()));
$$;

drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select using (true);
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('empresa','institucion')));
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Se puede eliminar un proyecto propio mientras no tenga mediciones verificadas (esas ya forman parte del indicador público).
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (owner_id = (select auth.uid()) and not exists (select 1 from public.measurements m where m.project_id = id and m.status = 'verificada'));

drop policy if exists plots_read on public.plots;
create policy plots_read on public.plots for select using (true);
drop policy if exists plots_write on public.plots;
create policy plots_write on public.plots for all to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

drop policy if exists measurements_read on public.measurements;
create policy measurements_read on public.measurements for select using (true);
drop policy if exists measurements_insert on public.measurements;
create policy measurements_insert on public.measurements for insert to authenticated
  with check (created_by = (select auth.uid()) and (public.owns_project(project_id) or public.is_admin()));
drop policy if exists measurements_update on public.measurements;
create policy measurements_update on public.measurements for update to authenticated
  using ((public.owns_project(project_id) and status <> 'verificada') or public.is_admin())
  with check (public.owns_project(project_id) or public.is_admin());
drop policy if exists measurements_delete on public.measurements;
create policy measurements_delete on public.measurements for delete to authenticated
  using (public.owns_project(project_id) and status in ('reportada','devuelta'));

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select using (true);
drop policy if exists tasks_write on public.tasks;
create policy tasks_write on public.tasks for all to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

drop policy if exists certificates_read on public.certificates;
create policy certificates_read on public.certificates for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())));

-- ───────────── Indicadores: solo mediciones verificadas de proyectos reales ─────────────
create or replace function public.public_stats()
returns json language sql stable security definer set search_path = public as $$
  with v as (
    select m.* from public.measurements m join public.projects p on p.id = m.project_id
    where m.status = 'verificada' and not p.is_demo
  ), latest as (   -- supervivencia: solo la última revisión de cada lote
    select distinct on (project_id, coalesce(plot_id::text, '-')) *
    from v where kind = 'revision' order by project_id, coalesce(plot_id::text, '-'), measured_on desc
  ), areas as (    -- superficie: una vez por lote (la mayor medida) para no sumarla en cada visita
    select max(area_m2) as a from v where kind in ('plantacion','superficie') and plot_id is not null and area_m2 is not null group by project_id, plot_id
    union all
    select area_m2 from v where kind in ('plantacion','superficie') and plot_id is null and area_m2 is not null
  ), real_events as (
    select * from public.events where status <> 'Borrador' and not is_demo
  )
  select json_build_object(
    'planted',   coalesce((select sum(planted) from v where kind = 'plantacion'), 0),
    'reviewed',  coalesce((select sum(reviewed) from latest), 0),
    'alive',     coalesce((select sum(alive) from latest), 0),
    'area_m2',   coalesce((select sum(a) from areas), 0),
    'waste_kg',  coalesce((select sum(waste_kg) from v), 0),
    'events',    (select count(*) from real_events),
    'people',    (select count(distinct en.user_id) from public.enrollments en join real_events e on e.id = en.event_id),
    'enrollments', (select count(*) from public.enrollments en join real_events e on e.id = en.event_id),
    'confirmed', (select count(*) from public.enrollments en join real_events e on e.id = en.event_id where en.attendance = 'confirmada'),
    'projects_current', (select count(distinct t.project_id) from public.tasks t join public.projects p on p.id = t.project_id where not p.is_demo and t.status <> 'atendida' and (t.due_on is null or t.due_on >= current_date))
  );
$$;
grant execute on function public.public_stats() to anon, authenticated;

-- Desglose de cada cifra: de dónde sale (proyecto, lote, fecha, criterio).
create or replace function public.indicator_breakdown()
returns table (measurement_id uuid, project_id uuid, project text, plot text, measured_on date, kind text,
               planted integer, reviewed integer, alive integer, area_m2 numeric, waste_kg numeric, method text)
language sql stable security definer set search_path = public as $$
  select m.id, p.id, p.title, pl.name, m.measured_on, m.kind, m.planted, m.reviewed, m.alive, m.area_m2, m.waste_kg, m.method
  from public.measurements m join public.projects p on p.id = m.project_id left join public.plots pl on pl.id = m.plot_id
  where m.status = 'verificada' and not p.is_demo
  order by m.measured_on desc;
$$;
grant execute on function public.indicator_breakdown() to anon, authenticated;

-- ───────────── Datos de demostración coherentes (excluidos de los indicadores reales) ─────────────
insert into public.projects (id, owner_id, title, category, description, goal, town, site_label, lat, lng, goal_plants, goal_area_m2, is_demo) values
 ('00000000-0000-4000-8000-0000000000a1', null, 'Recuperación del Bosque de La Lagunilla', 'Reforestación',
  'Proyecto de ejemplo: recuperación de una ladera con especies nativas, con plantación, riego y revisiones de supervivencia.',
  'Establecer y mantener 200 ejemplares nativos en 500 m².', 'Tulancingo de Bravo', 'Bosque de La Lagunilla', 20.0833, -98.3633, 200, 500, true),
 ('00000000-0000-4000-8000-0000000000a2', null, 'Cuidado del Río Grande', 'Limpieza',
  'Proyecto de ejemplo: limpieza periódica de un tramo del río.', 'Retirar residuos del tramo y mantenerlo limpio.', 'Tulancingo de Bravo', 'Río Grande', 20.0905, -98.3745, null, null, true),
 ('00000000-0000-4000-8000-0000000000a3', null, 'Humedal de Tecocomulco', 'Conservación',
  'Proyecto de ejemplo: conservación del humedal y observación de aves.', 'Proteger el humedal y documentar su estado.', 'Tepeapulco', 'Laguna de Tecocomulco', 19.8667, -98.3917, null, null, true)
on conflict (id) do nothing;

insert into public.plots (id, project_id, name, area_m2) values
 ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'Ladera norte · lote A', 500)
on conflict (id) do nothing;

-- Las jornadas de ejemplo pasan a ser jornadas de un proyecto (sin resultados inventados en eventos futuros).
update public.events set project_id = '00000000-0000-4000-8000-0000000000a1', is_demo = true, plants = 0, survivors = 0, area = 0, waste = 0,
  title = 'Visita de mantenimiento y riego · La Lagunilla', activity = 'Mantenimiento', support_type = 'Riego y mantenimiento', end_time = '11:00',
  location = 'Entrada principal del bosque', lat = 20.0846, lng = -98.3651,
  instructions = 'Llega 10 minutos antes. Lleva agua, gorra y calzado cerrado; las herramientas las ponemos nosotros.',
  materials = 'Guantes, gorra, agua y calzado de campo.'
 where id = '00000000-0000-4000-8000-000000000001';
update public.events set project_id = '00000000-0000-4000-8000-0000000000a2', is_demo = true, plants = 0, survivors = 0, area = 0, waste = 0, activity = 'Limpieza', support_type = 'Brigada general', end_time = '11:00', location = 'Puente del Río Grande'
 where id = '00000000-0000-4000-8000-000000000002';
update public.events set project_id = '00000000-0000-4000-8000-0000000000a3', is_demo = true, plants = 0, survivors = 0, area = 0, waste = 0, activity = 'Conservación', support_type = 'Observación y registro', end_time = '12:00', location = 'Mirador de la laguna'
 where id = '00000000-0000-4000-8000-000000000003';

-- Jornada pasada de plantación, con su historial.
insert into public.events (id, project_id, title, category, organization, town, location, lat, lng, event_date, event_time, end_time, capacity, status, activity, support_type, is_demo, image_url)
values ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-0000000000a1', 'Plantación inicial · La Lagunilla', 'Reforestación', 'Red ambiental comunitaria de Hidalgo',
        'Tulancingo de Bravo', 'Entrada principal del bosque', 20.0846, -98.3651, '2026-09-12', '08:00', '12:00', 120, 'Finalizado', 'Plantación', 'Brigada general', true, 'bosque')
on conflict (id) do nothing;

insert into public.measurements (id, project_id, plot_id, event_id, kind, measured_on, planted, area_m2, method, status, notes) values
 ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000004', 'plantacion', '2026-09-12', 200, 500, 'Conteo de ejemplares al terminar la jornada', 'verificada', 'Dato de demostración'),
 ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', null, 'revision', '2026-10-12', null, null, 'Revisión de 50 ejemplares tomados al azar en el lote A', 'reportada', 'Dato de demostración')
on conflict (id) do nothing;
update public.measurements set reviewed = 50, alive = 42, action_needed = 'riego' where id = '00000000-0000-4000-8000-0000000000c2';

insert into public.tasks (id, project_id, plot_id, measurement_id, event_id, title, kind, due_on, responsible, status) values
 ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-000000000001',
  'Riego del lote A', 'riego', '2027-05-24', 'Equipo de mantenimiento', 'asignada'),
 ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', null, null,
  'Revisión de supervivencia a 90 días', 'revision', '2026-12-12', null, 'abierta')
on conflict (id) do nothing;
