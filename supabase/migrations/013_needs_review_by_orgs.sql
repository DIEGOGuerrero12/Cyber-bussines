-- Yoltlalli · La revisión de reportes ciudadanos la hace la organización a quien corresponde (por zona), no solo la administración.
-- Corresponde a una institución o empresa aprobada que atiende el municipio del reporte (profiles.towns).
-- Si ninguna lo atiende, queda para la administración. Ejecutar después de 001-012. Idempotente.

create or replace function public.can_review_need(p_need uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.needs n join public.profiles p on p.id = (select auth.uid())
    where n.id = p_need and p.role in ('empresa','institucion') and p.org_status = 'aprobada' and n.town = any (p.towns));
$$;
grant execute on function public.can_review_need(uuid) to authenticated;

-- Las organizaciones de la zona ven los reportes pendientes y rechazados de su zona
drop policy if exists needs_read on public.needs;
create policy needs_read on public.needs for select
  using (status not in ('pendiente','rechazada') or reporter_id = (select auth.uid()) or public.can_review_need(id));
drop policy if exists needs_update on public.needs;
create policy needs_update on public.needs for update to authenticated
  using (public.can_review_need(id) or coordinator_id = (select auth.uid()))
  with check (public.can_review_need(id) or coordinator_id = (select auth.uid()));

-- Quien revisa solo puede: publicar o rechazar un reporte pendiente, y dar por atendido uno con resultado
-- (si coordina el reporte, solo documenta el resultado: no se revisa a sí misma).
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
  if public.can_review_need(old.id) then
    if not ((old.status = 'pendiente' and new.status in ('buscando','rechazada')) or (old.status = 'resultado' and new.status = 'atendido')) then
      raise exception 'La organización revisora solo publica o rechaza reportes pendientes y da por atendidos los que ya tienen resultado';
    end if;
    if new.status = 'rechazada' and char_length(trim(coalesce(new.review_note, ''))) < 3 then raise exception 'Escribe el motivo para no publicarlo'; end if;
    new.folio := old.folio; new.reporter_id := old.reporter_id; new.coordinator_id := old.coordinator_id; new.title := old.title; new.description := old.description;
    new.town := old.town; new.location := old.location; new.lat := old.lat; new.lng := old.lng; new.is_demo := old.is_demo;
    new.kind := old.kind; new.topic := old.topic; new.urgency := old.urgency; new.needed_by := old.needed_by;
    new.photo_url := old.photo_url; new.photo_caption := old.photo_caption; new.photo_removed_reason := old.photo_removed_reason;
    new.result_note := old.result_note; new.result_url := old.result_url;
    if old.status <> 'pendiente' then new.review_note := old.review_note; end if;
    return new;
  end if;
  raise exception 'No tienes permiso para modificar este reporte';
end $$;

-- Confirmar quién coordina: la organización de la zona (no la propia oferente) o la administración
create or replace function public.assign_coordinator(p_offer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.need_offers%rowtype;
begin
  select * into o from public.need_offers where id = p_offer;
  if not found or o.mode <> 'coordinar' or o.org_id is null then raise exception 'La oferta no es de coordinación'; end if;
  if not public.can_review_need(o.need_id) then raise exception 'Solo la organización de la zona o un administrador puede confirmar la coordinación'; end if;
  if not public.is_admin() and o.org_id = (select auth.uid()) then raise exception 'No puedes confirmar tu propia propuesta: la confirma otra organización o la administración'; end if;
  perform set_config('yoltlalli.system', 'on', true);
  update public.needs set coordinator_id = o.org_id, status = case when status in ('buscando','ofrecido') then 'ofrecido' else status end where id = o.need_id;
  perform set_config('yoltlalli.system', 'off', true);
  update public.need_offers set status = 'aceptada' where id = p_offer;
  insert into public.need_updates (need_id, actor_id, kind, note) values (o.need_id, (select auth.uid()), 'estado', 'Coordinación confirmada: ' || coalesce(o.org_name, 'una organización') || ' atenderá este reporte.');
end $$;
grant execute on function public.assign_coordinator(uuid) to authenticated;
