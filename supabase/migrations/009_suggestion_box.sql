-- Yoltlalli · Caja de sugerencias: tipo de reporte, tema, urgencia, fecha deseada y contacto privado.
-- Ejecutar después de 001-008. Idempotente.

alter table public.needs add column if not exists kind text not null default 'aviso' check (kind in ('aviso','denuncia','sugerencia'));
alter table public.needs add column if not exists topic text not null default 'otro' check (topic in ('residuos','agua','bosque','fauna','suelo','otro'));
alter table public.needs add column if not exists urgency text not null default 'media' check (urgency in ('baja','media','alta'));
alter table public.needs add column if not exists needed_by date;   -- «¿para cuándo hace falta el apoyo?»
create index if not exists needs_urgency_idx on public.needs (urgency, needed_by);

-- Cómo contactar a quien reportó: solo lo ven esa persona, el administrador y quien coordina la atención
create table if not exists public.need_contacts (
  need_id uuid primary key references public.needs(id) on delete cascade,
  contact text not null check (char_length(trim(contact)) between 3 and 200),
  updated_at timestamptz not null default now()
);
alter table public.need_contacts enable row level security;

drop policy if exists contacts_read on public.need_contacts;
create policy contacts_read on public.need_contacts for select to authenticated
  using (public.can_moderate_need(need_id) or exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid())));
drop policy if exists contacts_insert on public.need_contacts;
create policy contacts_insert on public.need_contacts for insert to authenticated
  with check (exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid())));
drop policy if exists contacts_update on public.need_contacts;
create policy contacts_update on public.need_contacts for update to authenticated
  using (exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid())))
  with check (exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid())));
drop policy if exists contacts_delete on public.need_contacts;
create policy contacts_delete on public.need_contacts for delete to authenticated
  using (exists (select 1 from public.needs n where n.id = need_id and n.reporter_id = (select auth.uid())));

-- Quien coordina no puede cambiar de qué trata el reporte ni su urgencia
create or replace function public.guard_need()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := (select auth.uid());
begin
  if public.in_system_change() then return new; end if;
  if tg_op = 'INSERT' then
    if uid is not null and not public.is_admin() then
      new.status := 'pendiente'; new.coordinator_id := null; new.is_demo := false; new.review_note := null; new.result_note := null; new.result_url := null; new.reporter_id := uid; new.photo_removed_reason := null;
    end if;
    return new;
  end if;
  new.updated_at := now();
  if uid is null or public.is_admin() then return new; end if;
  if old.coordinator_id is not distinct from uid then
    if new.status is distinct from old.status and not (old.status = 'programada' and new.status = 'resultado') then raise exception 'Cambio de estado no permitido'; end if;
    new.folio := old.folio; new.reporter_id := old.reporter_id; new.coordinator_id := old.coordinator_id; new.title := old.title; new.description := old.description;
    new.town := old.town; new.location := old.location; new.lat := old.lat; new.lng := old.lng;
    new.review_note := old.review_note; new.is_demo := old.is_demo;
    new.kind := old.kind; new.topic := old.topic; new.urgency := old.urgency; new.needed_by := old.needed_by;
    if new.photo_url is not null then new.photo_url := old.photo_url; new.photo_caption := old.photo_caption; new.photo_removed_reason := old.photo_removed_reason;
    elsif old.photo_url is not null and char_length(trim(coalesce(new.photo_removed_reason, ''))) < 3 then raise exception 'Explica por qué se quita la fotografía';
    else new.photo_caption := null; end if;
    return new;
  end if;
  raise exception 'No tienes permiso para modificar este reporte';
end $$;

-- El reporte de demostración también dice cuándo y qué tipo es
update public.needs set kind = 'aviso', topic = 'residuos', urgency = 'media', needed_by = null where id = '00000000-0000-4000-8000-0000000000e1';
