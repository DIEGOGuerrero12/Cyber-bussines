-- Yoltlalli · Necesidades ambientales: reporte ciudadano → ofertas de apoyo → coordinación → jornada → resultado.
-- Ejecutar después de 001-006. Idempotente.

-- ───────────── Reportes (necesidades) ─────────────
create table if not exists public.needs (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique default ('NE-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  reporter_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(trim(title)) between 5 and 140),
  description text not null check (char_length(trim(description)) between 10 and 1500),
  town text not null,
  location text,
  lat double precision not null,
  lng double precision not null,
  photo_url text,
  photo_caption text,
  status text not null default 'pendiente' check (status in ('pendiente','buscando','ofrecido','programada','resultado','atendido','rechazada')),
  coordinator_id uuid references public.profiles(id) on delete set null,
  result_note text,
  result_url text,
  review_note text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint needs_in_hidalgo check (lat between 19.59 and 21.41 and lng between -99.87 and -97.97)
);
create index if not exists needs_status_idx on public.needs (status, created_at desc);

-- Qué apoyo hace falta (con cantidad opcional)
create table if not exists public.need_items (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.needs(id) on delete cascade,
  kind text not null check (kind in ('voluntarios','herramientas','transporte','materiales','asesoria','orientacion')),
  label text,
  qty integer check (qty >= 1)
);
create index if not exists need_items_need_idx on public.need_items (need_id);

-- «También lo observé»
create table if not exists public.need_supports (
  need_id uuid not null references public.needs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (need_id, user_id)
);

-- Ofertas de empresas, instituciones o colectivos
create table if not exists public.need_offers (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.needs(id) on delete cascade,
  org_id uuid references public.profiles(id) on delete cascade,
  org_name text,
  mode text not null check (mode in ('coordinar','aportar')),
  kind text not null check (kind in ('voluntarios','herramientas','transporte','materiales','asesoria','orientacion')),
  quantity integer check (quantity >= 1),
  description text not null check (char_length(trim(description)) between 3 and 500),
  due_on date,
  status text not null default 'propuesta' check (status in ('propuesta','aceptada','rechazada')),
  created_at timestamptz not null default now()
);
create index if not exists need_offers_need_idx on public.need_offers (need_id);

-- Línea de tiempo pública
create table if not exists public.need_updates (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.needs(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('estado','oferta','comentario','resultado','observacion')),
  note text not null check (char_length(trim(note)) between 1 and 1000),
  evidence_url text,
  created_at timestamptz not null default now()
);
create index if not exists need_updates_need_idx on public.need_updates (need_id, created_at);

alter table public.events add column if not exists need_id uuid references public.needs(id) on delete set null;

-- ───────────── Reglas ─────────────
create or replace function public.in_system_change() returns boolean language sql stable as $$
  select coalesce(current_setting('yoltlalli.system', true), '') = 'on';
$$;

create or replace function public.check_need_location()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.point_in_hidalgo(new.lat, new.lng) then raise exception 'La ubicación debe estar dentro del estado de Hidalgo'; end if;
  return new;
end $$;
drop trigger if exists needs_location_check on public.needs;
create trigger needs_location_check before insert or update of lat, lng on public.needs for each row execute function public.check_need_location();

-- Quién puede cambiar qué en un reporte
create or replace function public.guard_need()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := (select auth.uid());
begin
  if public.in_system_change() then return new; end if;
  if tg_op = 'INSERT' then
    if uid is not null and not public.is_admin() then
      new.status := 'pendiente'; new.coordinator_id := null; new.is_demo := false; new.review_note := null; new.result_note := null; new.result_url := null; new.reporter_id := uid;
    end if;
    return new;
  end if;
  new.updated_at := now();
  if uid is null or public.is_admin() then return new; end if;
  if old.coordinator_id is not distinct from uid then
    -- la persona coordinadora solo documenta el resultado
    if new.status is distinct from old.status and not (old.status = 'programada' and new.status = 'resultado') then raise exception 'Cambio de estado no permitido'; end if;
    new.folio := old.folio; new.reporter_id := old.reporter_id; new.coordinator_id := old.coordinator_id; new.title := old.title; new.description := old.description;
    new.town := old.town; new.location := old.location; new.lat := old.lat; new.lng := old.lng; new.photo_url := old.photo_url; new.photo_caption := old.photo_caption;
    new.review_note := old.review_note; new.is_demo := old.is_demo;
    return new;
  end if;
  raise exception 'No tienes permiso para modificar este reporte';
end $$;
drop trigger if exists needs_guard on public.needs;
create trigger needs_guard before insert or update on public.needs for each row execute function public.guard_need();

-- Cada cambio de estado queda en la línea de tiempo
create or replace function public.log_need_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare label text;
begin
  if new.status is distinct from old.status then
    label := case new.status
      when 'buscando' then 'Reporte publicado: busca apoyo.'
      when 'ofrecido' then 'Apoyo ofrecido: falta confirmar lo pendiente.'
      when 'programada' then 'Atención programada.'
      when 'resultado' then 'Resultado en revisión: ya se documentó lo realizado.'
      when 'atendido' then 'Atendido: se revisó la evidencia y se publicó el resultado.'
      when 'rechazada' then 'El reporte no se publicó.' || coalesce(' Motivo: ' || new.review_note, '')
      else 'Estado actualizado.' end;
    insert into public.need_updates (need_id, actor_id, kind, note) values (new.id, (select auth.uid()), 'estado', label);
  end if;
  return new;
end $$;
drop trigger if exists needs_log on public.needs;
create trigger needs_log after update on public.needs for each row execute function public.log_need_status();

-- Ofertas: solo organizaciones, solo mientras el reporte acepta apoyo
create or replace function public.guard_offer()
returns trigger language plpgsql security definer set search_path = public as $$
declare n public.needs%rowtype; uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    select * into n from public.needs where id = new.need_id;
    if not found then raise exception 'Reporte no encontrado'; end if;
    if uid is not null and not public.is_admin() then
      if n.status not in ('buscando','ofrecido','programada') then raise exception 'Este reporte ya no recibe propuestas'; end if;
      new.status := 'propuesta'; new.org_id := uid;
    end if;
    if new.org_id is not null then new.org_name := coalesce((select nullif(organization, '') from public.profiles where id = new.org_id), (select full_name from public.profiles where id = new.org_id)); end if;
    return new;
  end if;
  -- actualización: solo cambia el estado de la oferta
  if uid is not null and not public.is_admin() then
    new.need_id := old.need_id; new.org_id := old.org_id; new.org_name := old.org_name; new.mode := old.mode; new.kind := old.kind;
    new.quantity := old.quantity; new.description := old.description; new.due_on := old.due_on;
  end if;
  return new;
end $$;
drop trigger if exists offers_guard on public.need_offers;
create trigger offers_guard before insert or update on public.need_offers for each row execute function public.guard_offer();

create or replace function public.after_offer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('yoltlalli.system', 'on', true);
  update public.needs set status = 'ofrecido' where id = new.need_id and status = 'buscando';
  perform set_config('yoltlalli.system', 'off', true);
  insert into public.need_updates (need_id, actor_id, kind, note)
  values (new.need_id, new.org_id, 'oferta', coalesce(new.org_name, 'Una organización') || (case new.mode when 'coordinar' then ' se ofrece a coordinar la atención.' else ' ofrece ' || coalesce(new.quantity::text || ' ', '') || new.kind || ': ' || new.description end));
  return new;
end $$;
drop trigger if exists offers_after on public.need_offers;
create trigger offers_after after insert on public.need_offers for each row execute function public.after_offer();

-- El administrador confirma quién coordina la atención
create or replace function public.assign_coordinator(p_offer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.need_offers%rowtype;
begin
  if not public.is_admin() then raise exception 'Solo un administrador puede confirmar la coordinación'; end if;
  select * into o from public.need_offers where id = p_offer;
  if not found or o.mode <> 'coordinar' or o.org_id is null then raise exception 'La oferta no es de coordinación'; end if;
  perform set_config('yoltlalli.system', 'on', true);
  update public.needs set coordinator_id = o.org_id, status = case when status in ('buscando','ofrecido') then 'ofrecido' else status end where id = o.need_id;
  perform set_config('yoltlalli.system', 'off', true);
  update public.need_offers set status = 'aceptada' where id = p_offer;
  insert into public.need_updates (need_id, actor_id, kind, note) values (o.need_id, (select auth.uid()), 'estado', 'Coordinación confirmada: ' || coalesce(o.org_name, 'una organización') || ' atenderá este reporte.');
end $$;
grant execute on function public.assign_coordinator(uuid) to authenticated;

-- Una jornada ligada a un reporte la crea quien coordina; al publicarla, la atención queda programada
create or replace function public.check_event_need()
returns trigger language plpgsql security definer set search_path = public as $$
declare n public.needs%rowtype;
begin
  if new.need_id is null then return new; end if;
  select * into n from public.needs where id = new.need_id;
  if not found then raise exception 'Reporte no encontrado'; end if;
  if (select auth.uid()) is not null and not public.is_admin() and n.coordinator_id is distinct from new.organizer_id then
    raise exception 'Solo quien coordina el reporte puede crear su jornada';
  end if;
  return new;
end $$;
drop trigger if exists events_need_check on public.events;
create trigger events_need_check before insert or update of need_id on public.events for each row execute function public.check_event_need();

create or replace function public.after_event_need()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.need_id is not null and new.status = 'Activo' then
    if tg_op = 'UPDATE' then
      if old.status = 'Activo' then return new; end if;
    end if;
    perform set_config('yoltlalli.system', 'on', true);
    update public.needs set status = 'programada' where id = new.need_id and status in ('buscando','ofrecido');
    perform set_config('yoltlalli.system', 'off', true);
    insert into public.need_updates (need_id, actor_id, kind, note)
    values (new.need_id, new.organizer_id, 'estado', 'Jornada programada: ' || new.title || coalesce(' el ' || to_char(new.event_date, 'DD/MM/YYYY'), '') || '.');
  end if;
  return new;
end $$;
drop trigger if exists events_need_after on public.events;
create trigger events_need_after after insert or update on public.events for each row execute function public.after_event_need();

-- ───────────── Seguridad (RLS) ─────────────
alter table public.needs enable row level security;
alter table public.need_items enable row level security;
alter table public.need_supports enable row level security;
alter table public.need_offers enable row level security;
alter table public.need_updates enable row level security;

drop policy if exists needs_read on public.needs;
create policy needs_read on public.needs for select
  using (status not in ('pendiente','rechazada') or reporter_id = (select auth.uid()) or public.is_admin());
drop policy if exists needs_insert on public.needs;
create policy needs_insert on public.needs for insert to authenticated with check (reporter_id = (select auth.uid()));
drop policy if exists needs_update on public.needs;
create policy needs_update on public.needs for update to authenticated
  using (public.is_admin() or coordinator_id = (select auth.uid())) with check (public.is_admin() or coordinator_id = (select auth.uid()));
drop policy if exists needs_delete on public.needs;
create policy needs_delete on public.needs for delete to authenticated
  using (public.is_admin() or (reporter_id = (select auth.uid()) and status = 'pendiente'));

drop policy if exists items_read on public.need_items;
create policy items_read on public.need_items for select using (exists (select 1 from public.needs n where n.id = need_id));
drop policy if exists items_insert on public.need_items;
create policy items_insert on public.need_items for insert to authenticated
  with check (public.is_admin() or exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid()) and n.status = 'pendiente'));

