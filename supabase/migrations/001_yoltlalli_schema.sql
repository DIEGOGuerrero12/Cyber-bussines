-- Yoltlalli Hidalgo · esquema inicial
-- Pega este archivo completo en Supabase > SQL Editor > Run (proyecto ulbzylgoqfusredzsvbm).
-- Es idempotente: puedes ejecutarlo más de una vez.

create extension if not exists pgcrypto;

-- ───────────────────────── Perfiles ─────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'ciudadano' check (role in ('ciudadano','empresa','institucion')),
  organization text,
  created_at timestamptz not null default now()
);

-- Crea el perfil automáticamente al registrarse (el rol viene de los metadatos del registro).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'ciudadano');
begin
  if r not in ('ciudadano','empresa','institucion') then r := 'ciudadano'; end if;
  insert into public.profiles (id, full_name, role, organization)
  values (new.id,
          left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), 120),
          r,
          left(nullif(trim(new.raw_user_meta_data->>'organization'), ''), 160))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── Eventos ─────────────────────────
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(trim(title)) between 3 and 140),
  category text not null check (category in ('Reforestación','Limpieza','Conservación')),
  organization text,
  description text,
  goal text,
  town text not null default '',
  location text,
  lat double precision,
  lng double precision,
  event_date date,
  event_time time,
  capacity integer not null default 30 check (capacity between 1 and 100000),
  materials text,
  image_url text,
  status text not null default 'Borrador' check (status in ('Borrador','Activo','Finalizado')),
  plants integer not null default 0 check (plants >= 0),
  survivors integer not null default 0 check (survivors >= 0),
  area numeric not null default 0 check (area >= 0),
  waste numeric not null default 0 check (waste >= 0),
  created_at timestamptz not null default now(),
  -- Solo ubicaciones dentro del estado de Hidalgo (caja envolvente)
  constraint events_in_hidalgo check (
    (lat is null and lng is null) or
    (lat between 19.59 and 21.41 and lng between -99.87 and -97.97)
  ),
  constraint events_published_complete check (
    status = 'Borrador' or (town <> '' and event_date is not null and event_time is not null)
  ),
  constraint events_survivors_le_plants check (survivors <= plants)
);
create index if not exists events_status_date_idx on public.events (status, event_date);
create index if not exists events_organizer_idx on public.events (organizer_id);

-- ───────────────────────── Inscripciones y favoritos ─────────────────────────
create table if not exists public.enrollments (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.favorites (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Valida cupo y estado al inscribirse (a prueba de condiciones de carrera).
create or replace function public.check_enrollment()
returns trigger language plpgsql security definer set search_path = public as $$
declare ev public.events%rowtype; taken integer;
begin
  select * into ev from public.events where id = new.event_id for update;
  if not found or ev.status <> 'Activo' then raise exception 'La inscripción está cerrada para este evento'; end if;
  select count(*) into taken from public.enrollments where event_id = new.event_id;
  if taken >= ev.capacity then raise exception 'Este evento ya no tiene cupo'; end if;
  return new;
end $$;
drop trigger if exists enrollments_check on public.enrollments;
create trigger enrollments_check before insert on public.enrollments
  for each row execute function public.check_enrollment();

-- ───────────────────────── Bitácora del evento ─────────────────────────
create table if not exists public.event_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  note text not null check (char_length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Comunidad ─────────────────────────
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at);

-- ───────────────────────── Estadísticas públicas ─────────────────────────
create or replace function public.public_stats()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'plants', coalesce((select sum(plants) from events where status <> 'Borrador'), 0),
    'events', (select count(*) from events where status <> 'Borrador'),
    'volunteers', (select count(distinct user_id) from enrollments),
    'area_m2', coalesce((select sum(area) from events where status <> 'Borrador'), 0)
  );
$$;
grant execute on function public.public_stats() to anon, authenticated;

-- ───────────────────────── Seguridad (RLS) ─────────────────────────
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.enrollments enable row level security;
alter table public.favorites enable row level security;
alter table public.event_logs enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;

-- profiles: nombre y rol son públicos (se muestran en publicaciones); solo editas el tuyo.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (true);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()) and role = (select role from public.profiles where id = (select auth.uid())));

