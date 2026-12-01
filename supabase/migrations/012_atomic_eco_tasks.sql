-- Guarda una jornada activa y sus tareas seleccionadas en una sola transaccion.
create or replace function public.save_event_with_eco_tasks(p_event_id uuid, p_event jsonb, p_new boolean)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  incoming public.events := jsonb_populate_record(null::public.events, p_event);
  previous public.events;
begin
  if actor is null or p_event_id is null or p_new is null
    or incoming.status is distinct from 'Activo' or incoming.project_id is null
    or incoming.event_date is null or jsonb_typeof(incoming.plan->'tasks') is distinct from 'array'
  then
    raise exception 'La jornada necesita un proyecto, una fecha y un plan de tareas.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));
  select * into previous from public.events e where e.id = p_event_id for update;

  if found then
    if previous.organizer_id is distinct from actor then
      raise exception 'No tienes permiso para editar esta jornada.' using errcode = '42501';
    end if;
    -- Si la respuesta de la creacion se perdio, devolver el mismo ID sin publicar otra jornada.
    if p_new then return p_event_id; end if;
    if previous.status = 'Finalizado' then
      raise exception 'La jornada ya fue finalizada.';
    end if;
  elsif not p_new then
    raise exception 'No se encontro la jornada que intentas editar.';
  end if;

  incoming.plan := incoming.plan || '{"tasksCreated":true,"tasksAtomic":true}'::jsonb;

  if p_new then
    insert into public.events (
      id, organizer_id, title, category, organization, description, goal, town, location, lat, lng,
      event_date, event_time, end_time, capacity, materials, image_url, status, project_id, activity,
      support_type, instructions, plan, plan_version, source_post_id, need_id
    ) values (
      p_event_id, actor, incoming.title, incoming.category, incoming.organization, incoming.description, incoming.goal,
      incoming.town, incoming.location, incoming.lat, incoming.lng, incoming.event_date, incoming.event_time,
      incoming.end_time, incoming.capacity, incoming.materials, incoming.image_url, incoming.status, incoming.project_id,
      incoming.activity, incoming.support_type, incoming.instructions, incoming.plan, incoming.plan_version,
      incoming.source_post_id, incoming.need_id
    );
  else
    update public.events set
      title = incoming.title, category = incoming.category, organization = incoming.organization,
      description = incoming.description, goal = incoming.goal, town = incoming.town, location = incoming.location,
      lat = incoming.lat, lng = incoming.lng, event_date = incoming.event_date, event_time = incoming.event_time,
      end_time = incoming.end_time, capacity = incoming.capacity, materials = incoming.materials,
      image_url = incoming.image_url, status = incoming.status, project_id = incoming.project_id,
      activity = incoming.activity, support_type = incoming.support_type, instructions = incoming.instructions,
      plan = incoming.plan, plan_version = incoming.plan_version, source_post_id = incoming.source_post_id,
      need_id = coalesce(incoming.need_id, previous.need_id)
    where id = p_event_id and organizer_id = actor;
    if not found then
      raise exception 'No tienes permiso para guardar esta jornada.' using errcode = '42501';
    end if;
  end if;

  if not coalesce(previous.plan @> '{"tasksAtomic":true}', false)
    or previous.project_id is distinct from incoming.project_id then
    insert into public.tasks (project_id, event_id, title, kind, due_on, responsible, status, created_by)
    select distinct incoming.project_id, p_event_id, btrim(t.title), t.kind, incoming.event_date + t."offsetDays",
      incoming.organization, case when incoming.organization is null then 'abierta' else 'asignada' end, actor
    from jsonb_to_recordset(incoming.plan->'tasks') as t(title text, kind text, "offsetDays" int, selected boolean)
    where t.selected and not exists (
      select 1 from public.tasks existing
      where existing.event_id = p_event_id and existing.project_id = incoming.project_id
        and btrim(existing.title) = btrim(t.title) and existing.kind = t.kind
        and (existing.due_on is not distinct from incoming.event_date + t."offsetDays"
          or (previous.event_date is not null and existing.due_on is not distinct from previous.event_date + t."offsetDays"))
    );
  end if;

  return p_event_id;
end;
$$;

revoke execute on function public.save_event_with_eco_tasks(uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_event_with_eco_tasks(uuid, jsonb, boolean) to authenticated;
