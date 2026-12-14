-- Promote the oldest waiting student into a pending, session-specific booking request.
-- This does not create attendance or mark the student as booked/present.
create or replace function public.admin_promote_slot_waitlist(p_waitlist_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wait public.slot_waitlist;
  v_session public.class_sessions;
  v_class public.classes;
  v_student public.students;
  v_booked integer;
  v_request uuid;
  v_notified integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Hanya admin boleh menawarkan tempat waitlist.';
  end if;

  select * into v_wait
    from public.slot_waitlist
   where id=p_waitlist_id
   for update;
  if not found or v_wait.status <> 'waiting' then
    raise exception 'Rekod waitlist tidak lagi menunggu.';
  end if;

  select * into v_session
    from public.class_sessions
   where id=v_wait.session_id
   for update;
  if not found or v_session.slot_state <> 'open'
     or v_session.status <> 'scheduled'
     or public.session_start(v_session.class_id,v_session.session_date) <= now() then
    raise exception 'Slot tidak lagi terbuka untuk tawaran.';
  end if;

  if exists (
    select 1 from public.slot_waitlist w
     where w.session_id=v_wait.session_id and w.status='waiting'
       and (w.created_at,w.id) < (v_wait.created_at,v_wait.id)
  ) then
    raise exception 'Sila tawarkan tempat kepada pelajar paling awal dalam waitlist dahulu.';
  end if;

  select * into v_class from public.classes where id=v_session.class_id and active;
  if not found then raise exception 'Kelas tidak aktif atau tidak ditemui.'; end if;

  select * into v_student
    from public.students
   where id=v_wait.student_id and status='active'
     and merged_into is null and archived_at is null;
  if not found or v_student.guardian_id is null then
    raise exception 'Profil pelajar tidak aktif atau tiada akaun ibu bapa untuk notifikasi.';
  end if;

  if exists (
    select 1 from public.class_enrolments e
     where e.class_id=v_class.id and e.student_id=v_student.id
  ) or exists (
    select 1 from public.attendance a
     where a.session_id=v_session.id and a.student_id=v_student.id and a.status='booked'
  ) or exists (
    select 1 from public.booking_requests b
     where b.session_id=v_session.id and b.student_id=v_student.id
       and b.status in ('new','accepted')
  ) then
    raise exception 'Pelajar sudah mempunyai tempahan atau pendaftaran untuk sesi ini.';
  end if;

  select count(distinct enrolled.student_id)::integer into v_booked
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
  ) enrolled;

  if v_booked >= coalesce(v_session.cap,v_class.capacity,0) then
    raise exception 'Slot masih penuh. Tiada kapasiti untuk tawaran waitlist.';
  end if;

  insert into public.booking_requests(
    student_id, requested_by, kind, action, class_id, session_date,
    programme_id, venue_id, session_id, status, source, notes
  ) values (
    v_student.id, auth.uid(), 'group', 'book', v_class.id, v_session.session_date,
    v_class.programme_id, coalesce(v_session.venue_id,v_class.venue_id),
    v_session.id, 'new', 'slot_waitlist',
    'Tawaran tempat daripada waitlist. Menunggu semakan/pengesahan admin.'
  ) returning id into v_request;

  update public.slot_waitlist
     set status='promoted', promoted_at=now()
   where id=v_wait.id;

  v_notified := public.admin_notify_parents(
    array[v_student.id],
    'Tawaran tempat Maxxima',
    'Tempat untuk sesi Maxxima pada '||to_char(v_session.session_date,'DD/MM/YYYY')||
      ' telah ditawarkan kepada '||v_student.full_name||
      '. Permintaan tempahan telah direkodkan dan sedang menunggu pengesahan admin. Sila semak bahagian Permintaan Saya dalam aplikasi.',
    'jadual'
  );
  if v_notified < 1 then
    raise exception 'Notifikasi ibu bapa gagal dihantar. Tiada perubahan disimpan.';
  end if;

  return v_request;
end;
$$;

revoke all on function public.admin_promote_slot_waitlist(uuid) from public, anon;
grant execute on function public.admin_promote_slot_waitlist(uuid) to authenticated;
