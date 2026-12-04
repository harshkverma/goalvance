-- Free release: 10 AI messages per UTC day (daily-credit mode), as shipped.
\set QUIET on
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception 'FAIL %: expected %, got %', label, expected, actual; end if;
  raise notice 'ok  %', label;
end $$;

-- Restore exactly what the migration ships.
update app_config set value = v.value::jsonb from (values
  ('daily_credit_mode','1'), ('free_daily_credits','10'), ('signup_bonus_credits','0'), ('ad_daily_cap','3'), ('ad_reward_credits','3'),
  ('milestone_reward_credits','0'), ('milestone_reward_monthly_cap','0'),
  ('ai_monthly_budget_usd','50'), ('ai_price_input_per_m','0.15'), ('ai_price_output_per_m','0.60')
) as v(key, value) where app_config.key = v.key;

insert into auth.users (id, email) values ('88888888-8888-8888-8888-888888888888', 'hi@example.com');
select pg_temp.eq((select bonus_credits from profiles where id = '88888888-8888-8888-8888-888888888888'), 0, 'no signup bonus in free release');

set role authenticated;
set request.jwt.claim.sub = '88888888-8888-8888-8888-888888888888';
select pg_temp.eq((get_credit_balance() ->> 'total')::int, 10, '10 messages available today');
select pg_temp.eq(get_credit_balance() ->> 'allowance_period', 'daily', 'balance reports daily allowance');
do $$ begin
  perform spend_credits('88888888-8888-8888-8888-888888888888', 1, 'hack');
  raise exception 'FAIL client spent credits directly';
exception when insufficient_privilege then raise notice 'ok  spend_credits is service-only';
end $$;
reset role;

set role service_role;
select spend_credits('88888888-8888-8888-8888-888888888888', 1, 'd-' || i) from generate_series(1, 10) i;
do $$ begin
  perform spend_credits('88888888-8888-8888-8888-888888888888', 1, 'd-11');
  raise exception 'FAIL 11th message allowed';
exception when sqlstate 'P0001' then raise notice 'ok  11th message today is refused';
end $$;
select refund_credits('88888888-8888-8888-8888-888888888888', 'd-10');
select refund_credits('88888888-8888-8888-8888-888888888888', 'd-10');   -- duplicate refund ignored
select pg_temp.eq(spend_credits('88888888-8888-8888-8888-888888888888', 1, 'd-12'), 0, 'failed request refunded once, usable again');
-- Rewarded ads add to today's allowance (3 credits each, 3 ads a day), idempotent per transaction.
select pg_temp.eq(grant_ad_reward('88888888-8888-8888-8888-888888888888', 'ad-1'), 3, 'ad adds 3 credits to today');
select pg_temp.eq(grant_ad_reward('88888888-8888-8888-8888-888888888888', 'ad-1'), 3, 'retried callback grants nothing extra');
select pg_temp.eq(grant_ad_reward('88888888-8888-8888-8888-888888888888', 'ad-2'), 6, 'second ad');
select pg_temp.eq(grant_ad_reward('88888888-8888-8888-8888-888888888888', 'ad-3'), 9, 'third ad');
select pg_temp.eq(grant_ad_reward('88888888-8888-8888-8888-888888888888', 'ad-4'), null::int, 'fourth ad today refused (cap 3)');
select pg_temp.eq(spend_credits('88888888-8888-8888-8888-888888888888', 9, 'd-ads'), 0, 'ad credits are spendable');
select pg_temp.eq((select coalesce(sum(bonus_credits),0)::int from profiles where id = '88888888-8888-8888-8888-888888888888'), 0, 'ad credits never become carry-over bonus');
reset role;
set role authenticated;
select pg_temp.eq((get_credit_balance() ->> 'ads_left_today')::int, 0, 'balance reports no ads left');
select pg_temp.eq((get_credit_balance() ->> 'ad_credits_today')::int, 9, 'balance reports ad credits today');
reset role;

-- Yesterday's usage doesn't count against today.
update credit_ledger set created_at = created_at - interval '1 day'
 where user_id = '88888888-8888-8888-8888-888888888888' and reason in ('daily_ai_usage', 'daily_ai_refund', 'ad_reward');
set role authenticated;
select pg_temp.eq((get_credit_balance() ->> 'total')::int, 10, 'allowance resets the next UTC day');
select pg_temp.eq((get_credit_balance() ->> 'ads_left_today')::int, 3, 'ad limit resets the next UTC day');

-- Milestones still complete, but award no credits in the free release.
insert into goals (id, title, kind, unit, target_value) values ('dddddddd-0000-0000-0000-000000000001', 'Save $1,000', 'target', '$', 1000);
select count(*) from replace_milestones('dddddddd-0000-0000-0000-000000000001', '[{"title":"First $100","target_value":100}]'::jsonb);
select log_check_in('dddddddd-0000-0000-0000-000000000001', 150);
select pg_temp.eq((select reached_at is not null from goal_milestones where goal_id = 'dddddddd-0000-0000-0000-000000000001'), true, 'milestone reached');
select pg_temp.eq((select credits_awarded from goal_milestones where goal_id = 'dddddddd-0000-0000-0000-000000000001'), 0, 'no milestone credits in daily mode');
reset role;
\echo V13 DAILY CREDIT TESTS PASSED
