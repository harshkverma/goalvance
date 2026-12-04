-- v1.2: milestones + rewards, reminder days.
\set QUIET on
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception 'FAIL %: expected %, got %', label, expected, actual; end if;
  raise notice 'ok  %', label;
end $$;

insert into auth.users (id, email) values
  ('66666666-6666-6666-6666-666666666666', 'fi@example.com'),
  ('77777777-7777-7777-7777-777777777777', 'gu@example.com');
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';

-- Car goal: $45k, already saved $5k, three milestones
insert into goals (id, title, kind, unit, target_value, start_value, emoji, reminder_days)
values ('f0000000-0000-0000-0000-000000000001', 'Buy a Tesla Model 3', 'target', '$', 45000, 5000, '🚗', '{1,3,5}');
select pg_temp.eq((select reminder_days from goals where id = 'f0000000-0000-0000-0000-000000000001'), '{1,3,5}'::smallint[], 'reminder days saved');

select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000001', '[
  {"title":"Save $10,000","metric":"total","target_value":10000,"reward":"Test drive day"},
  {"title":"Halfway: $22,500","metric":"total","target_value":22500,"due_date":"2027-03-01","reward":"Dinner out"},
  {"title":"Down payment ready","metric":"total","target_value":45000,"reward":"Pick the color"}]'::jsonb);
select pg_temp.eq((select count(*)::int from goal_milestones), 3, 'milestones created');
select pg_temp.eq((select count(*)::int from goal_milestones where reached_at is not null), 0, 'none reached yet');

-- Reach milestone 1
select pg_temp.eq(jsonb_array_length(log_check_in('f0000000-0000-0000-0000-000000000001', 5500) -> 'new_milestones'), 1, 'milestone 1 reached on check-in');
select pg_temp.eq((select credits_awarded from goal_milestones where position = 0), 1, 'reward: +1 AI credit');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'milestone_1'), 1, 'First Milestone badge');
select pg_temp.eq((log_check_in('f0000000-0000-0000-0000-000000000001', 1) -> 'next_milestone' ->> 'title'), 'Halfway: $22,500', 'next milestone returned');

-- Clients can't fake reaching milestones
do $$ begin
  update goal_milestones set reached_at = now() where position = 1;
  raise exception 'FAIL client set reached_at';
exception when insufficient_privilege then raise notice 'ok  reached_at is server-only';
end $$;

do $$ begin
  insert into streak_shields (user_id, goal_id, period_ix) values ('66666666-6666-6666-6666-666666666666', 'f0000000-0000-0000-0000-000000000001', 1);
  raise exception 'FAIL client inserted shield';
exception when insufficient_privilege then raise notice 'ok  shields cannot be self-granted';
end $$;
select pg_temp.eq(has_table_privilege('authenticated', 'public.ai_usage_monthly', 'SELECT'), false, 'AI usage table hidden from clients');

-- Editing upcoming milestones keeps reached ones
select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000001', '[
  {"title":"$25k saved","metric":"total","target_value":25000,"reward":"Weekend away"},
  {"title":"Down payment ready","metric":"total","target_value":45000}]'::jsonb);
select pg_temp.eq((select count(*)::int from goal_milestones), 3, 'reached kept + 2 new');
select pg_temp.eq((select title from goal_milestones where reached_at is not null), 'Save $10,000', 'reached milestone untouched');

-- A milestone that is already met when created is marked reached but earns no credits (anti-farming)
select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000001', '[
  {"title":"Already there","metric":"total","target_value":100},
  {"title":"$25k saved","metric":"total","target_value":25000},
  {"title":"Down payment ready","metric":"total","target_value":45000}]'::jsonb);
select pg_temp.eq((select credits_awarded from goal_milestones where title = 'Already there'), 0, 'no reward for pre-met milestone');
select pg_temp.eq((select reached_at is not null from goal_milestones where title = 'Already there'), true, 'pre-met milestone marked reached');

-- Reaching the goal's target completes it
select log_check_in('f0000000-0000-0000-0000-000000000001', 40000);
select pg_temp.eq((select status from goals where id = 'f0000000-0000-0000-0000-000000000001'), 'completed', 'target reached -> goal completed');
select pg_temp.eq((select count(*)::int from goal_milestones where reached_at is null), 0, 'every milestone reached');
select pg_temp.eq((select count(*)::int from user_badges where badge_code = 'goal_completed'), 1, 'Finisher badge');

