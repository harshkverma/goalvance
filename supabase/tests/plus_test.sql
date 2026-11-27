-- Goalvance Plus: tiered limits, subscription sync, Streak Shields, data reset.
\set QUIET on
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception 'FAIL %: expected %, got %', label, expected, actual; end if;
  raise notice 'ok  %', label;
end $$;

insert into auth.users (id, email) values
  ('33333333-3333-3333-3333-333333333333', 'cy@example.com'),
  ('44444444-4444-4444-4444-444444444444', 'di@example.com');

set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';

insert into goals (id, title, kind, unit, period, period_target) values
  ('cccccccc-0000-0000-0000-000000000001', 'Read', 'habit', 'pages', 'daily', 10),
  ('cccccccc-0000-0000-0000-000000000002', 'Walk', 'habit', 'steps', 'daily', 5000),
  ('cccccccc-0000-0000-0000-000000000003', 'Code', 'habit', 'minutes', 'daily', 30);
select pg_temp.eq((get_plan_status() ->> 'goal_limit')::int, 200, 'plan status: goals are not limited by plan');
select pg_temp.eq((get_plan_status() ->> 'is_plus')::boolean, false, 'plan status: not plus');

-- Free users can't use shields; clients can't grant themselves Plus
do $$ begin
  perform use_streak_shield('cccccccc-0000-0000-0000-000000000001');
  raise exception 'FAIL shield without plus';
exception when sqlstate 'P0001' then raise notice 'ok  shields require Plus';
end $$;
do $$ begin
  update profiles set plus_expires_at = 'infinity';
  raise exception 'FAIL client wrote plan';
exception when insufficient_privilege then raise notice 'ok  plan columns are read-only';
end $$;
do $$ begin
  perform apply_subscription('33333333-3333-3333-3333-333333333333', 'infinity', 'x', true, 'normal', 'app_store');
  raise exception 'FAIL client applied subscription';
exception when insufficient_privilege then raise notice 'ok  apply_subscription is service-only';
end $$;

-- Subscribe (as the sync function would)
reset role;
set role service_role;
select pg_temp.eq((apply_subscription('33333333-3333-3333-3333-333333333333', now() + interval '1 year',
  'goalvance_plus_annual', true, 'trial', 'app_store') ->> 'is_plus')::boolean, true, 'subscription applied');
select pg_temp.eq((select free_credits from profiles where id = '33333333-3333-3333-3333-333333333333'), 300, 'monthly credits topped up to Plus');
-- Re-applying (renewal webhook) must not top up twice
select apply_subscription('33333333-3333-3333-3333-333333333333', now() + interval '1 year', 'goalvance_plus_annual', true, 'normal', 'app_store');
select pg_temp.eq((select count(*)::int from credit_ledger where user_id = '33333333-3333-3333-3333-333333333333' and reason = 'monthly_free'), 1, 'monthly allowance granted once');
select pg_temp.eq((select free_credits from profiles where id = '33333333-3333-3333-3333-333333333333'), 300, 'renewal does not double credits');
reset role;

set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
insert into goals (id, title, kind, unit, period, period_target)
values ('cccccccc-0000-0000-0000-000000000004', 'Gym', 'habit', 'sessions', 'weekly', 3);
select pg_temp.eq((get_plan_status() ->> 'goal_limit')::int, 200, 'same goal ceiling on Plus');
select pg_temp.eq((get_plan_status() ->> 'shields_left')::int, 2, 'two shields per month');

-- Streak broken yesterday: met 3 and 2 days ago, missed yesterday
reset role;
alter table check_ins disable trigger check_ins_validate;
insert into check_ins (goal_id, user_id, local_date, amount)
select g, '33333333-3333-3333-3333-333333333333', (now() at time zone 'UTC')::date - d, 100000
  from unnest(array['cccccccc-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000002',
                    'cccccccc-0000-0000-0000-000000000003']::uuid[]) g, generate_series(2, 3) d;
alter table check_ins enable trigger check_ins_validate;
set role authenticated;
select pg_temp.eq((select current_streak from goals where id = 'cccccccc-0000-0000-0000-000000000001'), 0, 'missed yesterday -> streak 0');

select pg_temp.eq((use_streak_shield('cccccccc-0000-0000-0000-000000000001') ->> 'current_streak')::int, 3, 'shield restores streak (2 days + shielded day)');
do $$ begin
  perform use_streak_shield('cccccccc-0000-0000-0000-000000000001');
  raise exception 'FAIL double shield';
exception when sqlstate 'P0001' then raise notice 'ok  shield not needed twice';
end $$;
do $$ begin
  perform use_streak_shield('cccccccc-0000-0000-0000-000000000004');
  raise exception 'FAIL shield with nothing to save';
exception when sqlstate 'P0001' then raise notice 'ok  no shield without a streak to save';
end $$;
select use_streak_shield('cccccccc-0000-0000-0000-000000000002');
do $$ begin
  perform use_streak_shield('cccccccc-0000-0000-0000-000000000003');
  raise exception 'FAIL third shield';
exception when sqlstate 'P0001' then raise notice 'ok  monthly shield quota enforced';
end $$;
select refresh_streaks();
select pg_temp.eq((select current_streak from goals where id = 'cccccccc-0000-0000-0000-000000000001'), 3, 'shielded streak survives refresh');

-- Subscription lapses: everything stays
reset role;
set role service_role;
select apply_subscription('33333333-3333-3333-3333-333333333333', now() - interval '1 second', 'goalvance_plus_annual', false, 'normal', 'app_store');
reset role;
set role authenticated;
select pg_temp.eq((select count(*)::int from goals), 4, 'goals kept after lapse');
-- Deleting two goals that earned the same badge keeps both badges (regression)
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'streak_d_3'), 2, 'two shielded goals earned Spark');
delete from goals where id in ('cccccccc-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'streak_d_3'), 2, 'badges survive goal deletion');

-- Reset progress keeps account + credits
select pg_temp.eq((select free_credits + bonus_credits from profiles) > 0, true, 'has credits before reset');
select reset_my_data();
select pg_temp.eq((select count(*)::int from goals) + (select count(*)::int from user_badges)
                + (select count(*)::int from check_ins) + (select count(*)::int from streak_shields), 0, 'reset wipes progress');
select pg_temp.eq((select free_credits from profiles), 300, 'reset keeps credits');

-- Other users can't see shields / plan
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select pg_temp.eq((select count(*)::int from profiles), 1, 'RLS: only own profile visible');
reset role;
\echo PLUS TESTS PASSED
