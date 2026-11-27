-- =============================================================================
-- Goalvance — initial schema
-- Goals & habits, check-ins, server-computed streaks, badges, AI credits.
--
-- Design principles
--   * The server is the source of truth for streaks, badges and credits.
--     Clients can only write "intent" columns (titles, targets, check-ins);
--     derived columns are protected with column-level privileges + RLS.
--   * Every security definer function pins search_path = '' and qualifies names.
--   * RLS policies use (select auth.uid()) so Postgres evaluates it once per query.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- App configuration (tunable without a deploy)
-- -----------------------------------------------------------------------------
create table public.app_config (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_config (key, value) values
  ('free_monthly_credits', '30'),   -- free AI messages per calendar month
  ('signup_bonus_credits', '10'),   -- one-off bonus credits on signup
  ('ad_reward_credits',    '3'),    -- credits per rewarded ad
  ('ad_daily_cap',         '5'),    -- max rewarded ads per user per UTC day
  ('max_active_goals',     '50');

create or replace function public.config_int(p_key text)
returns int
language sql stable
set search_path = ''
as $$ select (value #>> '{}')::int from public.app_config where key = p_key $$;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.is_valid_timezone(tz text)
returns boolean
language sql stable
set search_path = ''
as $$ select exists (select 1 from pg_catalog.pg_timezone_names where name = tz) $$;

-- Maps a date to a monotonically increasing integer per period so that
-- consecutive periods differ by exactly 1 (used for streak "islands").
create or replace function public.period_index(d date, p text)
returns int
language sql immutable
set search_path = ''
as $$
  select case p
    when 'daily'   then (d - date '2000-01-03')               -- 2000-01-03 is a Monday
    when 'weekly'  then (d - date '2000-01-03') / 7            -- ISO weeks (Mon start)
    when 'monthly' then (extract(year from d)::int * 12 + extract(month from d)::int)
  end
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

-- -----------------------------------------------------------------------------
-- Profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  display_name          text check (char_length(display_name) <= 60),
  avatar_url            text check (char_length(avatar_url) <= 1024),
  timezone              text not null default 'UTC',
  -- Credits: free credits reset monthly, bonus credits (ads/purchases) never expire.
  free_credits          int  not null default 0 check (free_credits >= 0),
  bonus_credits         int  not null default 0 check (bonus_credits >= 0),
  free_period_start     date,
  -- Activity streak: consecutive days with at least one check-in on any goal.
  activity_streak       int  not null default 0,
  best_activity_streak  int  not null default 0,
  onboarded             boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.validate_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_valid_timezone(new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;

create trigger profiles_validate before insert or update of timezone on public.profiles
  for each row execute function public.validate_profile();

-- -----------------------------------------------------------------------------
-- Goals
--   kind = 'habit'  : recurring (gym 3x/week, 10k steps/day, meditate daily)
--   kind = 'target' : cumulative toward a number (save $60k for a house),
--                     optionally with a cadence (save $1,000/month) for streaks.
-- -----------------------------------------------------------------------------
create table public.goals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title           text not null check (char_length(title) between 1 and 80),
  description     text check (char_length(description) <= 500),
  emoji           text check (char_length(emoji) <= 16),
  color           text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  category        text not null default 'other' check (category in
                    ('fitness','mindfulness','health','learning','work','finance','creative','social','other')),
  kind            text not null check (kind in ('habit','target')),
  unit            text not null default 'times' check (char_length(unit) between 1 and 24),
  period          text check (period in ('daily','weekly','monthly')),
  period_target   numeric(14,2) check (period_target > 0),
  target_value    numeric(14,2) check (target_value > 0),
  start_value     numeric(14,2) not null default 0,
  deadline        date,
  plan            jsonb not null default '{}'::jsonb,       -- AI-generated plan (milestones, tips)
  reminder_time   time,                                      -- local time, scheduled on device
  status          text not null default 'active' check (status in ('active','paused','completed','archived')),
  -- Derived (server-maintained) ------------------------------------------------
  progress_total  numeric(14,2) not null default 0,
  current_streak  int not null default 0,
  best_streak     int not null default 0,
  last_check_in   date,
  completed_at    timestamptz,
  created_by_ai   boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint habit_needs_cadence check (kind <> 'habit'  or (period is not null and period_target is not null)),
  constraint target_needs_value  check (kind <> 'target' or target_value is not null),
  constraint cadence_pair        check ((period is null) = (period_target is null))
);

create index goals_user_status_idx on public.goals (user_id, status);

create trigger goals_updated_at before update on public.goals
  for each row execute function public.set_updated_at();

create or replace function public.enforce_goal_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.goals
        where user_id = new.user_id and status in ('active','paused'))
     >= public.config_int('max_active_goals') then
    raise exception 'goal_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger goals_limit before insert on public.goals
  for each row execute function public.enforce_goal_limit();

-- -----------------------------------------------------------------------------
-- Check-ins (progress logs)
-- -----------------------------------------------------------------------------
create table public.check_ins (
  id          uuid primary key default gen_random_uuid(),
  goal_id     uuid not null references public.goals (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  local_date  date not null,               -- the user's calendar day the progress belongs to
  amount      numeric(14,2) not null default 1 check (amount <> 0 and abs(amount) < 1e12),
  note        text check (char_length(note) <= 280),
  created_at  timestamptz not null default now()
);

create index check_ins_goal_date_idx on public.check_ins (goal_id, local_date);
create index check_ins_user_date_idx on public.check_ins (user_id, local_date);

-- Prevent streak gaming: only today or up to 2 days back (in the user's timezone),
-- and the goal must belong to the same user.
create or replace function public.validate_check_in()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tz    text;
  v_today date;
  v_owner uuid;
  v_kind  text;
begin
  select g.user_id, g.kind into v_owner, v_kind from public.goals g where g.id = new.goal_id;
  if v_owner is null or v_owner <> new.user_id then
    raise exception 'goal not found' using errcode = 'P0002';
  end if;
  if new.amount < 0 and v_kind <> 'target' then
    raise exception 'negative amounts are only allowed for target goals' using errcode = '22023';
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  v_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;
  if new.local_date > v_today or new.local_date < v_today - 2 then
    raise exception 'check-ins can only be logged for today or the previous 2 days'
      using errcode = '22023';
  end if;
  return new;
end $$;

create trigger check_ins_validate before insert or update of local_date, amount, goal_id on public.check_ins
  for each row execute function public.validate_check_in();

-- -----------------------------------------------------------------------------
-- Badges
-- -----------------------------------------------------------------------------
create table public.badge_definitions (
  code        text primary key,
  name        text not null,
  description text not null,
  tier        text not null check (tier in ('bronze','silver','gold','platinum','diamond')),
  period      text check (period in ('daily','weekly','monthly')),  -- null = special badge
  threshold   int,                                                   -- streak length in periods
  icon        text not null,                                         -- Ionicons name
  sort_order  int not null
);

insert into public.badge_definitions (code, name, description, tier, period, threshold, icon, sort_order) values
  -- Special
  ('first_goal',     'Day One',          'Created your first goal',                 'bronze',   null, null, 'flag',            1),
  ('first_checkin',  'First Step',       'Logged your first check-in',              'bronze',   null, null, 'footsteps',       2),
  ('goal_completed', 'Finisher',         'Reached a target goal',                   'gold',     null, null, 'trophy',          3),
  -- Daily streaks
  ('streak_d_3',     'Spark',            '3-day streak',                            'bronze',   'daily',   3,    'flame',     10),
  ('streak_d_7',     'One Week Wonder',  '7-day streak',                            'bronze',   'daily',   7,    'flame',     11),
  ('streak_d_10',    'Perfect Ten',      '10-day streak',                           'silver',   'daily',   10,   'flame',     12),
  ('streak_d_14',    'Fortnight',        '14-day streak',                           'silver',   'daily',   14,   'flame',     13),
  ('streak_d_30',    'Monthly Master',   '30-day streak',                           'gold',     'daily',   30,   'medal',     14),
  ('streak_d_60',    'Locked In',        '60-day streak',                           'gold',     'daily',   60,   'medal',     15),
  ('streak_d_100',   'Centurion',        '100-day streak',                          'platinum', 'daily',   100,  'shield-checkmark', 16),
  ('streak_d_180',   'Half-Year Hero',   '180-day streak',                          'platinum', 'daily',   180,  'shield-checkmark', 17),
  ('streak_d_365',   'Year of Grit',     '365-day streak',                          'diamond',  'daily',   365,  'diamond',   18),
  ('streak_d_730',   'Two-Year Titan',   '2-year streak',                           'diamond',  'daily',   730,  'diamond',   19),
  ('streak_d_1095',  'Three-Year Legend','3-year streak',                           'diamond',  'daily',   1095, 'diamond',   20),
  ('streak_d_1825',  'Five-Year Icon',   '5-year streak',                           'diamond',  'daily',   1825, 'planet',    21),
  -- Weekly streaks
  ('streak_w_2',     'Back-to-Back',     '2 weeks in a row',                        'bronze',   'weekly',  2,    'calendar',  30),
  ('streak_w_4',     'Month of Weeks',   '4 weeks in a row',                        'silver',   'weekly',  4,    'calendar',  31),
  ('streak_w_12',    'Quarter Strong',   '12 weeks in a row',                       'gold',     'weekly',  12,   'medal',     32),
  ('streak_w_26',    'Half-Year Hero',   '26 weeks in a row',                       'platinum', 'weekly',  26,   'shield-checkmark', 33),
  ('streak_w_52',    'Year of Grit',     '52 weeks in a row',                       'diamond',  'weekly',  52,   'diamond',   34),
  ('streak_w_104',   'Two-Year Titan',   '104 weeks in a row',                      'diamond',  'weekly',  104,  'diamond',   35),
  -- Monthly streaks (e.g. savings)
  ('streak_m_3',     'Quarterly',        '3 months in a row',                       'silver',   'monthly', 3,    'calendar',  40),
  ('streak_m_6',     'Steady Hand',      '6 months in a row',                       'gold',     'monthly', 6,    'medal',     41),
  ('streak_m_12',    'Year of Grit',     '12 months in a row',                      'diamond',  'monthly', 12,   'diamond',   42),
  ('streak_m_24',    'Two-Year Titan',   '24 months in a row',                      'diamond',  'monthly', 24,   'diamond',   43);

create table public.user_badges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  goal_id     uuid references public.goals (id) on delete set null,
  goal_title  text,                                -- snapshot so badges survive goal deletion
  badge_code  text not null references public.badge_definitions (code),
  earned_at   timestamptz not null default now(),
  constraint user_badges_unique unique nulls not distinct (user_id, goal_id, badge_code)
);

create index user_badges_user_idx on public.user_badges (user_id, earned_at desc);

-- -----------------------------------------------------------------------------
-- Streak + progress engine
-- -----------------------------------------------------------------------------
create or replace function public.recompute_goal(p_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g          public.goals%rowtype;
  v_tz       text;
  v_today    date;
  v_today_ix int;
  v_cur      int := 0;
  v_best     int := 0;
  v_total    numeric(14,2);
  v_last     date;
  v_count    int;
begin
  select * into g from public.goals where id = p_goal_id for update;
  if not found then return; end if;

  select timezone into v_tz from public.profiles where id = g.user_id;
  v_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;

  select coalesce(sum(amount), 0), max(local_date), count(*)
    into v_total, v_last, v_count
    from public.check_ins where goal_id = p_goal_id;

  if g.period is not null then
    v_today_ix := public.period_index(v_today, g.period);

    with met as (
      select public.period_index(local_date, g.period) as ix
        from public.check_ins
       where goal_id = p_goal_id
       group by 1
      having sum(amount) >= g.period_target
    ), islands as (
      select ix, ix - row_number() over (order by ix) as grp from met
    ), runs as (
      select max(ix) as last_ix, count(*)::int as len from islands group by grp
    )
    select coalesce(max(len), 0),
           -- the streak is alive if its run ends in the current or previous period
           coalesce(max(len) filter (where last_ix >= v_today_ix - 1), 0)
      into v_best, v_cur
      from runs;
  end if;

  update public.goals
     set progress_total = v_total,
         current_streak = v_cur,
         best_streak    = greatest(g.best_streak, v_best),
         last_check_in  = v_last
   where id = p_goal_id;

  -- Streak badges (never revoked once earned)
  if g.period is not null then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    select g.user_id, g.id, g.title, d.code
      from public.badge_definitions d
     where d.period = g.period and d.threshold <= greatest(g.best_streak, v_best)
    on conflict on constraint user_badges_unique do nothing;
  end if;

  if v_count > 0 then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (g.user_id, null, null, 'first_checkin')
    on conflict on constraint user_badges_unique do nothing;
  end if;

  -- Target completion
  if g.kind = 'target' and g.status = 'active' and g.start_value + v_total >= g.target_value then
    update public.goals set status = 'completed', completed_at = now() where id = p_goal_id;
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (g.user_id, g.id, g.title, 'goal_completed')
    on conflict on constraint user_badges_unique do nothing;
  end if;

  perform public.recompute_activity_streak(g.user_id);
end $$;

create or replace function public.recompute_activity_streak(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_cur   int;
  v_best  int;
begin
  select (now() at time zone timezone)::date into v_today from public.profiles where id = p_user_id;
  if v_today is null then return; end if;

  with days as (
    select distinct local_date as d from public.check_ins where user_id = p_user_id
  ), islands as (
    select d, d - (row_number() over (order by d))::int as grp from days
  ), runs as (
    select max(d) as last_d, count(*)::int as len from islands group by grp
  )
  select coalesce(max(len), 0), coalesce(max(len) filter (where last_d >= v_today - 1), 0)
    into v_best, v_cur from runs;

  update public.profiles
     set activity_streak = v_cur,
         best_activity_streak = greatest(best_activity_streak, v_best)
   where id = p_user_id;
end $$;

create or replace function public.check_ins_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.recompute_goal(old.goal_id); end if;
  if tg_op in ('INSERT','UPDATE') and (tg_op = 'INSERT' or new.goal_id <> old.goal_id) then
    perform public.recompute_goal(new.goal_id);
  end if;
  return null;
end $$;

create trigger check_ins_recompute after insert or update or delete on public.check_ins
  for each row execute function public.check_ins_after_change();

create or replace function public.goals_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (new.user_id, null, null, 'first_goal')
    on conflict on constraint user_badges_unique do nothing;
  else
    perform public.recompute_goal(new.id);
  end if;
  return null;
end $$;

create trigger goals_after_insert after insert on public.goals
  for each row execute function public.goals_after_change();
create trigger goals_after_cadence_change
  after update of period, period_target, target_value, start_value on public.goals
  for each row execute function public.goals_after_change();

-- Fast path for clients: log progress and get back fresh stats + new badges in one call.
create or replace function public.log_check_in(
  p_goal_id uuid, p_amount numeric default 1, p_local_date date default null, p_note text default null
)
returns jsonb
language plpgsql
security invoker            -- runs as the caller: RLS applies to the insert
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_tz   text;
  v_date date;
  v_id   uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select timezone into v_tz from public.profiles where id = v_uid;
  v_date := coalesce(p_local_date, (now() at time zone coalesce(v_tz, 'UTC'))::date);

  insert into public.check_ins (goal_id, user_id, local_date, amount, note)
  values (p_goal_id, v_uid, v_date, p_amount, p_note)
  returning id into v_id;

  return jsonb_build_object(
    'check_in_id', v_id,
    'goal', (select to_jsonb(g) from public.goals g where g.id = p_goal_id),
    -- now() is the transaction timestamp, so this returns exactly the badges earned here
    'new_badges', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', b.badge_code, 'goal_id', b.goal_id, 'goal_title', b.goal_title,
               'name', d.name, 'description', d.description, 'tier', d.tier, 'icon', d.icon))
        from public.user_badges b join public.badge_definitions d on d.code = b.badge_code
       where b.user_id = v_uid and b.earned_at = now()), '[]'::jsonb)
  );
