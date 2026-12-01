-- Yoltlalli · cada institución modera lo que ocurre en sus proyectos y jornadas.
-- Ocultar es reversible y deja el motivo visible para quien publicó. Ejecutar después de 001-007. Idempotente.

-- ───────────── Columnas de moderación ─────────────
alter table public.posts add column if not exists hidden boolean not null default false;
alter table public.posts add column if not exists hidden_reason text;
alter table public.posts add column if not exists hidden_by uuid references public.profiles(id) on delete set null;
alter table public.posts add column if not exists hidden_at timestamptz;

alter table public.post_comments add column if not exists hidden boolean not null default false;
alter table public.post_comments add column if not exists hidden_reason text;
alter table public.post_comments add column if not exists hidden_by uuid references public.profiles(id) on delete set null;
alter table public.post_comments add column if not exists hidden_at timestamptz;

alter table public.need_updates add column if not exists hidden boolean not null default false;
alter table public.need_updates add column if not exists hidden_reason text;
alter table public.need_updates add column if not exists hidden_by uuid references public.profiles(id) on delete set null;
alter table public.need_updates add column if not exists hidden_at timestamptz;

alter table public.needs add column if not exists photo_removed_reason text;

-- Siempre se explica por qué se oculta
do $$ begin
  alter table public.posts add constraint posts_hidden_needs_reason check (not hidden or char_length(trim(coalesce(hidden_reason, ''))) >= 3);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.post_comments add constraint post_comments_hidden_needs_reason check (not hidden or char_length(trim(coalesce(hidden_reason, ''))) >= 3);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.need_updates add constraint need_updates_hidden_needs_reason check (not hidden or char_length(trim(coalesce(hidden_reason, ''))) >= 3);
exception when duplicate_object then null; end $$;

-- ───────────── Comentarios y fotos de cada jornada ─────────────
create table if not exists public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  photo_url text,
  photo_caption text,
  hidden boolean not null default false,
  hidden_reason text,
  hidden_by uuid references public.profiles(id) on delete set null,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  constraint event_comments_hidden_needs_reason check (not hidden or char_length(trim(coalesce(hidden_reason, ''))) >= 3)
);
create index if not exists event_comments_event_idx on public.event_comments (event_id, created_at);
alter table public.event_comments enable row level security;

-- ───────────── Quién puede moderar qué ─────────────
create or replace function public.can_moderate_post(p_post uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.posts p join public.projects pr on pr.id = p.project_id where p.id = p_post and pr.owner_id = (select auth.uid()));
$$;
create or replace function public.can_moderate_comment(p_comment uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.post_comments c join public.posts p on p.id = c.post_id join public.projects pr on pr.id = p.project_id where c.id = p_comment and pr.owner_id = (select auth.uid()));
$$;
create or replace function public.can_moderate_need(p_need uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.needs n where n.id = p_need and n.coordinator_id = (select auth.uid()));
$$;
create or replace function public.can_moderate_event(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.events e where e.id = p_event and e.organizer_id = (select auth.uid()));
$$;
create or replace function public.can_comment_event(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events e where e.id = p_event and e.status <> 'Borrador'
    and (e.organizer_id = (select auth.uid()) or exists (select 1 from public.enrollments en where en.event_id = e.id and en.user_id = (select auth.uid()))));
$$;

-- Una sola regla para los cuatro tipos de contenido: la persona autora no toca la moderación;
-- quien modera solo cambia el estado de ocultado (no el contenido).
create or replace function public.guard_moderation()
returns trigger language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid()); moderator boolean := false; owner_id uuid;
begin
  if uid is null then return new; end if;
  if tg_table_name = 'posts' then moderator := public.can_moderate_post(old.id); owner_id := old.author_id;
  elsif tg_table_name = 'post_comments' then moderator := public.can_moderate_comment(old.id); owner_id := old.author_id;
  elsif tg_table_name = 'need_updates' then moderator := public.can_moderate_need(old.need_id); owner_id := old.actor_id;
  elsif tg_table_name = 'event_comments' then moderator := public.can_moderate_event(old.event_id); owner_id := old.author_id;
  end if;
  if not moderator then
    new.hidden := old.hidden; new.hidden_reason := old.hidden_reason; new.hidden_by := old.hidden_by; new.hidden_at := old.hidden_at;
    return new;
  end if;
  if tg_table_name = 'posts' then
    if owner_id is distinct from uid then new.body := old.body; new.kind := old.kind; new.town := old.town; new.project_id := old.project_id; new.status := old.status; end if;
  elsif tg_table_name = 'post_comments' then new.body := old.body;
  elsif tg_table_name = 'need_updates' then new.note := old.note; new.evidence_url := old.evidence_url; new.kind := old.kind;
  elsif tg_table_name = 'event_comments' then new.body := old.body; new.photo_url := old.photo_url; new.photo_caption := old.photo_caption;
  end if;
  if new.hidden is distinct from old.hidden then
    new.hidden_by := uid; new.hidden_at := case when new.hidden then now() else null end;
    if not new.hidden then new.hidden_reason := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists posts_moderation on public.posts;
