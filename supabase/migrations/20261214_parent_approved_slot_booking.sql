-- Parent booking requests are allowed only for slots explicitly approved by an admin.
-- The session row is locked while capacity and duplicate requests are checked.
create or replace function public.parent_request_approved_slot(
  p_student uuid,
  p_class uuid,
  p_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.class_sessions;
  v_class public.classes;
  v_programme public.programmes;
  v_capacity integer;
  v_booked integer;
  v_request public.booking_requests;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if auth.uid() is null then
    raise exception 'Sila log masuk sebagai ibu bapa.';
  end if;
  if p_date < v_today or p_date > v_today + 21 then
    raise exception 'Slot ini di luar tempoh tempahan.';
  end if;

  select * into v_class
    from public.classes
   where id = p_class;
  if not found then raise exception 'Kelas tidak ditemui.'; end if;

  select * into v_programme
    from public.programmes
   where id = v_class.programme_id;
  if not found or v_programme.kind <> 'group' then
    raise exception 'Tempahan ini bukan untuk sesi kumpulan.';
  end if;

  if not exists (
    select 1 from public.students st
     where st.id = p_student
       and st.guardian_id = auth.uid()
       and st.status = 'active'
       and st.merged_into is null
       and st.archived_at is null
  ) then
    raise exception 'Pelajar tidak dipautkan kepada akaun ibu bapa ini atau tidak aktif.';
  end if;

  select * into v_session
    from public.class_sessions
   where class_id = p_class
     and session_date = p_date
     and slot_state = 'open'
     and status <> 'cancelled'
   for update;
  if not found then
    raise exception 'Slot belum diluluskan, telah ditutup atau tidak lagi tersedia.';
  end if;

  if exists (
    select 1 from public.class_enrolments e
     where e.class_id = p_class and e.student_id = p_student
  ) then
    raise exception 'Anak anda sudah berdaftar dalam kelas tetap ini.';
  end if;

  if exists (
    select 1 from public.attendance a
     where a.session_id = v_session.id
       and a.student_id = p_student
       and a.status = 'booked'
  ) or exists (
    select 1 from public.booking_requests b
     where b.student_id = p_student
       and b.class_id = p_class
       and b.session_date = p_date
       and b.status in ('new','accepted')
  ) then
    raise exception 'Anak anda sudah mempunyai tempahan atau permintaan untuk slot ini.';
  end if;

  v_capacity := coalesce(v_session.cap, v_class.capacity, 0);
  select count(distinct q.student_id)::integer into v_booked
    from (
      select e.student_id
        from public.class_enrolments e
        join public.students st on st.id = e.student_id and st.status = 'active'
       where e.class_id = p_class
      union
      select a.student_id
        from public.attendance a
        join public.students st on st.id = a.student_id and st.status = 'active'
       where a.session_id = v_session.id and a.status = 'booked'
    ) q;

  if v_capacity <= 0 or v_booked >= v_capacity then
    raise exception 'Slot sudah penuh. Sila hubungi admin untuk senarai menunggu.';
  end if;

  insert into public.booking_requests (
    student_id, requested_by, kind, class_id, session_date,
    programme_id, venue_id, status
  ) values (
    p_student, auth.uid(), 'group', p_class, p_date,
    v_class.programme_id, coalesce(v_session.venue_id, v_class.venue_id), 'new'
  ) returning * into v_request;

  return jsonb_build_object(
    'id', v_request.id,
    'status', v_request.status,
    'session_id', v_session.id,
    'remaining_after_request', greatest(v_capacity - v_booked - 1, 0)
  );
end;
$$;

revoke all on function public.parent_request_approved_slot(uuid,uuid,date) from public;
grant execute on function public.parent_request_approved_slot(uuid,uuid,date) to authenticated;
