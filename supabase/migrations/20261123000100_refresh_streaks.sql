-- Streaks are recomputed on every check-in. If a user stops logging, the stored
-- current_streak would stay stale until the next check-in. The app calls this RPC when
-- it loads goals; it only recomputes goals whose streak could have lapsed, so it's cheap.
create or replace function public.refresh_streaks()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_today date;
  v_n     int := 0;
  r       record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select (now() at time zone timezone)::date into v_today from public.profiles where id = v_uid;

  for r in
    select id from public.goals
     where user_id = v_uid and current_streak > 0 and last_check_in < v_today - 1
  loop
    perform public.recompute_goal(r.id);
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    -- goals may be fine but the activity streak can still lapse
    perform public.recompute_activity_streak(v_uid);
  end if;
  return v_n;
end $$;

revoke all on function public.refresh_streaks() from public, anon;
grant execute on function public.refresh_streaks() to authenticated;