drop policy if exists supports_read on public.need_supports;
create policy supports_read on public.need_supports for select using (exists (select 1 from public.needs n where n.id = need_id));
drop policy if exists supports_insert on public.need_supports;
create policy supports_insert on public.need_supports for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.needs n where n.id = need_id and n.status not in ('pendiente','rechazada')));
drop policy if exists supports_delete on public.need_supports;
create policy supports_delete on public.need_supports for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists offers_read on public.need_offers;
create policy offers_read on public.need_offers for select using (exists (select 1 from public.needs n where n.id = need_id));
drop policy if exists offers_insert on public.need_offers;
create policy offers_insert on public.need_offers for insert to authenticated
  with check (org_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('empresa','institucion')));
drop policy if exists offers_update on public.need_offers;
create policy offers_update on public.need_offers for update to authenticated
  using (public.is_admin() or exists (select 1 from public.needs n where n.id = need_id and n.coordinator_id = (select auth.uid())))
  with check (public.is_admin() or exists (select 1 from public.needs n where n.id = need_id and n.coordinator_id = (select auth.uid())));
drop policy if exists offers_delete on public.need_offers;
create policy offers_delete on public.need_offers for delete to authenticated using (org_id = (select auth.uid()) and status = 'propuesta');

drop policy if exists updates_read on public.need_updates;
create policy updates_read on public.need_updates for select using (exists (select 1 from public.needs n where n.id = need_id));
drop policy if exists updates_insert on public.need_updates;
create policy updates_insert on public.need_updates for insert to authenticated
  with check (actor_id = (select auth.uid()) and (
    kind = 'comentario'
    or (kind = 'resultado' and (public.is_admin() or exists (select 1 from public.needs n where n.id = need_id and n.coordinator_id = (select auth.uid()))))));