end $$;

-- -----------------------------------------------------------------------------
-- AI credits
-- -----------------------------------------------------------------------------
create table public.credit_ledger (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  delta       int not null,
  bucket      text not null check (bucket in ('free','bonus')),
  reason      text not null check (reason in
                ('signup_bonus','monthly_free','ad_reward','purchase','ai_usage','refund','admin')),
  ref         text,                -- idempotency key: ad transaction id, store event id, request id
  created_at  timestamptz not null default now()
);

create index credit_ledger_user_idx on public.credit_ledger (user_id, created_at desc);
create unique index credit_ledger_idempotency on public.credit_ledger (reason, ref, bucket) where ref is not null;

-- Lazily resets the monthly free allowance. Caller must hold the profile row lock.
create or replace function public._refresh_free_credits(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
  v_free  int  := public.config_int('free_monthly_credits');
  v_prev  int;
begin
  select free_credits into v_prev from public.profiles
   where id = p_user_id and (free_period_start is null or free_period_start < v_month);
  if found then
    update public.profiles set free_credits = v_free, free_period_start = v_month where id = p_user_id;
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, v_free - v_prev, 'free', 'monthly_free', p_user_id || ':' || v_month)
    on conflict (reason, ref, bucket) where ref is not null do nothing;
  end if;
