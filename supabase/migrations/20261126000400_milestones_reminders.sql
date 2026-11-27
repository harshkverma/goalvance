-- =============================================================================
-- v1.2: Milestones (the core loop: milestone -> reward -> next milestone -> goal done)
--       and per-goal reminder days.
-- =============================================================================

insert into public.app_config (key, value) values
  ('milestone_reward_credits',     '1'),    -- bonus AI credits per milestone reached
  ('milestone_reward_monthly_cap', '10')    -- max milestone credits per user per month
on conflict (key) do update set value = excluded.value, updated_at = now();

alter table public.credit_ledger drop constraint credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check check (reason in
  ('signup_bonus','monthly_free','ad_reward','purchase','ai_usage','refund','admin','milestone'));

-- ---------- Goal: derived "periods met" + reminder days ----------
alter table public.goals
  add column periods_met   int not null default 0,
  add column reminder_days smallint[] not null default '{0,1,2,3,4,5,6}'
    check (reminder_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(reminder_days) <= 7);
grant insert (reminder_days), update (reminder_days) on public.goals to authenticated;

-- ---------- Milestones ----------
create table public.goal_milestones (
  id               uuid primary key default gen_random_uuid(),
  goal_id          uuid not null references public.goals (id) on delete cascade,
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  position         int  not null default 0,
  title            text not null check (char_length(title) between 1 and 120),
  -- What is measured: cumulative amount (incl. start value), current streak, or count of periods met.
  metric           text not null default 'total' check (metric in ('total','streak','periods')),
  target_value     numeric(14,2) not null check (target_value > 0),
  due_date         date,
  reward           text check (char_length(reward) <= 120),   -- personal treat, e.g. "New running shoes"
  reached_at       timestamptz,                               -- server-maintained
  credits_awarded  int not null default 0,                    -- server-maintained
  created_at       timestamptz not null default now()
);
create index goal_milestones_goal_idx on public.goal_milestones (goal_id, position);
create index goal_milestones_user_idx on public.goal_milestones (user_id, reached_at desc);

create or replace function public.enforce_milestone_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.goal_milestones where goal_id = new.goal_id) >= 12 then
    raise exception 'milestone_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger goal_milestones_limit before insert on public.goal_milestones
  for each row execute function public.enforce_milestone_limit();

alter table public.goal_milestones enable row level security;
-- Supabase grants ALL on new tables to client roles by default; start from zero, then allow
-- exactly the intended columns (reached_at / credits_awarded stay server-only).
-- Also re-harden tables added in earlier migrations.
revoke all on public.goal_milestones, public.streak_shields, public.ai_usage_monthly from anon, authenticated;
grant select on public.streak_shields to authenticated;
grant select, delete on public.goal_milestones to authenticated;
grant insert (id, goal_id, user_id, position, title, metric, target_value, due_date, reward) on public.goal_milestones to authenticated;
grant update (position, title, metric, target_value, due_date, reward) on public.goal_milestones to authenticated;
create policy "own milestones read"   on public.goal_milestones for select using (user_id = (select auth.uid()));
create policy "own milestones insert" on public.goal_milestones for insert with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid())));
create policy "own milestones update" on public.goal_milestones for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own milestones delete" on public.goal_milestones for delete using (user_id = (select auth.uid()));

-- Milestone badges
insert into public.badge_definitions (code, name, description, tier, period, threshold, icon, sort_order) values
  ('milestone_1',  'First Milestone',    'Reached your first milestone', 'bronze',   null, 1,  'flag',        4),
  ('milestone_5',  'Momentum',           'Reached 5 milestones',         'silver',   null, 5,  'trending-up', 5),
  ('milestone_10', 'Milestone Machine',  'Reached 10 milestones',        'gold',     null, 10, 'rocket',      6),
  ('milestone_25', 'Unstoppable',        'Reached 25 milestones',        'platinum', null, 25, 'flash',       7),
  ('milestone_50', 'Legend in Motion',   'Reached 50 milestones',        'diamond',  null, 50, 'star',        8)
on conflict (code) do nothing;

