-- Goalvance free release: ten AI messages per UTC calendar day.
-- Existing monthly/bonus balances and subscription records are retained, but not spendable in daily mode.
-- Re-enable legacy allowances only with a coordinated paid-version release.
insert into public.app_config (key, value) values
  ('daily_credit_mode', '1'), ('free_daily_credits', '10'),
  ('signup_bonus_credits', '0'), ('ad_daily_cap', '0'),
  ('milestone_reward_credits', '0'), ('milestone_reward_monthly_cap', '0'),
  ('ai_monthly_budget_usd', '50'),
  ('ai_price_input_per_m', '0.15'), ('ai_price_output_per_m', '0.60')
on conflict (key) do update set value = excluded.value, updated_at = now();

alter table public.credit_ledger drop constraint credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check check (reason in
  ('signup_bonus','monthly_free','ad_reward','purchase','ai_usage','refund','admin','milestone','daily_ai_usage','daily_ai_refund'));

create or replace function public.daily_credit_mode()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.config_int('daily_credit_mode'), 0) = 1
$$;
revoke all on function public.daily_credit_mode() from public, anon, authenticated;
grant execute on function public.daily_credit_mode() to service_role;

-- A refund belongs to the original spend's UTC day, even if the request finishes after midnight.
-- Caller holds the user's profile lock; counting ledger reservations prevents simultaneous overspending.
create or replace function public._daily_credits_remaining(p_user_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, public.config_int('free_daily_credits') - coalesce(sum(-s.delta - coalesce(r.delta,0)),0)::int)
  from public.credit_ledger s
  left join public.credit_ledger r on r.user_id=s.user_id and r.ref=s.ref and r.bucket=s.bucket and r.reason='daily_ai_refund'
  where s.user_id=p_user_id and s.reason='daily_ai_usage'
    and s.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
    and s.created_at < (date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC'
$$;
revoke all on function public._daily_credits_remaining(uuid) from public, anon, authenticated;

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
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  if p_amount is null or p_amount <= 0 or p_ref is null or length(p_ref) = 0 then
    raise exception 'invalid credit request' using errcode = '22023';
  end if;
  if public.daily_credit_mode() then
    v_from_free := public._daily_credits_remaining(p_user_id);
    if v_from_free < p_amount then
      raise exception 'insufficient_credits' using errcode = 'P0001';
    end if;
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user_id, -p_amount, 'free', 'daily_ai_usage', p_ref);
    return v_from_free - p_amount;
  end if;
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

create or replace function public.refund_credits(p_user_id uuid, p_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  -- Handle daily reservations even if the mode changes while a request is running.
  insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
  select user_id, -delta, bucket, 'daily_ai_refund', ref from public.credit_ledger
  where user_id = p_user_id and reason = 'daily_ai_usage' and ref = p_ref
  on conflict (reason, ref, bucket) where ref is not null do nothing;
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
      'free_monthly', public.config_int('free_monthly_credits'), -- compatibility only
      'resets_at', ((date_trunc('day', now() at time zone 'UTC') + interval '1 day') at time zone 'UTC'),
      'ad_reward', 0, 'ads_left_today', 0);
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

  if public.daily_credit_mode() then return null; end if;

  select count(*) into v_today_count from public.credit_ledger
   where user_id = p_user_id and reason = 'ad_reward'
     and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if v_today_count >= public.config_int('ad_daily_cap') then return null; end if;

  return public.grant_credits(p_user_id, public.config_int('ad_reward_credits'), 'ad_reward', p_transaction_id);
end $$;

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
  if v_bonus > 0 then
    insert into public.credit_ledger (user_id, delta, bucket, reason, ref)
    values (new.id, v_bonus, 'bonus', 'signup_bonus', new.id::text);
  end if;
  return new;
end $$;

-- Keep service-only mutations private (CREATE OR REPLACE preserves existing ACLs).
revoke all on function public.spend_credits(uuid,int,text), public.refund_credits(uuid,text), public.grant_ad_reward(uuid,text) from public, anon, authenticated;
grant execute on function public.spend_credits(uuid,int,text), public.refund_credits(uuid,text), public.grant_ad_reward(uuid,text) to service_role;
revoke all on function public.get_credit_balance() from public, anon;
grant execute on function public.get_credit_balance() to authenticated;