end $$;

-- Grants bonus credits idempotently. Returns new total balance, or null if `ref` was already used.
create or replace function public.grant_credits(p_user_id uuid, p_amount int, p_reason text, p_ref text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_total int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;

  begin
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, p_amount, 'bonus', p_reason, p_ref);
  exception when unique_violation then
    return null;  -- duplicate webhook / replayed ad callback
  end;

  update public.profiles set bonus_credits = bonus_credits + p_amount
   where id = p_user_id returning free_credits + bonus_credits into v_total;
  return v_total;
end $$;

-- Rewarded ads: enforces the daily cap atomically. Returns new balance, or null if capped/duplicate.
create or replace function public.grant_ad_reward(p_user_id uuid, p_transaction_id text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_today_count int;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;

  select count(*) into v_today_count from public.credit_ledger
   where user_id = p_user_id and reason = 'ad_reward'
     and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if v_today_count >= public.config_int('ad_daily_cap') then return null; end if;

  return public.grant_credits(p_user_id, public.config_int('ad_reward_credits'), 'ad_reward', p_transaction_id);
end $$;

-- Spends credits (free first, then bonus). Raises 'insufficient_credits' if the balance is too low.
create or replace function public.spend_credits(p_user_id uuid, p_amount int, p_ref text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  p          public.profiles%rowtype;
  v_from_free  int;
  v_from_bonus int;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  perform public._refresh_free_credits(p_user_id);
  select * into p from public.profiles where id = p_user_id;

  if p.free_credits + p.bonus_credits < p_amount then
    raise exception 'insufficient_credits' using errcode = 'P0001';
  end if;

  v_from_free  := least(p.free_credits, p_amount);
  v_from_bonus := p_amount - v_from_free;

  update public.profiles
     set free_credits = free_credits - v_from_free, bonus_credits = bonus_credits - v_from_bonus
   where id = p_user_id;

  if v_from_free > 0 then
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, -v_from_free, 'free', 'ai_usage', p_ref);
  end if;
  if v_from_bonus > 0 then
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, -v_from_bonus, 'bonus', 'ai_usage', p_ref);
  end if;

  return p.free_credits + p.bonus_credits - p_amount;
