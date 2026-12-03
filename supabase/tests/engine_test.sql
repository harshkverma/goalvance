-- Integration tests for streaks, badges, credits and RLS.
-- Run: psql -v ON_ERROR_STOP=1 -f supabase_stub.sql -f ../migrations/*.sql -f engine_test.sql
\set QUIET on
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then
    raise exception 'FAIL %: expected %, got %', label, expected, actual;
  end if;
  raise notice 'ok  %', label;
end $$;

-- The shipped free release runs in daily-credit mode (20261203000000_daily_ai_credits.sql).
-- engine/plus/v11/v12 test the original monthly/bonus credit model, so pin it here;
-- v13_daily_credits_test.sql restores the shipped settings and tests daily mode.
update app_config set value = v.value::jsonb from (values
  ('daily_credit_mode','0'), ('signup_bonus_credits','10'), ('ad_daily_cap','5'),
  ('milestone_reward_credits','1'), ('milestone_reward_monthly_cap','10'),
  ('ai_monthly_budget_usd','150'), ('ai_price_input_per_m','0.10'), ('ai_price_output_per_m','0.50')
) as v(key, value) where app_config.key = v.key;

-- ---------- users ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'ana@example.com', '{"full_name":"Ana Lima"}'),
  ('22222222-2222-2222-2222-222222222222', 'bo@example.com',  '{}');
select pg_temp.eq((select display_name from profiles where id = '11111111-1111-1111-1111-111111111111'), 'Ana Lima', 'profile created from metadata');
select pg_temp.eq((select bonus_credits from profiles where id = '11111111-1111-1111-1111-111111111111'), 10, 'signup bonus credited');
update profiles set timezone = 'America/Toronto' where id = '11111111-1111-1111-1111-111111111111';

-- ---------- act as Ana ----------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into goals (id, title, kind, unit, period, period_target, category)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Meditate', 'habit', 'minutes', 'daily', 10, 'mindfulness');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'first_goal'), 1, 'first_goal badge');

-- Seed 9 historical days (validation trigger blocks back-dating > 2 days, so bypass as owner)
reset role;
alter table check_ins disable trigger check_ins_validate;
insert into check_ins (goal_id, user_id, local_date, amount)
select 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
       (now() at time zone 'America/Toronto')::date - i, 10
  from generate_series(1, 9) i;
-- a short day that does NOT meet the target (5 < 10) twelve days ago, and an older 4-day run
insert into check_ins (goal_id, user_id, local_date, amount)
select 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
       (now() at time zone 'America/Toronto')::date - i, case when i = 12 then 5 else 10 end
  from generate_series(11, 16) i;
alter table check_ins enable trigger check_ins_validate;
set role authenticated;

select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 9, 'daily streak alive through yesterday');
select pg_temp.eq((select best_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 9, 'best streak');
select pg_temp.eq((select count(*)::int from user_badges where badge_code in ('streak_d_3','streak_d_7')), 2, '3 and 7 day badges');

-- Today, in two partial logs: 4 + 6 minutes = target met -> 10-day streak
select pg_temp.eq((log_check_in('aaaaaaaa-0000-0000-0000-000000000001', 4) -> 'goal' ->> 'current_streak')::int, 9, 'partial day does not extend');
select pg_temp.eq(
  (select string_agg(b ->> 'code', ',') from jsonb_array_elements(
     log_check_in('aaaaaaaa-0000-0000-0000-000000000001', 6) -> 'new_badges') b),
  'streak_d_10', 'log_check_in returns newly earned badge');
select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 10, '10-day streak');
select pg_temp.eq((select activity_streak from profiles), 10, 'activity streak');

-- Back-dating guard
do $$ begin
  perform log_check_in('aaaaaaaa-0000-0000-0000-000000000001', 10, ((now() at time zone 'America/Toronto')::date - 5));
  raise exception 'FAIL back-dating allowed';
exception when sqlstate '22023' then raise notice 'ok  back-dating > 2 days rejected';
end $$;

-- Deleting a check-in recomputes (remove yesterday -> streak is today only = 1, best stays 10)
delete from check_ins where goal_id = 'aaaaaaaa-0000-0000-0000-000000000001'
   and local_date = (now() at time zone 'America/Toronto')::date - 1;
select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'streak recomputed after delete');
select pg_temp.eq((select best_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 10, 'best streak preserved');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'streak_d_10'), 1, 'badges never revoked');

-- Weekly habit: gym 3x/week
insert into goals (id, title, kind, unit, period, period_target)
values ('aaaaaaaa-0000-0000-0000-000000000002', 'Gym', 'habit', 'sessions', 'weekly', 3);
reset role;
alter table check_ins disable trigger check_ins_validate;
insert into check_ins (goal_id, user_id, local_date, amount)
select 'aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
       date_trunc('week', (now() at time zone 'America/Toronto'))::date - (7 * w) + d, 1
  from generate_series(1, 4) w, generate_series(0, 2) d;     -- the 4 previous weeks, 3 sessions each
alter table check_ins enable trigger check_ins_validate;
set role authenticated;
select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 4, 'weekly streak alive (current week in progress)');
select pg_temp.eq((select count(*)::int from user_badges where badge_code in ('streak_w_2','streak_w_4')), 2, 'weekly badges');

-- Target goal: house down payment $60k, starting at $20k, saving $2k/month
insert into goals (id, title, kind, unit, target_value, start_value, period, period_target, category)
values ('aaaaaaaa-0000-0000-0000-000000000003', 'House down payment', 'target', '$', 60000, 20000, 'monthly', 2000, 'finance');
select log_check_in('aaaaaaaa-0000-0000-0000-000000000003', 2500);
select pg_temp.eq((select progress_total from goals where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 2500.00, 'target progress');
select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 1, 'monthly streak');
select log_check_in('aaaaaaaa-0000-0000-0000-000000000003', 37500);
select pg_temp.eq((select status from goals where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 'completed', 'target completes');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'goal_completed'), 1, 'finisher badge');

-- Lapsed streak: user stops logging; refresh_streaks() zeroes it (best preserved)
reset role;
alter table check_ins disable trigger check_ins_validate;
alter table check_ins disable trigger check_ins_recompute;
update check_ins set local_date = local_date - 30
 where goal_id = 'aaaaaaaa-0000-0000-0000-000000000001';      -- shift history a month back (bypasses API)
update goals set current_streak = 1 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update goals set last_check_in = (select max(local_date) from check_ins where goal_id = 'aaaaaaaa-0000-0000-0000-000000000001')
 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
alter table check_ins enable trigger check_ins_validate;
alter table check_ins enable trigger check_ins_recompute;
set role authenticated;
select pg_temp.eq(refresh_streaks() >= 1, true, 'refresh_streaks recomputes stale goals');
select pg_temp.eq((select current_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, 'lapsed streak reset to 0');
select pg_temp.eq((select best_streak from goals where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 10, 'best streak kept after lapse');

-- ---------- protections ----------
do $$ begin
  update goals set current_streak = 999 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  raise exception 'FAIL client could write streak';
exception when insufficient_privilege then raise notice 'ok  derived columns are read-only';
end $$;
do $$ begin
  update profiles set bonus_credits = 9999;
  raise exception 'FAIL client could write credits';
exception when insufficient_privilege then raise notice 'ok  credits are read-only';
end $$;
do $$ begin
  perform grant_credits('11111111-1111-1111-1111-111111111111', 100, 'admin', 'x');
  raise exception 'FAIL client could grant credits';
exception when insufficient_privilege then raise notice 'ok  grant_credits is service-only';
end $$;
do $$ begin
  insert into user_badges (user_id, badge_code) values ('11111111-1111-1111-1111-111111111111', 'streak_d_1825');
  raise exception 'FAIL client could insert badge';
exception when insufficient_privilege then raise notice 'ok  badges cannot be forged';
end $$;

-- Bo cannot see Ana's data or log against her goals
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.eq((select count(*)::int from goals), 0, 'RLS hides other users goals');
select pg_temp.eq((select count(*)::int from user_badges), 0, 'RLS hides other users badges');
do $$ begin
  perform log_check_in('aaaaaaaa-0000-0000-0000-000000000001', 10);
  raise exception 'FAIL cross-user check-in';
exception when sqlstate 'P0002' then raise notice 'ok  cross-user check-in rejected';
end $$;

-- ---------- credits (service role, as edge functions do) ----------
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.eq((get_credit_balance() ->> 'total')::int, 20, 'balance = 10 free + 10 bonus');
reset role;
set role service_role;
select pg_temp.eq(spend_credits('11111111-1111-1111-1111-111111111111', 1, 'req-1'), 19, 'spend 1');
select pg_temp.eq((select free_credits from profiles where id = '11111111-1111-1111-1111-111111111111'), 9, 'spent from free bucket first');
select refund_credits('11111111-1111-1111-1111-111111111111', 'req-1');
select refund_credits('11111111-1111-1111-1111-111111111111', 'req-1');   -- idempotent
select pg_temp.eq((select free_credits from profiles where id = '11111111-1111-1111-1111-111111111111'), 10, 'refund is idempotent');

select pg_temp.eq(grant_credits('11111111-1111-1111-1111-111111111111', 50, 'purchase', 'rc-evt-1'), 70, 'purchase credited');
select pg_temp.eq(grant_credits('11111111-1111-1111-1111-111111111111', 50, 'purchase', 'rc-evt-1'), null::int, 'duplicate webhook ignored');

select grant_ad_reward('11111111-1111-1111-1111-111111111111', 'ad-' || i) from generate_series(1, 5) i;
select pg_temp.eq(grant_ad_reward('11111111-1111-1111-1111-111111111111', 'ad-6'), null::int, 'ad daily cap enforced');
select pg_temp.eq((select bonus_credits from profiles where id = '11111111-1111-1111-1111-111111111111'), 75, 'bonus = 10 + 50 + 5x3');

select spend_credits('11111111-1111-1111-1111-111111111111', 80, 'req-2');
select pg_temp.eq((select free_credits + bonus_credits from profiles where id = '11111111-1111-1111-1111-111111111111'), 5, 'spend spans both buckets');
do $$ begin
  perform spend_credits('11111111-1111-1111-1111-111111111111', 6, 'req-3');
  raise exception 'FAIL overspend';
exception when sqlstate 'P0001' then raise notice 'ok  insufficient credits rejected';
end $$;
reset role;

-- Monthly reset: simulate last month
update profiles set free_period_start = date_trunc('month', now())::date - interval '1 month', free_credits = 0
 where id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
select pg_temp.eq((get_credit_balance() ->> 'free')::int, 10, 'free credits reset next month');
reset role;

-- Account deletion cascades everything
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.eq((select count(*)::int from goals) + (select count(*)::int from check_ins)
                + (select count(*)::int from user_badges) + (select count(*)::int from credit_ledger
                   where user_id = '11111111-1111-1111-1111-111111111111'), 0, 'account deletion cascades');
\echo ENGINE TESTS PASSED