-- Habit with streak + periods milestones: reaching them all does NOT complete it
insert into goals (id, title, kind, unit, period, period_target, emoji)
values ('f0000000-0000-0000-0000-000000000002', 'Meditate', 'habit', 'minutes', 'daily', 10, '🧘');
select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000002', '[
  {"title":"3-day streak","metric":"streak","target_value":3,"reward":"Favorite tea"},
  {"title":"5 sessions done","metric":"periods","target_value":5}]'::jsonb);
reset role;
alter table check_ins disable trigger check_ins_validate;
insert into check_ins (goal_id, user_id, local_date, amount)
select 'f0000000-0000-0000-0000-000000000002', '66666666-6666-6666-6666-666666666666', (now() at time zone 'UTC')::date - d, 10
  from generate_series(1, 4) d;
alter table check_ins enable trigger check_ins_validate;
set role authenticated;
select pg_temp.eq((select count(*)::int from goal_milestones where goal_id = 'f0000000-0000-0000-0000-000000000002' and reached_at is not null), 1, 'streak milestone reached at 4-day streak');
select pg_temp.eq((select periods_met from goals where id = 'f0000000-0000-0000-0000-000000000002'), 4, 'periods_met tracked');
select log_check_in('f0000000-0000-0000-0000-000000000002', 10);
select pg_temp.eq((select status from goals where id = 'f0000000-0000-0000-0000-000000000002'), 'active', 'habit stays in progress after final milestone');
select pg_temp.eq((select count(*)::int from goal_milestones where goal_id = 'f0000000-0000-0000-0000-000000000002' and reached_at is null), 0, 'habit milestones all reached');

-- Target goal: every milestone reached but target not reached -> still in progress
insert into goals (id, title, kind, unit, target_value) values ('f0000000-0000-0000-0000-000000000009', 'Run a 10k race', 'target', 'km', 10);
select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000009', '[{"title":"Run 3 km","target_value":3}]'::jsonb);
select jsonb_array_length(log_check_in('f0000000-0000-0000-0000-000000000009', 3) -> 'new_milestones');
select pg_temp.eq((select status from goals where id = 'f0000000-0000-0000-0000-000000000009'), 'active', 'only milestone reached, target not -> in progress');
select log_check_in('f0000000-0000-0000-0000-000000000009', 7);
select pg_temp.eq((select status from goals where id = 'f0000000-0000-0000-0000-000000000009'), 'completed', 'target reached -> completed');

-- Monthly reward cap
reset role;
-- Cap = credits already earned this month + 2
update app_config set value = to_jsonb(((select coalesce(sum(delta),0) from credit_ledger where reason = 'milestone') + 2)::text)
 where key = 'milestone_reward_monthly_cap';
set role authenticated;
insert into goals (id, title, kind, unit, target_value) values ('f0000000-0000-0000-0000-000000000003', 'Read 30 books', 'target', 'books', 30);
select count(*) from replace_milestones('f0000000-0000-0000-0000-000000000003',
  '[{"title":"5 books","target_value":5},{"title":"10 books","target_value":10},{"title":"20 books","target_value":20},{"title":"30 books","target_value":30}]'::jsonb);
select log_check_in('f0000000-0000-0000-0000-000000000003', 25);
select pg_temp.eq((select count(*)::int from goal_milestones where goal_id = 'f0000000-0000-0000-0000-000000000003' and reached_at is not null), 3, 'three book milestones reached');
select pg_temp.eq((select sum(credits_awarded)::int from goal_milestones where goal_id = 'f0000000-0000-0000-0000-000000000003'), 2, 'milestone credits capped per month');
reset role;
update app_config set value = '10' where key = 'milestone_reward_monthly_cap';

-- Another user can't add milestones to my goal or see mine
set role authenticated;
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
select pg_temp.eq((select count(*)::int from goal_milestones), 0, 'RLS hides milestones');
do $$ begin
  perform replace_milestones('f0000000-0000-0000-0000-000000000003', '[{"title":"x","target_value":1}]'::jsonb);
  raise exception 'FAIL cross-user milestones';
exception when sqlstate 'P0002' then raise notice 'ok  cross-user milestone edit rejected';
end $$;
do $$ begin
  insert into goal_milestones (goal_id, user_id, title, target_value)
  values ('f0000000-0000-0000-0000-000000000003', '77777777-7777-7777-7777-777777777777', 'x', 1);
  raise exception 'FAIL cross-user insert';
exception when insufficient_privilege then raise notice 'ok  cross-user milestone insert blocked by RLS';
end $$;
reset role;
\echo V12 TESTS PASSED
