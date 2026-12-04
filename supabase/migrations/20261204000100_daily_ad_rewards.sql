-- Rewarded ads in the free (daily-credit) release: each verified ad adds credits to TODAY's allowance.
-- Ad credits expire with the day like the free allowance (nothing carries over), so the daily
-- cost ceiling stays predictable: free_daily_credits + ad_daily_cap * ad_reward_credits per user.
-- Daily ad grants are ledger rows with reason 'ad_reward' and bucket 'free' (legacy mode used 'bonus').
insert into public.app_config (key, value) values ('ad_daily_cap', '3'), ('ad_reward_credits', '3')
on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function public._daily_ad_credits_today(p_user_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(delta), 0)::int from public.credit_ledger
   where user_id = p_user_id and reason = 'ad_reward' and bucket = 'free'
     and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
     and created_at < (date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC'
$$;
revoke all on function public._daily_ad_credits_today(uuid) from public, anon, authenticated;

-- Same as before, plus today's ad credits.
create or replace function public._daily_credits_remaining(p_user_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, public.config_int('free_daily_credits') + public._daily_ad_credits_today(p_user_id) - (
    select coalesce(sum(-s.delta - coalesce(r.delta, 0)), 0)::int
      from public.credit_ledger s
      left join public.credit_ledger r on r.user_id = s.user_id and r.ref = s.ref and r.bucket = s.bucket and r.reason = 'daily_ai_refund'
     where s.user_id = p_user_id and s.reason = 'daily_ai_usage'
       and s.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
       and s.created_at < (date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC'))
$$;
revoke all on function public._daily_credits_remaining(uuid) from public, anon, authenticated;

create or replace function public._daily_ads_watched_today(p_user_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.credit_ledger
   where user_id = p_user_id and reason = 'ad_reward' and bucket = 'free'
     and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
$$;
revoke all on function public._daily_ads_watched_today(uuid) from public, anon, authenticated;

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

  if public.daily_credit_mode() then
    -- Google may retry a callback: the same transaction id never grants twice.
    if exists (select 1 from public.credit_ledger where reason = 'ad_reward' and ref = p_transaction_id) then
      return public._daily_credits_remaining(p_user_id);
    end if;
    if public._daily_ads_watched_today(p_user_id) >= public.config_int('ad_daily_cap') then return null; end if;
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, public.config_int('ad_reward_credits'), 'free', 'ad_reward', p_transaction_id)
    on conflict (reason, ref, bucket) where ref is not null do nothing;
    return public._daily_credits_remaining(p_user_id);
  end if;

  select count(*) into v_today_count from public.credit_ledger
   where user_id = p_user_id and reason = 'ad_reward'
     and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if v_today_count >= public.config_int('ad_daily_cap') then return null; end if;

  return public.grant_credits(p_user_id, public.config_int('ad_reward_credits'), 'ad_reward', p_transaction_id);
end $$;

create or replace function public.get_credit_balance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  p public.profiles%rowtype;
  v_remaining int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = v_uid for update;
  if public.daily_credit_mode() then
    v_remaining := public._daily_credits_remaining(v_uid);
    return jsonb_build_object(
      'free', v_remaining, 'bonus', 0, 'total', v_remaining,
      'free_daily', public.config_int('free_daily_credits'), 'allowance_period', 'daily',
      'ad_credits_today', public._daily_ad_credits_today(v_uid),
      'free_monthly', public.config_int('free_monthly_credits'), -- compatibility only
      'resets_at', ((date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC'),
      'ad_reward', public.config_int('ad_reward_credits'),
      'ads_left_today', greatest(0, public.config_int('ad_daily_cap') - public._daily_ads_watched_today(v_uid)));
  end if;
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

revoke all on function public.grant_ad_reward(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_ad_reward(uuid, text) to service_role;