end $$;

-- Refunds a failed AI request back to the buckets it was taken from.
create or replace function public.refund_credits(p_user_id uuid, p_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  for r in select bucket, -delta as amount from public.credit_ledger
            where user_id = p_user_id and reason = 'ai_usage' and ref = p_ref loop
    begin
      insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
      values (p_user_id, r.amount, r.bucket, 'refund', p_ref);
    exception when unique_violation then continue;  -- already refunded
    end;
    if r.bucket = 'free' then
      update public.profiles set free_credits = free_credits + r.amount where id = p_user_id;
    else
      update public.profiles set bonus_credits = bonus_credits + r.amount where id = p_user_id;
    end if;
  end loop;
end $$;

-- Client-facing balance (refreshes the monthly allowance first).
create or replace function public.get_credit_balance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p public.profiles%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = v_uid for update;
  perform public._refresh_free_credits(v_uid);
  select * into p from public.profiles where id = v_uid;
  return jsonb_build_object(
    'free', p.free_credits,
    'bonus', p.bonus_credits,
    'total', p.free_credits + p.bonus_credits,
    'free_monthly', public.config_int('free_monthly_credits'),
    'resets_at', (date_trunc('month', now() at time zone 'UTC') + interval '1 month')::date,
    'ad_reward', public.config_int('ad_reward_credits'),
    'ads_left_today', greatest(0, public.config_int('ad_daily_cap') - (
        select count(*)::int from public.credit_ledger
         where user_id = v_uid and reason = 'ad_reward'
           and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'))
  );
end $$;

-- -----------------------------------------------------------------------------
-- AI coach chat history
-- -----------------------------------------------------------------------------
create table public.chat_messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('user','assistant')),
  content     text not null check (char_length(content) <= 8000),
  meta        jsonb not null default '{}'::jsonb,   -- actions taken: created/updated goals, check-ins
  created_at  timestamptz not null default now()
);

create index chat_messages_user_idx on public.chat_messages (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- New user bootstrap
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_bonus int := public.config_int('signup_bonus_credits');
begin
  insert into public.profiles (id, display_name, avatar_url, bonus_credits)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name',
                  split_part(new.email, '@', 1)), 60),
    new.raw_user_meta_data ->> 'avatar_url',
    v_bonus
  );
  insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
  values (new.id, v_bonus, 'bonus', 'signup_bonus', new.id::text);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- Privileges & Row Level Security
