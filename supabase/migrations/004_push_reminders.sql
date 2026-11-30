create table public.push_subscriptions (
  endpoint text primary key check (length(endpoint) between 25 and 2048),
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$')
);

create index push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
create policy push_own_device on public.push_subscriptions
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.push_event_deliveries (
  endpoint text not null references public.push_subscriptions(endpoint) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  event_start timestamptz not null,
  lease_until timestamptz not null,
  sent_at timestamptz,
  primary key (endpoint, event_id, event_start)
);

alter table public.push_event_deliveries enable row level security;
revoke all on public.push_event_deliveries from anon, authenticated;
grant select, update on public.push_event_deliveries to service_role;

-- Claim pending reminders once per enrolled device and event start time.
create function public.claim_push_reminders()
returns table (
  endpoint text, p256dh text, auth_secret text, event_id uuid,
  event_start timestamptz, lease_until timestamptz, title text, town text
)
language sql security definer set search_path = '' as $$
  with candidates as (
    select s.endpoint, e.id as event_id,
      (e.event_date + e.event_time) at time zone 'America/Mexico_City' as event_start,
      e.title, e.town, s.p256dh, s.auth_secret
    from public.events e
    join public.enrollments en on en.event_id = e.id
    join public.push_subscriptions s on s.user_id = en.user_id
    where e.status = 'Activo'
      and (e.event_date + e.event_time) at time zone 'America/Mexico_City'
        between now() + interval '1 minute' and now() + interval '24 hours'
  ), pending as (
    select c.*
    from candidates c
    left join public.push_event_deliveries d using (endpoint, event_id, event_start)
    where d.endpoint is null or (d.sent_at is null and d.lease_until < now())
    order by c.event_start, c.event_id, c.endpoint
    limit 50
  ), claimed as (
    insert into public.push_event_deliveries as d (endpoint, event_id, event_start, lease_until)
    select p.endpoint, p.event_id, p.event_start, now() + interval '15 minutes'
    from pending p
    on conflict on constraint push_event_deliveries_pkey do update
      set lease_until = excluded.lease_until
      where d.sent_at is null and d.lease_until < now()
    returning d.endpoint, d.event_id, d.event_start, d.lease_until
  )
  select c.endpoint, p.p256dh, p.auth_secret, c.event_id, c.event_start, c.lease_until, p.title, p.town
  from claimed c join pending p using (endpoint, event_id, event_start)
$$;

revoke execute on function public.claim_push_reminders() from public, anon, authenticated;
grant execute on function public.claim_push_reminders() to service_role;