create trigger posts_moderation before update on public.posts for each row execute function public.guard_moderation();
drop trigger if exists post_comments_moderation on public.post_comments;
create trigger post_comments_moderation before update on public.post_comments for each row execute function public.guard_moderation();
drop trigger if exists need_updates_moderation on public.need_updates;
create trigger need_updates_moderation before update on public.need_updates for each row execute function public.guard_moderation();
drop trigger if exists event_comments_moderation on public.event_comments;
create trigger event_comments_moderation before update on public.event_comments for each row execute function public.guard_moderation();

-- Quien coordina un reporte también puede quitar la fotografía (el resto del reporte no cambia)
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
    -- la foto solo puede quitarse (nunca cambiarse por otra) y debe explicarse
    if new.photo_url is not null then new.photo_url := old.photo_url; new.photo_caption := old.photo_caption; new.photo_removed_reason := old.photo_removed_reason;
    elsif old.photo_url is not null and char_length(trim(coalesce(new.photo_removed_reason, ''))) < 3 then raise exception 'Explica por qué se quita la fotografía';
    else new.photo_caption := null; end if;
    return new;
  end if;
  raise exception 'No tienes permiso para modificar este reporte';
end $$;

-- ───────────── Políticas ─────────────
-- Foro: lo oculto solo lo ve quien lo publicó y quienes moderan
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (not hidden or author_id = (select auth.uid()) or public.can_moderate_post(id));
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update to authenticated
  using (author_id = (select auth.uid()) or public.can_moderate_post(id)) with check (author_id = (select auth.uid()) or public.can_moderate_post(id));

drop policy if exists comments_read on public.post_comments;
create policy comments_read on public.post_comments for select using (not hidden or author_id = (select auth.uid()) or public.can_moderate_comment(id));
drop policy if exists comments_update on public.post_comments;
create policy comments_update on public.post_comments for update to authenticated using (public.can_moderate_comment(id)) with check (public.can_moderate_comment(id));
drop policy if exists comments_delete on public.post_comments;
create policy comments_delete on public.post_comments for delete to authenticated using (author_id = (select auth.uid()) or public.can_moderate_comment(id));

-- Seguimiento de reportes: comentarios ocultables por quien coordina
drop policy if exists updates_read on public.need_updates;
create policy updates_read on public.need_updates for select
  using (exists (select 1 from public.needs n where n.id = need_id) and (not hidden or actor_id = (select auth.uid()) or public.can_moderate_need(need_id)));
drop policy if exists updates_moderate on public.need_updates;
create policy updates_moderate on public.need_updates for update to authenticated
  using (kind = 'comentario' and public.can_moderate_need(need_id)) with check (kind = 'comentario' and public.can_moderate_need(need_id));

-- Comentarios de la jornada: participantes y organización; modera la organización
drop policy if exists event_comments_read on public.event_comments;
create policy event_comments_read on public.event_comments for select
  using (exists (select 1 from public.events e where e.id = event_id and (e.status <> 'Borrador' or e.organizer_id = (select auth.uid())))
         and (not hidden or author_id = (select auth.uid()) or public.can_moderate_event(event_id)));
drop policy if exists event_comments_insert on public.event_comments;
create policy event_comments_insert on public.event_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and hidden = false and public.can_comment_event(event_id));
drop policy if exists event_comments_moderate on public.event_comments;
create policy event_comments_moderate on public.event_comments for update to authenticated
  using (public.can_moderate_event(event_id)) with check (public.can_moderate_event(event_id));
drop policy if exists event_comments_delete on public.event_comments;
create policy event_comments_delete on public.event_comments for delete to authenticated
  using (author_id = (select auth.uid()) or public.can_moderate_event(event_id));

-- La organización puede quitar a una persona de su jornada
drop policy if exists enrollments_organizer_delete on public.enrollments;
create policy enrollments_organizer_delete on public.enrollments for delete to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())));