-- =============================================================================
alter table public.app_config        enable row level security;
alter table public.profiles          enable row level security;
alter table public.goals             enable row level security;
alter table public.check_ins         enable row level security;
alter table public.badge_definitions enable row level security;
alter table public.user_badges       enable row level security;
alter table public.credit_ledger     enable row level security;
alter table public.chat_messages     enable row level security;

-- Start from zero for client roles, then grant exactly what the app needs.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Read-only reference data
grant select on public.app_config, public.badge_definitions to anon, authenticated;
create policy "config readable"  on public.app_config        for select using (true);
create policy "badges readable"  on public.badge_definitions for select using (true);

-- Profiles: read own; update only safe columns
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, timezone, onboarded) on public.profiles to authenticated;
create policy "own profile read"   on public.profiles for select using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Goals: full CRUD on own rows, but derived columns are server-only
grant select, delete on public.goals to authenticated;
grant insert (id, title, description, emoji, color, category, kind, unit, period, period_target,
              target_value, start_value, deadline, plan, reminder_time, status, created_by_ai)
  on public.goals to authenticated;
grant update (title, description, emoji, color, category, unit, period, period_target,
              target_value, start_value, deadline, plan, reminder_time, status)
  on public.goals to authenticated;
create policy "own goals read"   on public.goals for select using (user_id = (select auth.uid()));
create policy "own goals insert" on public.goals for insert with check (user_id = (select auth.uid()));
create policy "own goals update" on public.goals for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own goals delete" on public.goals for delete using (user_id = (select auth.uid()));

