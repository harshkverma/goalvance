-- =============================================================================
-- Goalvance Plus: subscription state, tiered limits, Streak Shields, data controls.
-- Subscription truth comes from RevenueCat (webhook + sync function) and is written
-- only by service-role functions. Clients can read their plan, never write it.
-- =============================================================================

insert into public.app_config (key, value) values
  ('plus_monthly_credits',   '300'),
  ('free_max_active_goals',  '3'),
  ('plus_shields_per_month', '2')
on conflict (key) do update set value = excluded.value, updated_at = now();
update public.app_config set value = '10', updated_at = now() where key = 'free_monthly_credits';
-- 'max_active_goals' (50) remains the Plus ceiling.

alter table public.profiles
  add column plus_expires_at  timestamptz,          -- 'infinity' for lifetime grants
  add column plus_product     text,
  add column plus_will_renew  boolean not null default false,
  add column plus_period_type text,                  -- normal | trial | intro
  add column plus_store       text,                  -- app_store | play_store | promotional
  add column plus_synced_at   timestamptz,
  add column interests        text[] not null default '{}'
    check (cardinality(interests) <= 12);

grant update (interests) on public.profiles to authenticated;

create or replace function public.is_plus(p_user_id uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$ select coalesce((select plus_expires_at > now() from public.profiles where id = p_user_id), false) $$;

-- Badges outlive their goal (goal_title is snapshotted). With ON DELETE SET NULL, deleting two
-- goals that earned the same badge collided on the unique key, so drop the FK and keep the id.
alter table public.user_badges drop constraint if exists user_badges_goal_id_fkey;

-- -----------------------------------------------------------------------------
-- Tiered monthly AI allowance
-- -----------------------------------------------------------------------------
create or replace function public._refresh_free_credits(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
  v_free  int  := case when public.is_plus(p_user_id) then public.config_int('plus_monthly_credits')
                       else public.config_int('free_monthly_credits') end;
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

-- Written by the sync-subscription / revenuecat-webhook functions only.
create or replace function public.apply_subscription(
  p_user_id uuid, p_expires_at timestamptz, p_product text, p_will_renew boolean,
  p_period_type text, p_store text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was  boolean;
  v_now  boolean;
  v_plus int := public.config_int('plus_monthly_credits');
  v_cur  int;
  v_ref  text;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  v_was := public.is_plus(p_user_id);

  update public.profiles
     set plus_expires_at = p_expires_at, plus_product = p_product, plus_will_renew = coalesce(p_will_renew, false),
         plus_period_type = p_period_type, plus_store = p_store, plus_synced_at = now()
   where id = p_user_id;
  v_now := public.is_plus(p_user_id);

  -- Upgrading mid-month: top the monthly allowance up to the Plus amount once per month.
  if v_now and not v_was then
    perform public._refresh_free_credits(p_user_id);
    select free_credits into v_cur from public.profiles where id = p_user_id;
    v_ref := p_user_id || ':' || date_trunc('month', now() at time zone 'UTC')::date || ':plus';
    if v_cur < v_plus and not exists (select 1 from public.credit_ledger where reason = 'monthly_free' and ref = v_ref) then
      insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
      values (p_user_id, v_plus - v_cur, 'free', 'monthly_free', v_ref);
      update public.profiles set free_credits = v_plus where id = p_user_id;
    end if;
  end if;
  return jsonb_build_object('was_plus', v_was, 'is_plus', v_now);
end $$;

-- -----------------------------------------------------------------------------
-- Tiered goal limit
-- -----------------------------------------------------------------------------
create or replace function public.enforce_goal_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_limit int := case when public.is_plus(new.user_id) then public.config_int('max_active_goals')
                            else public.config_int('free_max_active_goals') end;
begin
  if (select count(*) from public.goals
        where user_id = new.user_id and status in ('active','paused')) >= v_limit then
    raise exception 'goal_limit_reached' using errcode = 'P0001', detail = v_limit::text;
  end if;
  return new;
end $$;

-- Re-activating an archived/completed goal also counts against the limit.
create or replace function public.enforce_goal_limit_on_reactivate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('active','paused') and old.status not in ('active','paused') then
    return public.enforce_goal_limit_check(new);
  end if;
  return new;
end $$;

create or replace function public.enforce_goal_limit_check(g public.goals)
returns public.goals
language plpgsql
set search_path = ''
as $$
declare v_limit int := case when public.is_plus(g.user_id) then public.config_int('max_active_goals')
                            else public.config_int('free_max_active_goals') end;
begin
  if (select count(*) from public.goals
        where user_id = g.user_id and status in ('active','paused') and id <> g.id) >= v_limit then
    raise exception 'goal_limit_reached' using errcode = 'P0001', detail = v_limit::text;
  end if;
  return g;
end $$;

create trigger goals_limit_reactivate before update of status on public.goals
  for each row execute function public.enforce_goal_limit_on_reactivate();

-- -----------------------------------------------------------------------------
-- Streak Shields (Plus): cover one missed period so a streak survives.
-- -----------------------------------------------------------------------------
create table public.streak_shields (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  goal_id    uuid not null references public.goals (id) on delete cascade,
  period_ix  int  not null,
  created_at timestamptz not null default now(),
  unique (goal_id, period_ix)
);
create index streak_shields_user_idx on public.streak_shields (user_id, created_at desc);
alter table public.streak_shields enable row level security;
grant select on public.streak_shields to authenticated;
create policy "own shields read" on public.streak_shields for select using (user_id = (select auth.uid()));

-- recompute_goal now treats shielded periods as met.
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
        from public.check_ins where goal_id = p_goal_id
       group by 1 having sum(amount) >= g.period_target
      union
      select period_ix from public.streak_shields where goal_id = p_goal_id
    ), islands as (
      select ix, ix - row_number() over (order by ix) as grp from met
    ), runs as (
      select max(ix) as last_ix, count(*)::int as len from islands group by grp
    )
    select coalesce(max(len), 0), coalesce(max(len) filter (where last_ix >= v_today_ix - 1), 0)
      into v_best, v_cur from runs;
  end if;

  update public.goals
     set progress_total = v_total, current_streak = v_cur,
         best_streak = greatest(g.best_streak, v_best), last_check_in = v_last
   where id = p_goal_id;

  if g.period is not null then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    select g.user_id, g.id, g.title, d.code from public.badge_definitions d
     where d.period = g.period and d.threshold <= greatest(g.best_streak, v_best)
    on conflict on constraint user_badges_unique do nothing;
  end if;

  if v_count > 0 then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (g.user_id, null, null, 'first_checkin')
    on conflict on constraint user_badges_unique do nothing;
  end if;

  if g.kind = 'target' and g.status = 'active' and g.start_value + v_total >= g.target_value then
    update public.goals set status = 'completed', completed_at = now() where id = p_goal_id;
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (g.user_id, g.id, g.title, 'goal_completed')
    on conflict on constraint user_badges_unique do nothing;
  end if;

  perform public.recompute_activity_streak(g.user_id);
end $$;

-- refresh_streaks must not zero a streak that a shield keeps alive: it relies on
-- recompute_goal, which now includes shields, so no change is needed there.

create or replace function public.use_streak_shield(p_goal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  g       public.goals%rowtype;
  v_today date;
  v_ix    int;
  v_used  int;
  v_met   boolean;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into g from public.goals where id = p_goal_id and user_id = v_uid;
  if not found then raise exception 'goal not found' using errcode = 'P0002'; end if;
  if not public.is_plus(v_uid) then raise exception 'plus_required' using errcode = 'P0001'; end if;
  if g.period is null then raise exception 'no_cadence' using errcode = 'P0001'; end if;

  perform 1 from public.profiles where id = v_uid for update;   -- serialize quota checks
  select count(*) into v_used from public.streak_shields
   where user_id = v_uid and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  if v_used >= public.config_int('plus_shields_per_month') then
    raise exception 'no_shields_left' using errcode = 'P0001';
  end if;

  select (now() at time zone timezone)::date into v_today from public.profiles where id = v_uid;
  v_ix := public.period_index(v_today, g.period) - 1;            -- the period that was just missed

  select coalesce(sum(amount), 0) >= g.period_target into v_met from public.check_ins
   where goal_id = g.id and public.period_index(local_date, g.period) = v_ix;
  if v_met or exists (select 1 from public.streak_shields where goal_id = g.id and period_ix = v_ix) then
    raise exception 'not_needed' using errcode = 'P0001';
  end if;

  -- Only worth it if the period before the miss was met (there is a streak to save).
  if not exists (
    select 1 from public.check_ins where goal_id = g.id and public.period_index(local_date, g.period) = v_ix - 1
     group by public.period_index(local_date, g.period) having sum(amount) >= g.period_target
  ) and not exists (select 1 from public.streak_shields where goal_id = g.id and period_ix = v_ix - 1) then
    raise exception 'nothing_to_save' using errcode = 'P0001';
  end if;

  insert into public.streak_shields (user_id, goal_id, period_ix) values (v_uid, g.id, v_ix);
  perform public.recompute_goal(g.id);
  return (select to_jsonb(x) from public.goals x where x.id = g.id);
end $$;

-- -----------------------------------------------------------------------------
-- Plan status for the client (single call drives all gating UI)
-- -----------------------------------------------------------------------------
create or replace function public.get_plan_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  p      public.profiles%rowtype;
  v_plus boolean;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into p from public.profiles where id = v_uid;
  v_plus := public.is_plus(v_uid);
  return jsonb_build_object(
    'is_plus', v_plus,
    'expires_at', case when p.plus_expires_at = 'infinity' then null else p.plus_expires_at end,
    'lifetime', p.plus_expires_at = 'infinity',
    'will_renew', p.plus_will_renew,
    'product', p.plus_product,
    'period_type', p.plus_period_type,
    'store', p.plus_store,
    'goal_limit', case when v_plus then public.config_int('max_active_goals') else public.config_int('free_max_active_goals') end,
    'active_goals', (select count(*) from public.goals where user_id = v_uid and status in ('active','paused')),
    'monthly_credits', case when v_plus then public.config_int('plus_monthly_credits') else public.config_int('free_monthly_credits') end,
    'free_monthly_credits', public.config_int('free_monthly_credits'),
    'plus_monthly_credits', public.config_int('plus_monthly_credits'),
    'shields_per_month', public.config_int('plus_shields_per_month'),
    'shields_left', case when v_plus then greatest(0, public.config_int('plus_shields_per_month') - (
        select count(*)::int from public.streak_shields where user_id = v_uid
           and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')) else 0 end
  );
end $$;

-- -----------------------------------------------------------------------------
-- Data controls
-- -----------------------------------------------------------------------------
-- "Reset progress": wipes goals, history, badges and chat. Keeps account, credits, subscription.
create or replace function public.reset_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  delete from public.goals where user_id = v_uid;          -- cascades check-ins + shields
  delete from public.user_badges where user_id = v_uid;
  delete from public.chat_messages where user_id = v_uid;
  update public.profiles set activity_streak = 0, best_activity_streak = 0 where id = v_uid;
end $$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on function public.is_plus(uuid), public.apply_subscription(uuid, timestamptz, text, boolean, text, text),
  public.use_streak_shield(uuid), public.get_plan_status(), public.reset_my_data(),
  public.enforce_goal_limit_check(public.goals) from public, anon;
grant execute on function public.is_plus(uuid), public.enforce_goal_limit_check(public.goals) to authenticated;
grant execute on function public.use_streak_shield(uuid), public.get_plan_status(), public.reset_my_data() to authenticated;
grant execute on function public.apply_subscription(uuid, timestamptz, text, boolean, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- Avatar storage (Supabase Storage). Skipped on plain Postgres (tests).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;

    execute $p$create policy "avatar upload own folder" on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "avatar update own folder" on storage.objects for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "avatar delete own folder" on storage.objects for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  end if;
end $$;
