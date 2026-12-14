-- Final admin confirmation for a waitlist-originated booking.
-- Capacity is rechecked under a session lock; only then is attendance created.
create or replace function public.admin_confirm_slot_waitlist_booking(p_booking_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.booking_requests;
  v_session public.class_sessions;
  v_class public.classes;
  v_student public.students;
  v_booked integer;
  v_attendance uuid;
  v_notified integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Hanya admin boleh mengesahkan tempahan.';
  end if;

  select * into v_booking
    from public.booking_requests
   where id=p_booking_id
   for update;
  if not found or v_booking.source <> 'slot_waitlist'
     or v_booking.status <> 'new' or v_booking.session_id is null then
    raise exception 'Permintaan waitlist tidak lagi menunggu pengesahan.';
  end if;

  select * into v_session
    from public.class_sessions
   where id=v_booking.session_id
   for update;
  if not found or v_session.status <> 'scheduled'
     or v_session.slot_state not in ('open','closed','confirmed')
     or public.session_start(v_session.class_id,v_session.session_date) <= now() then
    raise exception 'Sesi tidak lagi boleh menerima tempahan.';
  end if;

  select * into v_class from public.classes
   where id=v_session.class_id and active;
  if not found or v_booking.class_id <> v_class.id
     or v_booking.session_date <> v_session.session_date then
    raise exception 'Maklumat kelas atau tarikh tempahan tidak sepadan.';
  end if;

  select * into v_student from public.students
   where id=v_booking.student_id and status='active'
     and merged_into is null and archived_at is null;
  if not found then raise exception 'Profil pelajar tidak aktif.'; end if;

  if exists(select 1 from public.attendance a
             where a.session_id=v_session.id and a.student_id=v_student.id
               and a.status='booked')
     or exists(select 1 from public.class_enrolments e
                where e.class_id=v_class.id and e.student_id=v_student.id) then
    raise exception 'Pelajar sudah mempunyai rekod tempahan atau pendaftaran.';
  end if;

  select count(distinct occupied.student_id)::integer into v_booked
  from (
    select e.student_id
      from public.class_enrolments e
      join public.students st on st.id=e.student_id and st.status='active'
     where e.class_id=v_class.id
    union
    select a.student_id
      from public.attendance a
      join public.students st on st.id=a.student_id and st.status='active'
     where a.session_id=v_session.id and a.status='booked'
    union
    select b.student_id
      from public.booking_requests b
      join public.students st on st.id=b.student_id and st.status='active'
     where b.session_id=v_session.id and b.status in ('new','accepted')
       and b.id <> v_booking.id
  ) occupied;

  if v_booked >= coalesce(v_session.cap,v_class.capacity,0) then
    raise exception 'Kapasiti sesi sudah penuh. Tempahan tidak disahkan.';
  end if;

  insert into public.attendance(session_id,student_id,session_date,status,note,marked_by)
  values(v_session.id,v_student.id,v_session.session_date,'booked',
         'Waitlist — disahkan oleh admin',auth.uid())
  returning id into v_attendance;

  update public.booking_requests
     set status='accepted', handled_at=now(),
         admin_note='Waitlist: tempahan disahkan dan rekod booked attendance diwujudkan.'
   where id=v_booking.id;

  v_notified := public.admin_notify_parents(
    array[v_student.id],
    'Tempahan Maxxima disahkan',
    'Tempahan tempat daripada waitlist untuk sesi '||
      to_char(v_session.session_date,'DD/MM/YYYY')||
      ' telah disahkan oleh admin Maxxima. Sila semak jadual anak anda dalam aplikasi.',
    'jadual'
  );

  return v_attendance;
end;
$$;

revoke all on function public.admin_confirm_slot_waitlist_booking(uuid) from public, anon;
grant execute on function public.admin_confirm_slot_waitlist_booking(uuid) to authenticated;