-- Check-ins
grant select, delete on public.check_ins to authenticated;
grant insert (id, goal_id, user_id, local_date, amount, note) on public.check_ins to authenticated;
grant update (amount, note) on public.check_ins to authenticated;
create policy "own check-ins read"   on public.check_ins for select using (user_id = (select auth.uid()));
create policy "own check-ins insert" on public.check_ins for insert with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid()))
);
create policy "own check-ins update" on public.check_ins for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own check-ins delete" on public.check_ins for delete using (user_id = (select auth.uid()));

-- Badges, ledger, chat: read-only for clients (written by server functions)
grant select on public.user_badges, public.credit_ledger, public.chat_messages to authenticated;
grant delete on public.chat_messages to authenticated;   -- "clear conversation"
create policy "own badges read"  on public.user_badges   for select using (user_id = (select auth.uid()));
create policy "own ledger read"  on public.credit_ledger for select using (user_id = (select auth.uid()));
create policy "own chat read"    on public.chat_messages for select using (user_id = (select auth.uid()));
create policy "own chat delete"  on public.chat_messages for delete using (user_id = (select auth.uid()));

-- Client-callable RPCs
grant execute on function public.log_check_in(uuid, numeric, date, text) to authenticated;
grant execute on function public.get_credit_balance()                   to authenticated;
-- Functions used internally by triggers / RLS-invoked code
grant execute on function public.config_int(text), public.period_index(date, text),
                          public.is_valid_timezone(text) to authenticated;
-- Credit mutations are service-role only (edge functions)
grant execute on function public.grant_credits(uuid, int, text, text),
                          public.grant_ad_reward(uuid, text),
                          public.spend_credits(uuid, int, text),
                          public.refund_credits(uuid, text) to service_role;
