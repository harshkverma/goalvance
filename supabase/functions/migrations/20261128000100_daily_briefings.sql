-- Opt-in daily AI summaries. No client can write generated content or claim jobs.
create table public.briefing_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
create table public.daily_briefings (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_day date not null,
  claimed_at timestamptz not null default now(),
  summary text check (length(summary) <= 1200),
  primary key (user_id, local_day)
);
create index daily_briefings_claimed_idx on public.daily_briefings(claimed_at);
alter table public.briefing_preferences enable row level security;
alter table public.daily_briefings enable row level security;
revoke all on public.briefing_preferences, public.daily_briefings from public, anon, authenticated;
grant select, insert(user_id, enabled), update(user_id, enabled) on public.briefing_preferences to authenticated;
grant select on public.daily_briefings to authenticated;
grant all on public.briefing_preferences, public.daily_briefings to service_role;
create policy briefing_pref_read on public.briefing_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy briefing_pref_insert on public.briefing_preferences for insert to authenticated with check (user_id = (select auth.uid()));
create policy briefing_pref_update on public.briefing_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy briefing_read on public.daily_briefings for select to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.briefing_preferences p where p.user_id = daily_briefings.user_id and p.enabled));

-- Atomic claims: at most 100 attempts per UTC day, once per user's local day.
-- A failed attempt is not retried automatically; free local briefing remains available.
create function public.claim_daily_briefings()
returns table(user_id uuid, local_day date)
language plpgsql security definer set search_path = '' as $$
declare remaining integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(824136731);
  delete from public.daily_briefings b where b.claimed_at < now() - interval '7 days';
  select greatest(0, 100 - count(*)::integer) into remaining
  from public.daily_briefings b where b.claimed_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  return query
  insert into public.daily_briefings as b (user_id, local_day)
  select p.user_id, (now() at time zone coalesce(t.name, 'UTC'))::date
  from public.briefing_preferences p join public.profiles u on u.id = p.user_id
  left join pg_catalog.pg_timezone_names t on t.name = u.timezone
  where p.enabled and u.onboarded and extract(hour from now() at time zone coalesce(t.name, 'UTC')) >= 6
    and exists (select 1 from public.goals g where g.user_id = p.user_id and g.status = 'active')
    and not exists (select 1 from public.daily_briefings old where old.user_id = p.user_id and old.local_day = (now() at time zone coalesce(t.name, 'UTC'))::date)
  order by p.user_id limit least(3, remaining)
  on conflict do nothing returning b.user_id, b.local_day;
end $$;
revoke all on function public.claim_daily_briefings() from public, anon, authenticated;
grant execute on function public.claim_daily_briefings() to service_role;

-- Reset clears saved summaries without erasing the day's quota claims.
create or replace function public.reset_my_data()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  delete from public.goals where user_id = v_uid;
  delete from public.user_badges where user_id = v_uid;
  delete from public.chat_messages where user_id = v_uid;
  update public.profiles set activity_streak = 0, best_activity_streak = 0 where id = v_uid;
  update public.briefing_preferences set enabled = false where user_id = v_uid;
  update public.daily_briefings set summary = null where user_id = v_uid;
end $$;
