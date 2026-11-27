-- =============================================================================
-- v1.1: goals are free and unlimited (only AI usage is metered), goal photos,
-- manual completion, and a global monthly AI budget kill-switch.
-- =============================================================================

-- ---------- Unlimited goals for everyone (high ceiling only to stop abuse) ----------
update public.app_config set value = '200', updated_at = now() where key in ('max_active_goals', 'free_max_active_goals');

create or replace function public.enforce_goal_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.goals
        where user_id = new.user_id and status in ('active','paused')) >= public.config_int('max_active_goals') then
    raise exception 'goal_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.enforce_goal_limit_check(g public.goals)
returns public.goals
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.goals
        where user_id = g.user_id and status in ('active','paused') and id <> g.id) >= public.config_int('max_active_goals') then
    raise exception 'goal_limit_reached' using errcode = 'P0001';
  end if;
  return g;
end $$;

-- ---------- Goal photo (replaces the emoji when set) + editable type ----------
alter table public.goals add column image_url text check (char_length(image_url) <= 1024);
grant insert (image_url) on public.goals to authenticated;
grant update (image_url, kind) on public.goals to authenticated;

drop trigger goals_after_cadence_change on public.goals;
create trigger goals_after_cadence_change
  after update of kind, period, period_target, target_value, start_value on public.goals
  for each row execute function public.goals_after_change();

-- ---------- Manual completion ("Mark as achieved") ----------
create or replace function public.goals_status_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end $$;

create trigger goals_status_before before update of status on public.goals
  for each row execute function public.goals_status_before();

create or replace function public.goals_status_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.user_badges (user_id, goal_id, goal_title, badge_code)
    values (new.user_id, new.id, new.title, 'goal_completed')
    on conflict on constraint user_badges_unique do nothing;
  end if;
  return null;
end $$;

create trigger goals_status_after after update of status on public.goals
  for each row execute function public.goals_status_after();

-- ---------- Global AI budget (protects you from runaway OpenAI bills) ----------
insert into public.app_config (key, value) values
  ('ai_monthly_budget_usd',  '150'),    -- coach pauses for everyone once this is reached
  ('ai_price_input_per_m',   '0.10'),   -- keep in sync with your OpenAI model's pricing
  ('ai_price_output_per_m',  '0.50')
on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function public.config_num(p_key text)
returns numeric
language sql stable
set search_path = ''
as $$ select (value #>> '{}')::numeric from public.app_config where key = p_key $$;

create table public.ai_usage_monthly (
  month          date primary key,
  requests       int     not null default 0,
  input_tokens   bigint  not null default 0,
  output_tokens  bigint  not null default 0,
  cost_usd       numeric(12,4) not null default 0,
  updated_at     timestamptz not null default now()
);
alter table public.ai_usage_monthly enable row level security;   -- no client access at all

create or replace function public.record_ai_usage(p_input int, p_output int)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cost  numeric := (greatest(p_input, 0) * public.config_num('ai_price_input_per_m')
                    + greatest(p_output, 0) * public.config_num('ai_price_output_per_m')) / 1000000;
  v_total numeric;
begin
  insert into public.ai_usage_monthly as u (month, requests, input_tokens, output_tokens, cost_usd)
  values (date_trunc('month', now() at time zone 'UTC')::date, 1, p_input, p_output, v_cost)
  on conflict (month) do update
     set requests = u.requests + 1, input_tokens = u.input_tokens + excluded.input_tokens,
         output_tokens = u.output_tokens + excluded.output_tokens, cost_usd = u.cost_usd + excluded.cost_usd,
         updated_at = now()
  returning cost_usd into v_total;
  return v_total;
end $$;

create or replace function public.ai_budget_status()
returns jsonb
language sql stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'spent', coalesce(u.cost_usd, 0),
    'budget', public.config_num('ai_monthly_budget_usd'),
    'ok', coalesce(u.cost_usd, 0) < public.config_num('ai_monthly_budget_usd'),
    'requests', coalesce(u.requests, 0))
  from (select 1) x
  left join public.ai_usage_monthly u on u.month = date_trunc('month', now() at time zone 'UTC')::date
$$;

revoke all on function public.record_ai_usage(int, int), public.ai_budget_status(), public.config_num(text) from public, anon;
grant execute on function public.record_ai_usage(int, int), public.ai_budget_status() to service_role;
grant execute on function public.config_num(text) to authenticated, service_role;

-- ---------- Goal photo storage ----------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('goal-images', 'goal-images', true, 3145728, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;
    execute $p$create policy "goal image upload own folder" on storage.objects for insert to authenticated
      with check (bucket_id = 'goal-images' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "goal image update own folder" on storage.objects for update to authenticated
      using (bucket_id = 'goal-images' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
    execute $p$create policy "goal image delete own folder" on storage.objects for delete to authenticated
      using (bucket_id = 'goal-images' and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  end if;
end $$;