-- events: los publicados son públicos; los borradores solo los ve su organizador.
drop policy if exists events_read on public.events;
create policy events_read on public.events for select
  using (status <> 'Borrador' or organizer_id = (select auth.uid()));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (organizer_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('empresa','institucion')));
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (organizer_id = (select auth.uid())) with check (organizer_id = (select auth.uid()));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using (organizer_id = (select auth.uid()) and status = 'Borrador');

-- enrollments: cada persona ve y gestiona las suyas; el organizador ve las de sus eventos.
drop policy if exists enrollments_read on public.enrollments;
create policy enrollments_read on public.enrollments for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())));
drop policy if exists enrollments_insert on public.enrollments;
create policy enrollments_insert on public.enrollments for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists enrollments_delete on public.enrollments;
create policy enrollments_delete on public.enrollments for delete to authenticated using (user_id = (select auth.uid()));

-- favorites: privados.
drop policy if exists favorites_all on public.favorites;
create policy favorites_all on public.favorites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- event_logs: lectura pública de eventos publicados; escribe solo el organizador.
drop policy if exists logs_read on public.event_logs;
create policy logs_read on public.event_logs for select
  using (exists (select 1 from public.events e where e.id = event_id and (e.status <> 'Borrador' or e.organizer_id = (select auth.uid()))));
drop policy if exists logs_insert on public.event_logs;
create policy logs_insert on public.event_logs for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.events e where e.id = event_id and e.organizer_id = (select auth.uid())));

-- comunidad
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (true);
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated using (author_id = (select auth.uid()));

drop policy if exists likes_read on public.post_likes;
create policy likes_read on public.post_likes for select using (true);
drop policy if exists likes_insert on public.post_likes;
create policy likes_insert on public.post_likes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists likes_delete on public.post_likes;
create policy likes_delete on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists comments_read on public.post_comments;
create policy comments_read on public.post_comments for select using (true);
drop policy if exists comments_insert on public.post_comments;
create policy comments_insert on public.post_comments for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists comments_delete on public.post_comments;
create policy comments_delete on public.post_comments for delete to authenticated using (author_id = (select auth.uid()));

-- ───────────────────────── Almacenamiento de portadas ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "event images upload" on storage.objects;
create policy "event images upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "event images delete" on storage.objects;
create policy "event images delete" on storage.objects for delete to authenticated
  using (bucket_id = 'event-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- (la lectura es pública porque el bucket es público)

-- ───────────────────────── Eventos de ejemplo ─────────────────────────
insert into public.events (id, title, category, organization, description, goal, town, location, lat, lng, event_date, event_time, capacity, materials, image_url, status, plants, survivors, area, waste)
values
 ('00000000-0000-4000-8000-000000000001','Reforestación del Bosque de La Lagunilla','Reforestación','Red ambiental comunitaria de Hidalgo',null,null,'Tulancingo de Bravo','Bosque de La Lagunilla',20.0833,-98.3633,'2027-05-24','08:00',120,null,'bosque','Activo',200,170,500,85),
 ('00000000-0000-4000-8000-000000000002','Jornada de limpieza Río Grande','Limpieza','Red ambiental comunitaria de Hidalgo',null,null,'Tulancingo de Bravo','Río Grande',20.0905,-98.3745,'2027-06-01','08:00',100,null,'rio','Activo',0,0,0,120),
 ('00000000-0000-4000-8000-000000000003','Rescate del Humedal de Tecocomulco','Conservación','Red ambiental comunitaria de Hidalgo',null,null,'Tepeapulco','Laguna de Tecocomulco',19.8667,-98.3917,'2027-06-08','08:00',120,null,'humedal','Activo',0,0,0,0)
on conflict (id) do nothing;
