-- Admin-only schedule conflict checker for persisted class sessions.
-- Uses a fixed 15-minute minimum inter-venue buffer; it is not a route-time estimate.
create or replace function public.admin_check_session_conflicts(p_session_id uuid,p_court text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Hanya admin boleh menyemak konflik jadual.';
  end if;

  if not exists(select 1 from public.class_sessions where id=p_session_id) then
    raise exception 'Sesi tidak ditemui.';
  end if;

  with target as (
    select s.id,s.session_date,
      coalesce(s.start_time,c.start_time) as start_time,
      coalesce(s.end_time,c.end_time) as end_time,
      coalesce(s.venue_id,c.venue_id) as venue_id,
      coalesce(nullif(btrim(p_court),''),nullif(btrim(s.court),''),nullif(btrim(c.court),'')) as court,
      s.coach_id,c.coach_id as class_coach_id,c.extra_coach_ids,
      v.name as venue_name
    from public.class_sessions s
    join public.classes c on c.id=s.class_id
    left join public.venues v on v.id=coalesce(s.venue_id,c.venue_id)
    where s.id=p_session_id
  ),
  target_coaches as (
    select coach_id as staff_id from target where coach_id is not null
    union select class_coach_id from target where class_coach_id is not null
    union select unnest(extra_coach_ids) from target where extra_coach_ids is not null
    union select sg.coach_id from public.session_groups sg where sg.session_id=p_session_id and sg.coach_id is not null
    union select sa.staff_id from public.session_assignments sa
      where sa.session_id=p_session_id and sa.status in ('pending','accepted')
  ),
  other_sessions as (
    select s.id,s.session_date,
      coalesce(s.start_time,c.start_time) as start_time,
      coalesce(s.end_time,c.end_time) as end_time,
      coalesce(s.venue_id,c.venue_id) as venue_id,
      coalesce(nullif(btrim(s.court),''),nullif(btrim(c.court),'')) as court,
      v.name as venue_name,
      coalesce(s.status,'scheduled') as status
    from public.class_sessions s
    join public.classes c on c.id=s.class_id
    left join public.venues v on v.id=coalesce(s.venue_id,c.venue_id)
    cross join target t
    where s.id<>p_session_id
      and s.session_date=t.session_date
      and s.status in ('scheduled','held')
      and coalesce(s.start_time,c.start_time) is not null
      and coalesce(s.end_time,c.end_time) is not null
      and coalesce(s.end_time,c.end_time)>coalesce(s.start_time,c.start_time)
  ),
  other_coaches as (
    select os.id,os.session_date,os.start_time,os.end_time,os.venue_id,os.venue_name,sa.staff_id
      from other_sessions os
      join public.session_assignments sa on sa.session_id=os.id and sa.status in ('pending','accepted')
    union
    select os.id,os.session_date,os.start_time,os.end_time,os.venue_id,os.venue_name,sg.coach_id
      from other_sessions os
      join public.session_groups sg on sg.session_id=os.id
     where sg.coach_id is not null
    union
    select os.id,os.session_date,os.start_time,os.end_time,os.venue_id,os.venue_name,
      coalesce(s.coach_id,c.coach_id)
      from other_sessions os
      join public.class_sessions s on s.id=os.id
      join public.classes c on c.id=s.class_id
     where coalesce(s.coach_id,c.coach_id) is not null
    union
    select os.id,os.session_date,os.start_time,os.end_time,os.venue_id,os.venue_name,unnest(c.extra_coach_ids)
      from other_sessions os
      join public.class_sessions s on s.id=os.id
      join public.classes c on c.id=s.class_id
     where c.extra_coach_ids is not null
  ),
  issues as (
    select 'court_overlap'::text as issue_type,'block'::text as severity,
      'Court yang sama sudah digunakan pada masa bertindih.'::text as message,
      os.id as conflicting_session_id,os.session_date,os.start_time,os.end_time,
      os.venue_name,os.court,null::text as coach_names
    from target t join other_sessions os on
      t.venue_id=os.venue_id
      and t.court is not null and os.court is not null
      and lower(btrim(t.court))=lower(btrim(os.court))
      and t.session_date+ t.start_time < os.session_date+os.end_time
      and os.session_date+os.start_time < t.session_date+t.end_time
    union all
    select 'coach_overlap','block',
      'Coach yang sama telah ditugaskan pada sesi bertindih.',
      os.id,os.session_date,os.start_time,os.end_time,os.venue_name,os.court,
      string_agg(distinct st.full_name,', ')
    from target t
    join other_sessions os on
      t.session_date+t.start_time < os.session_date+os.end_time
      and os.session_date+os.start_time < t.session_date+t.end_time
    join other_coaches oc on oc.id=os.id
    join target_coaches tc on tc.staff_id=oc.staff_id
    left join public.staff st on st.id=oc.staff_id
    group by os.id,os.session_date,os.start_time,os.end_time,os.venue_name,os.court
    union all
    select 'coach_travel_buffer','warning',
      'Masa antara dua venue kurang daripada buffer perjalanan 15 minit.',
      os.id,os.session_date,os.start_time,os.end_time,os.venue_name,os.court,
      string_agg(distinct st.full_name,', ')
    from target t
    join other_sessions os on
      t.venue_id is distinct from os.venue_id
      and (
        (os.start_time >= t.end_time and os.start_time < t.end_time+interval '15 minutes')
        or (t.start_time >= os.end_time and t.start_time < os.end_time+interval '15 minutes')
      )
    join other_coaches oc on oc.id=os.id
    join target_coaches tc on tc.staff_id=oc.staff_id
    left join public.staff st on st.id=oc.staff_id
    group by os.id,os.session_date,os.start_time,os.end_time,os.venue_name,os.court
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'issue_type',issue_type,'severity',severity,'message',message,
    'conflicting_session_id',conflicting_session_id,
    'session_date',session_date,'start_time',start_time,'end_time',end_time,
    'venue_name',venue_name,'court',court,'coach_names',coach_names
  ) order by case severity when 'block' then 0 else 1 end, start_time),'[]'::jsonb)
  into v_result from issues;

  return v_result;
end;
$$;

revoke all on function public.admin_check_session_conflicts(uuid,text) from public, anon;
grant execute on function public.admin_check_session_conflicts(uuid,text) to authenticated;
