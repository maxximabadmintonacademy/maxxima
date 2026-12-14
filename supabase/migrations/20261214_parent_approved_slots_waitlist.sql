-- Parent-facing approved group slots and session-specific waitlist.
-- Functions run as SECURITY DEFINER but validate the authenticated parent and student ownership.
create or replace function public.parent_approved_slots(p_from date default current_date, p_days integer default 21)
returns table(
  session_id uuid, class_id uuid, session_date date, start_time time, end_time time,
  programme text, programme_id uuid, venue text, venue_id uuid, coach text, coach_id uuid,
  age_band text, court text, categories text[], capacity integer, booked integer, left_count integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'parent' then
    raise exception 'Hanya akaun ibu bapa boleh melihat slot terbuka.';
  end if;
  return query
  select s.id, c.id, s.session_date,
         coalesce(s.start_time,c.start_time), coalesce(s.end_time,c.end_time),
         p.name, p.id, v.name, v.id, st.full_name, coalesce(s.coach_id,c.coach_id),
         coalesce(s.age_band,c.age_band), s.court, c.categories,
         coalesce(s.cap,c.capacity,0)::integer,
         (
           select count(distinct e.student_id)::integer
           from public.class_enrolments e
           join public.students x on x.id=e.student_id and x.status='active'
           where e.class_id=c.id
         ) + (
           select count(distinct a.student_id)::integer
           from public.attendance a
           join public.students x on x.id=a.student_id and x.status='active'
           where a.session_id=s.id and a.status='booked'
             and not exists (select 1 from public.class_enrolments e where e.class_id=c.id and e.student_id=a.student_id)
         ) + (
           select count(distinct b.student_id)::integer
           from public.booking_requests b
           join public.students x on x.id=b.student_id and x.status='active'
           where b.session_id=s.id and b.status in ('new','accepted')
             and not exists (select 1 from public.class_enrolments e where e.class_id=c.id and e.student_id=b.student_id)
             and not exists (select 1 from public.attendance a where a.session_id=s.id and a.student_id=b.student_id and a.status='booked')
         ) as booked,
         greatest(0,coalesce(s.cap,c.capacity,0)::integer - (
           select count(distinct e.student_id)::integer
           from public.class_enrolments e
           join public.students x on x.id=e.student_id and x.status='active'
           where e.class_id=c.id
         ) - (
           select count(distinct a.student_id)::integer
           from public.attendance a
           join public.students x on x.id=a.student_id and x.status='active'
           where a.session_id=s.id and a.status='booked'
             and not exists (select 1 from public.class_enrolments e where e.class_id=c.id and e.student_id=a.student_id)
         ) - (
           select count(distinct b.student_id)::integer
           from public.booking_requests b
           join public.students x on x.id=b.student_id and x.status='active'
           where b.session_id=s.id and b.status in ('new','accepted')
             and not exists (select 1 from public.class_enrolments e where e.class_id=c.id and e.student_id=b.student_id)
             and not exists (select 1 from public.attendance a where a.session_id=s.id and a.student_id=b.student_id and a.status='booked')
         )) as left_count
  from public.class_sessions s
  join public.classes c on c.id=s.class_id and c.active
  join public.programmes p on p.id=c.programme_id and p.kind='group'
  left join public.venues v on v.id=coalesce(s.venue_id,c.venue_id)
  left join public.staff st on st.id=coalesce(s.coach_id,c.coach_id)
  where s.slot_state='open' and s.status <> 'cancelled'
    and s.session_date between p_from and p_from + greatest(1,least(coalesce(p_days,21),21))
    and public.session_start(c.id,s.session_date) > now()
  order by s.session_date, coalesce(s.start_time,c.start_time);
end;
$$;
revoke all on function public.parent_approved_slots(date,integer) from public, anon;
grant execute on function public.parent_approved_slots(date,integer) to authenticated;

create or replace function public.parent_request_approved_slot(p_student uuid, p_session uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.class_sessions;
  v_class public.classes;
  v_booked integer;
  v_request uuid;
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'parent'
     or p_student is null or not exists(select 1 from public.students st where st.id=p_student and st.guardian_id=auth.uid() and st.status='active' and st.merged_into is null and st.archived_at is null) then
    raise exception 'Tiada kebenaran untuk pelajar ini.';
  end if;
  select * into v_session from public.class_sessions
   where id=p_session for update;
  if not found or v_session.slot_state <> 'open' or v_session.status='cancelled' then
    raise exception 'Slot tidak lagi dibuka.';
  end if;
  if v_session.session_date < (now() at time zone 'Asia/Kuala_Lumpur')::date or v_session.session_date > (now() at time zone 'Asia/Kuala_Lumpur')::date + 21 then
    raise exception 'Tarikh slot di luar tempoh tempahan.';
  end if;
  if public.session_start(v_session.class_id,v_session.session_date) <= now() then
    raise exception 'Sesi sudah bermula.';
  end if;
  select * into v_class from public.classes where id=v_session.class_id and active;
  if not found then raise exception 'Kelas tidak aktif.'; end if;
  if exists(select 1 from public.class_enrolments where class_id=v_class.id and student_id=p_student) then
    raise exception 'Pelajar sudah berada dalam kelas tetap.';
  end if;
  if exists(select 1 from public.attendance where session_id=p_session and student_id=p_student and status in ('booked','present','late')) then
    raise exception 'Pelajar sudah mempunyai tempahan untuk slot ini.';
  end if;
  if exists(select 1 from public.booking_requests where session_id=p_session and student_id=p_student and status in ('new','accepted')) then
    raise exception 'Permintaan tempahan sudah dihantar.';
  end if;
  select
    (select count(distinct e.student_id)::integer from public.class_enrolments e join public.students x on x.id=e.student_id and x.status='active' where e.class_id=v_class.id)
    + (select count(distinct a.student_id)::integer from public.attendance a join public.students x on x.id=a.student_id and x.status='active' where a.session_id=p_session and a.status='booked' and not exists(select 1 from public.class_enrolments e where e.class_id=v_class.id and e.student_id=a.student_id))
    + (select count(distinct b.student_id)::integer from public.booking_requests b join public.students x on x.id=b.student_id and x.status='active' where b.session_id=p_session and b.status in ('new','accepted') and not exists(select 1 from public.class_enrolments e where e.class_id=v_class.id and e.student_id=b.student_id) and not exists(select 1 from public.attendance a where a.session_id=p_session and a.student_id=b.student_id and a.status='booked'))
  into v_booked;
  if v_booked >= coalesce(v_session.cap,v_class.capacity,0) then
    raise exception 'Slot sudah penuh. Sertai waitlist.';
  end if;
  insert into public.booking_requests(student_id,requested_by,kind,action,class_id,session_date,programme_id,venue_id,session_id,status,created_at)
  values(p_student,auth.uid(),'group','book',v_class.id,v_session.session_date,v_class.programme_id,coalesce(v_session.venue_id,v_class.venue_id),v_session.id,'new',now())
  returning id into v_request;
  return v_request;
end;
$$;
revoke all on function public.parent_request_approved_slot(uuid,uuid) from public, anon;
grant execute on function public.parent_request_approved_slot(uuid,uuid) to authenticated;

create or replace function public.parent_join_slot_waitlist(p_student uuid, p_session uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.class_sessions;
  v_class public.classes;
  v_booked integer;
  v_id uuid;
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'parent'
     or p_student is null or not exists(select 1 from public.students st where st.id=p_student and st.guardian_id=auth.uid() and st.status='active' and st.merged_into is null and st.archived_at is null) then
    raise exception 'Tiada kebenaran untuk pelajar ini.';
  end if;
  select * into v_session from public.class_sessions where id=p_session for update;
  if not found or v_session.slot_state <> 'open' or v_session.status='cancelled' then
    raise exception 'Slot tidak lagi dibuka.';
  end if;
  if public.session_start(v_session.class_id,v_session.session_date) <= now() then
    raise exception 'Sesi sudah bermula.';
  end if;
  select * into v_class from public.classes where id=v_session.class_id and active;
  if not found then raise exception 'Kelas tidak aktif.'; end if;
  if exists(select 1 from public.class_enrolments where class_id=v_class.id and student_id=p_student)
     or exists(select 1 from public.attendance where session_id=p_session and student_id=p_student and status in ('booked','present','late'))
     or exists(select 1 from public.booking_requests where session_id=p_session and student_id=p_student and status in ('new','accepted')) then
    raise exception 'Pelajar sudah ditempah atau mempunyai permintaan aktif.';
  end if;
  select
    (select count(distinct e.student_id)::integer from public.class_enrolments e join public.students x on x.id=e.student_id and x.status='active' where e.class_id=v_class.id)
    + (select count(distinct a.student_id)::integer from public.attendance a join public.students x on x.id=a.student_id and x.status='active' where a.session_id=p_session and a.status='booked' and not exists(select 1 from public.class_enrolments e where e.class_id=v_class.id and e.student_id=a.student_id))
    + (select count(distinct b.student_id)::integer from public.booking_requests b join public.students x on x.id=b.student_id and x.status='active' where b.session_id=p_session and b.status in ('new','accepted') and not exists(select 1 from public.class_enrolments e where e.class_id=v_class.id and e.student_id=b.student_id) and not exists(select 1 from public.attendance a where a.session_id=p_session and a.student_id=b.student_id and a.status='booked'))
  into v_booked;
  if v_booked < coalesce(v_session.cap,v_class.capacity,0) then
    raise exception 'Masih ada tempat. Sila hantar permintaan tempahan.';
  end if;
  insert into public.slot_waitlist(session_id,student_id,status,created_by)
  values(p_session,p_student,'waiting',auth.uid())
  on conflict(session_id,student_id) do update
    set status='waiting', created_at=now(), created_by=auth.uid(), promoted_at=null
    where public.slot_waitlist.status in ('left','expired')
  returning id into v_id;
  if v_id is null then raise exception 'Pelajar sudah berada dalam waitlist untuk slot ini.'; end if;
  return v_id;
end;
$$;
revoke all on function public.parent_join_slot_waitlist(uuid,uuid) from public, anon;
grant execute on function public.parent_join_slot_waitlist(uuid,uuid) to authenticated;

create or replace function public.parent_leave_slot_waitlist(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'parent' then
    raise exception 'Hanya akaun ibu bapa boleh mengubah waitlist.';
  end if;
  update public.slot_waitlist w set status='left'
   where w.id=p_id and w.status='waiting'
     and w.student_id in (select public.parent_student_ids());
  get diagnostics v_count = row_count;
  return v_count=1;
end;
$$;
revoke all on function public.parent_leave_slot_waitlist(uuid) from public, anon;
grant execute on function public.parent_leave_slot_waitlist(uuid) to authenticated;
