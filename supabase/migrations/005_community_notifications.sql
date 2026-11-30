alter table public.push_subscriptions add column community_enabled_since timestamptz;

create table public.comment_likes (
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (comment_id, user_id)
);

alter table public.comment_likes enable row level security;
grant select on public.comment_likes to anon, authenticated;
grant insert, delete on public.comment_likes to authenticated;
create policy comment_likes_read on public.comment_likes for select using (true);
create policy comment_likes_add on public.comment_likes for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy comment_likes_remove on public.comment_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create table public.community_activity (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post', 'comment', 'comment_like')),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  comment_id uuid references public.post_comments(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index community_activity_created_idx on public.community_activity(created_at desc);
create unique index community_activity_comment_like_idx on public.community_activity(actor_id, comment_id)
  where kind = 'comment_like';
alter table public.community_activity enable row level security;
revoke all on public.community_activity from anon, authenticated;
grant select on public.community_activity to authenticated, service_role;
create policy community_activity_read on public.community_activity for select to authenticated
  using (actor_id <> (select auth.uid()) and (recipient_id is null or recipient_id = (select auth.uid())));

create function public.record_community_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'posts' then
    insert into public.community_activity(kind, actor_id, post_id)
    values ('post', new.author_id, new.id);
  elsif tg_table_name = 'post_comments' then
    insert into public.community_activity(kind, actor_id, recipient_id, post_id, comment_id)
    select 'comment', new.author_id, p.author_id, p.id, new.id
    from public.posts p where p.id = new.post_id and p.author_id <> new.author_id;
  else
    insert into public.community_activity(kind, actor_id, recipient_id, post_id, comment_id)
    select 'comment_like', new.user_id, c.author_id, c.post_id, c.id
    from public.post_comments c where c.id = new.comment_id and c.author_id <> new.user_id
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.record_community_activity() from public, anon, authenticated;
create trigger notify_new_post after insert on public.posts
  for each row execute function public.record_community_activity();
create trigger notify_new_comment after insert on public.post_comments
  for each row execute function public.record_community_activity();
create trigger notify_comment_like after insert on public.comment_likes
  for each row execute function public.record_community_activity();

create table public.push_community_deliveries (
  endpoint text not null references public.push_subscriptions(endpoint) on delete cascade,
  activity_id uuid not null references public.community_activity(id) on delete cascade,
  lease_until timestamptz not null,
  sent_at timestamptz,
  primary key (endpoint, activity_id)
);

alter table public.push_community_deliveries enable row level security;
revoke all on public.push_community_deliveries from anon, authenticated;
grant select, update on public.push_community_deliveries to service_role;

create function public.claim_push_community()
returns table (
  endpoint text, p256dh text, auth_secret text, activity_id uuid,
  post_id uuid, comment_id uuid, kind text, lease_until timestamptz
)
language sql security definer set search_path = '' as $$
  with pending as (
    select s.endpoint, s.p256dh, s.auth_secret, a.id as activity_id, a.post_id, a.comment_id, a.kind
    from public.community_activity a
    join public.push_subscriptions s on s.community_enabled_since <= a.created_at and s.user_id <> a.actor_id
      and (a.recipient_id is null or a.recipient_id = s.user_id)
    left join public.push_community_deliveries d on d.activity_id = a.id and d.endpoint = s.endpoint
    where a.created_at >= now() - interval '1 hour'
      and (d.endpoint is null or (d.sent_at is null and d.lease_until < now()))
      and (a.kind <> 'comment_like' or exists (
        select 1 from public.comment_likes l where l.comment_id = a.comment_id and l.user_id = a.actor_id
      ))
    order by a.created_at, a.id, s.endpoint
    limit 50
  ), claimed as (
    insert into public.push_community_deliveries as d(endpoint, activity_id, lease_until)
    select p.endpoint, p.activity_id, now() + interval '15 minutes'
    from pending p
    on conflict on constraint push_community_deliveries_pkey do update
      set lease_until = excluded.lease_until
      where d.sent_at is null and d.lease_until < now()
    returning d.endpoint, d.activity_id, d.lease_until
  )
  select c.endpoint, p.p256dh, p.auth_secret, c.activity_id, p.post_id, p.comment_id, p.kind, c.lease_until
  from claimed c join pending p using (endpoint, activity_id)
$$;
revoke execute on function public.claim_push_community() from public, anon, authenticated;
grant execute on function public.claim_push_community() to service_role;

create function public.set_community_push(device_endpoint text, enabled boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.push_subscriptions
  set community_enabled_since = case when enabled then coalesce(community_enabled_since, now()) else null end
  where endpoint = device_endpoint and user_id = (select auth.uid());
  if not found then raise exception 'No existe una suscripción activa en este dispositivo'; end if;
end;
$$;
revoke execute on function public.set_community_push(text, boolean) from public, anon;
grant execute on function public.set_community_push(text, boolean) to authenticated;
