-- v1.1: unlimited free goals, manual completion, goal photos, AI budget guard.
\set QUIET on
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception 'FAIL %: expected %, got %', label, expected, actual; end if;
  raise notice 'ok  %', label;
end $$;

insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'ed@example.com');
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';

-- Free user can add many goals manually
insert into goals (title, kind, unit, period, period_target, emoji)
select 'Habit ' || i, 'habit', 'times', 'daily', 1, '✅' from generate_series(1, 12) i;
select pg_temp.eq((select count(*)::int from goals), 12, 'free user created 12 goals');

-- Car goal with photo + deadline; then "Mark as achieved"
insert into goals (id, title, kind, unit, target_value, deadline, emoji, image_url, category)
values ('eeeeeeee-0000-0000-0000-000000000001', 'Buy a Tesla Model 3', 'target', '$', 45000,
        (now() + interval '7 months')::date, '🚗', 'https://example.supabase.co/storage/v1/object/public/goal-images/x.jpg', 'finance');
update goals set emoji = '🏎️', image_url = null, title = 'Buy a Model 3 Long Range' where id = 'eeeeeeee-0000-0000-0000-000000000001';
select pg_temp.eq((select emoji from goals where id = 'eeeeeeee-0000-0000-0000-000000000001'), '🏎️', 'emoji editable');
update goals set kind = 'habit', period = 'weekly', period_target = 1 where id = 'eeeeeeee-0000-0000-0000-000000000001';
select pg_temp.eq((select kind from goals where id = 'eeeeeeee-0000-0000-0000-000000000001'), 'habit', 'type editable');
update goals set kind = 'target', period = null, period_target = null where id = 'eeeeeeee-0000-0000-0000-000000000001';

update goals set status = 'completed' where id = 'eeeeeeee-0000-0000-0000-000000000001';
select pg_temp.eq((select completed_at is not null from goals where id = 'eeeeeeee-0000-0000-0000-000000000001'), true, 'completed_at set');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'goal_completed'), 1, 'Finisher badge on manual completion');
update goals set status = 'active' where id = 'eeeeeeee-0000-0000-0000-000000000001';
select pg_temp.eq((select completed_at from goals where id = 'eeeeeeee-0000-0000-0000-000000000001'), null::timestamptz, 'reopening clears completed_at');
do $$ begin
  update goals set current_streak = 5 where id = 'eeeeeeee-0000-0000-0000-000000000001';
  raise exception 'FAIL derived column writable';
exception when insufficient_privilege then raise notice 'ok  derived columns still protected';
end $$;

-- AI budget is invisible to clients
do $$ begin
  perform record_ai_usage(1000, 1000);
  raise exception 'FAIL client recorded usage';
exception when insufficient_privilege then raise notice 'ok  AI usage is service-only';
end $$;
reset role;

set role service_role;
select pg_temp.eq((ai_budget_status() ->> 'ok')::boolean, true, 'budget ok at start');
-- 4,000 in + 400 out tokens = $0.0006
select pg_temp.eq(record_ai_usage(4000, 400), 0.0006, 'cost computed from token prices');
reset role;
update app_config set value = '0.001' where key = 'ai_monthly_budget_usd';
set role service_role;
select record_ai_usage(4000, 400);
select pg_temp.eq((ai_budget_status() ->> 'ok')::boolean, false, 'budget exhausted -> coach paused');
reset role;
update app_config set value = '150' where key = 'ai_monthly_budget_usd';
\echo V11 TESTS PASSED