-- ---------- Streak/progress/milestone engine (adds periods_met + milestones) ----------
drop function public.recompute_goal(uuid);
create function public.recompute_goal(p_goal_id uuid, p_reward boolean default true)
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
  v_periods  int := 0;
  v_total    numeric(14,2);
  v_last     date;
  v_count    int;
  v_hit      uuid[];
  v_id       uuid;
  v_month    timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  v_given    int;
  v_each     int := public.config_int('milestone_reward_credits');
  v_cap      int := public.config_int('milestone_reward_monthly_cap');
  v_reached  int;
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
    select coalesce(max(len), 0), coalesce(max(len) filter (where last_ix >= v_today_ix - 1), 0), coalesce(sum(len), 0)
      into v_best, v_cur, v_periods from runs;
  end if;

  update public.goals
     set progress_total = v_total, current_streak = v_cur, periods_met = v_periods,
         best_streak = greatest(g.best_streak, v_best), last_check_in = v_last
   where id = p_goal_id;

  -- Streak badges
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

  -- Milestones: mark every newly satisfied milestone as reached.
  with hit as (
    update public.goal_milestones m set reached_at = now()
     where m.goal_id = g.id and m.reached_at is null and (
           (m.metric = 'total'   and g.start_value + v_total >= m.target_value)
        or (m.metric = 'streak'  and v_cur >= m.target_value)
        or (m.metric = 'periods' and v_periods >= m.target_value))
    returning m.id, m.position
  )
  select array_agg(id order by position) into v_hit from hit;

  if v_hit is not null then
    -- Reward: bonus AI credits, capped per month (only for progress, not for milestones created already-met).
    if p_reward and v_each > 0 then
      select coalesce(sum(delta), 0) into v_given from public.credit_ledger
       where user_id = g.user_id and reason = 'milestone' and created_at >= v_month;
      foreach v_id in array v_hit loop
        exit when v_given + v_each > v_cap;
        perform public.grant_credits(g.user_id, v_each, 'milestone', v_id::text);
        update public.goal_milestones set credits_awarded = v_each where id = v_id;
        v_given := v_given + v_each;
      end loop;
    end if;

    -- Milestone-count badges
    select count(*) into v_reached from public.goal_milestones where user_id = g.user_id and reached_at is not null;
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    select g.user_id, null, null, d.code from public.badge_definitions d
     where d.code like 'milestone\_%' and d.threshold <= v_reached
    on conflict on constraint user_badges_unique do nothing;
  end if;

  -- Completion: target reached, or every milestone reached.
  if g.status = 'active' and (
       (g.kind = 'target' and g.start_value + v_total >= g.target_value)
    or (exists (select 1 from public.goal_milestones where goal_id = g.id)
        and not exists (select 1 from public.goal_milestones where goal_id = g.id and reached_at is null))
  ) then
    update public.goals set status = 'completed' where id = p_goal_id;   -- status trigger awards Finisher
  end if;

  perform public.recompute_activity_streak(g.user_id);
end $$;

-- New/edited milestones may already be satisfied: mark them, but without a credit reward.
create or replace function public.goal_milestones_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recompute_goal(new.goal_id, false);
  return null;
end $$;
create trigger goal_milestones_recompute after insert or update of metric, target_value on public.goal_milestones
  for each row execute function public.goal_milestones_after_change();

-- Replace a goal's upcoming (unreached) milestones in one call. Used by the editor and the AI coach.
create or replace function public.replace_milestones(p_goal_id uuid, p_items jsonb)
returns setof public.goal_milestones
language plpgsql
security invoker               -- RLS applies: only the owner's goal/milestones are touched
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_base int;
  v_item jsonb;
  v_i    int := 0;
begin
  if not exists (select 1 from public.goals where id = p_goal_id and user_id = v_uid) then
    raise exception 'goal not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12 then
    raise exception 'invalid milestones' using errcode = '22023';
  end if;
  delete from public.goal_milestones where goal_id = p_goal_id and reached_at is null;
  select coalesce(max(position) + 1, 0) into v_base from public.goal_milestones where goal_id = p_goal_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.goal_milestones (goal_id, user_id, position, title, metric, target_value, due_date, reward)
    values (p_goal_id, v_uid, v_base + v_i, left(v_item ->> 'title', 120),
            coalesce(v_item ->> 'metric', 'total'), (v_item ->> 'target_value')::numeric,
            nullif(v_item ->> 'due_date', '')::date, left(nullif(v_item ->> 'reward', ''), 120));
    v_i := v_i + 1;
  end loop;
  return query select * from public.goal_milestones where goal_id = p_goal_id order by position;
end $$;

-- log_check_in now also returns newly reached milestones and the next one.
create or replace function public.log_check_in(
  p_goal_id uuid, p_amount numeric default 1, p_local_date date default null, p_note text default null
)
returns jsonb
language plpgsql
security invoker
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
    'new_badges', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', b.badge_code, 'goal_id', b.goal_id, 'goal_title', b.goal_title,
               'name', d.name, 'description', d.description, 'tier', d.tier, 'icon', d.icon))
        from public.user_badges b join public.badge_definitions d on d.code = b.badge_code
       where b.user_id = v_uid and b.earned_at = now()), '[]'::jsonb),
    'new_milestones', coalesce((
      select jsonb_agg(to_jsonb(m) || jsonb_build_object(
               'index', (select count(*) from public.goal_milestones x where x.goal_id = m.goal_id and x.position <= m.position),
               'total', (select count(*) from public.goal_milestones x where x.goal_id = m.goal_id)) order by m.position)
        from public.goal_milestones m
       where m.goal_id = p_goal_id and m.reached_at = now()), '[]'::jsonb),
    'next_milestone', (
      select to_jsonb(m) from public.goal_milestones m
       where m.goal_id = p_goal_id and m.reached_at is null order by m.position limit 1)
  );
end $$;

revoke all on function public.recompute_goal(uuid, boolean), public.replace_milestones(uuid, jsonb) from public, anon;
grant execute on function public.replace_milestones(uuid, jsonb) to authenticated;
grant execute on function public.log_check_in(uuid, numeric, date, text) to authenticated;

-- Reset progress also clears milestones (they cascade with goals); nothing else to change.