-- ───────────── Reporte de demostración (coherente con el ejemplo del diseño) ─────────────
insert into public.needs (id, folio, reporter_id, title, description, town, location, lat, lng, status, is_demo, photo_url)
values ('00000000-0000-4000-8000-0000000000e1', 'NE-2026-DEMO0001', null, 'Residuos acumulados junto al acceso al parque',
        'Los vecinos podemos reunirnos para limpiar el sábado. Nos hacen falta costales y alguien que pueda retirar lo recolectado.',
        'Tulancingo de Bravo', 'Junto al acceso al parque', 20.0868, -98.3702, 'ofrecido', true, 'rio')
on conflict (id) do nothing;
insert into public.need_items (id, need_id, kind, label, qty) values
 ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000e1', 'materiales', 'Costales', 20),
 ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e1', 'transporte', 'Camioneta para retirar lo recolectado', 1),
 ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e1', 'voluntarios', 'Personas voluntarias', 15)
on conflict (id) do nothing;
insert into public.need_offers (id, need_id, org_id, org_name, mode, kind, quantity, description, status) values
 ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e1', null, 'Un comercio local (ejemplo)', 'aportar', 'materiales', 20, 'Aporta 20 costales', 'aceptada')
on conflict (id) do nothing;
insert into public.need_updates (id, need_id, kind, note) values
 ('00000000-0000-4000-8000-0000000000e6', '00000000-0000-4000-8000-0000000000e1', 'estado', 'Reporte publicado: busca apoyo.')
on conflict (id) do nothing;
