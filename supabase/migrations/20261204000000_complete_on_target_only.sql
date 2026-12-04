-- Goals were auto-completed as soon as every milestone was reached, so a plan with one or two
-- milestones (or a last milestone below the target) moved the goal to Completed early.
-- From now on only reaching the goal's own target completes it; users can still mark any goal complete.

create or replace function public.recompute_goal(p_goal_id uuid, p_reward boolean default true)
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

  -- Completion: only when the goal itself is reached. Milestones are steps along the way, so reaching
  -- them (even the last one) never completes a goal. Habits have no finish line: the user completes them.
  if g.status = 'active' and g.kind = 'target' and g.target_value is not null
     and g.start_value + v_total >= g.target_value then
    update public.goals set status = 'completed' where id = p_goal_id;   -- status trigger awards Finisher
  end if;

  perform public.recompute_activity_streak(g.user_id);
end $$;

-- Repair: reopen goals the old rule completed early (every milestone reached, own target not reached).
update public.goals g set status = 'active'
 where g.status = 'completed'
   and exists (select 1 from public.goal_milestones m where m.goal_id = g.id)
   and not exists (select 1 from public.goal_milestones m where m.goal_id = g.id and m.reached_at is null)
   and not (g.kind = 'target' and g.target_value is not null and g.start_value + g.progress_total >= g.target_value);
