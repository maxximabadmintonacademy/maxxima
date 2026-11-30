-- Peringatan berulang kepada coach sehingga kehadiran ditanda.
-- Tetapan (settings key 'attendance_nag'): every_min (lalai 30), quiet_from (23), quiet_to (7), max_days (7), admin_after_h (3)
insert into public.settings(key, value) values ('attendance_nag', '{"every_min":30,"quiet_from":23,"quiet_to":7,"max_days":7,"admin_after_h":3}')
on conflict (key) do nothing;

create or replace function public.run_attendance_nags()
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare cfg jsonb := coalesce((select value from public.settings where key = 'attendance_nag'), '{}');
        every_min int := greatest(coalesce((cfg->>'every_min')::int, 30), 10);
        q_from int := coalesce((cfg->>'quiet_from')::int, 23); q_to int := coalesce((cfg->>'quiet_to')::int, 7);
        max_days int := coalesce((cfg->>'max_days')::int, 7); adm_h int := coalesce((cfg->>'admin_after_h')::int, 3);
        hr int := extract(hour from now() at time zone 'Asia/Kuala_Lumpur');
        o record; g record; prof uuid; n int := 0; since int; bucket int; cname text;
begin
  if coalesce((cfg->>'on')::boolean, true) is false then return 0; end if;
  -- waktu senyap (lalai 11 malam – 7 pagi): tiada notifikasi
  if (q_from > q_to and (hr >= q_from or hr < q_to)) or (q_from < q_to and hr >= q_from and hr < q_to) then return 0; end if;
  for o in select * from public.upcoming_occurrences(now() - make_interval(days => max_days), now() - interval '15 minutes') loop
    if o.end_at > now() - interval '15 minutes' then continue; end if;
    if o.session_id is not null and exists (select 1 from public.class_sessions where id = o.session_id and status in ('cancelled', 'held')) then continue; end if;
    if exists (select 1 from public.attendance a where a.session_id = o.session_id and a.status in ('present', 'late', 'absent')) then continue; end if;
    if not public._coach_live(o.session_date) then continue; end if;
    if not exists (select 1 from public.expected_students(o.class_id, o.session_id)) then continue; end if;
    since := floor(extract(epoch from (now() - o.end_at)) / 60);
    bucket := since / every_min;
    for g in select distinct x.cid from (select o.coach_id as cid union select coach_id from public.session_groups where session_id = o.session_id) x where x.cid is not null loop
      select profile_id into prof from public.staff where id = g.cid and active;
      if prof is not null and public._remind_once('attnag:' || o.class_id || ':' || o.session_date || ':' || g.cid || ':' || bucket) then
        perform public.notify(prof, 'remind',
          case when bucket = 0 then '✅ Tanda kehadiran' else '⚠️ Kehadiran masih belum ditanda (' || bucket + 1 || ')' end,
          o.label || ' (' || to_char(o.session_date, 'DD/MM') || ') sudah tamat ' ||
          case when since < 120 then since || ' minit' when since < 2880 then since / 60 || ' jam' else since / 1440 || ' hari' end ||
          ' lalu. Sila tanda kehadiran sekarang — peringatan akan berulang setiap ' || every_min || ' minit sehingga ditanda.', 'hari');
        n := n + 1;
      end if;
    end loop;
    -- admin: sekali selepas adm_h jam, dan sekali sehari selepas itu
    if since >= adm_h * 60 and public._remind_once('attnagadm:' || o.class_id || ':' || o.session_date || ':' || (since / 1440)) then
      select string_agg(s.full_name, ', ') into cname from public.staff s
        where s.id = o.coach_id or s.id in (select coach_id from public.session_groups where session_id = o.session_id);
      perform public.notify_admins('attendance', '⚠️ Kehadiran belum ditanda',
        o.label || ' (' || to_char(o.session_date, 'DD/MM') || ') — ' || coalesce(cname, 'tiada coach') || '. Sudah ' ||
        case when since < 2880 then since / 60 || ' jam' else since / 1440 || ' hari' end || ' selepas sesi.', 'kehadiran');
      n := n + 1;
    end if;
  end loop;
  return n;
end $function$;

create or replace function public.run_frequent_jobs()
returns integer language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Hanya admin.'; end if;
  return public.run_session_reminders() + public.run_assignment_expiry() + public.run_checkin_alerts() + public.run_attendance_nags();
end $function$;

-- Buang bahagian (c) lama (sekali sahaja) daripada run_session_reminders — kini diganti run_attendance_nags
create or replace function public.run_session_reminders()
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare o record; st record; prof uuid; n int := 0; notice int := coalesce(((select value from public.settings where key = 'policy') ->> 'notice_hours')::int, 48); g record;
begin
  -- (a) Ibu bapa: had notis + 2 jam sebelum (lalai 48 + 2 = 50 jam)
  for o in select * from public.upcoming_occurrences(now() + make_interval(hours => notice + 1), now() + make_interval(hours => notice + 2)) loop
    for st in select s.id, s.full_name, s.guardian_id from public.expected_students(o.class_id, o.session_id) x join public.students s on s.id = x.student_id where s.guardian_id is not null loop
      if (select not ('remind50' = any(coalesce(notify_off, '{}'))) from public.profiles where id = st.guardian_id)
         and public._remind_once('50h:' || o.class_id || ':' || o.session_date || ':' || st.id) then
        perform public.notify(st.guardian_id, 'remind', '📅 Sesi ' || st.full_name || ' — ' || public._fmt_kl(o.start_at),
          o.label || '. Tidak dapat hadir? Mohon cuti / tukar sesi di portal sebelum ' || public._fmt_kl(o.start_at - make_interval(hours => notice)) || ' (notis ' || notice || ' jam).', 'jadual');
        n := n + 1;
      end if;
    end loop;
  end loop;
  -- (b) Ibu bapa & coach: 2 jam sebelum
  for o in select * from public.upcoming_occurrences(now() + interval '20 minutes', now() + interval '2 hours') loop
    for st in select s.id, s.full_name, s.guardian_id from public.expected_students(o.class_id, o.session_id) x join public.students s on s.id = x.student_id where s.guardian_id is not null loop
      if (select not ('remind2' = any(coalesce(notify_off, '{}'))) from public.profiles where id = st.guardian_id)
         and public._remind_once('2h:' || o.class_id || ':' || o.session_date || ':' || st.id) then
        perform public.notify(st.guardian_id, 'remind', '🏸 Latihan ' || st.full_name || ' jam ' || public._fmt_kl(o.start_at, false),
          o.label || '. Bawa raket, kasut, air & tuala. Sila tiba 10 minit awal.', 'jadual');
        n := n + 1;
      end if;
    end loop;
    for g in select distinct x.cid from (select o.coach_id as cid union select coach_id from public.session_groups where session_id = o.session_id) x where x.cid is not null and public._coach_live(o.session_date) loop
      select profile_id into prof from public.staff where id = g.cid;
      if prof is not null and public._remind_once('c2h:' || o.class_id || ':' || o.session_date || ':' || g.cid) then
        perform public.notify(prof, 'remind', '🏸 Sesi anda jam ' || public._fmt_kl(o.start_at, false),
          o.label || '. Tiba 10 minit awal & CHECK IN di app. Telefon disimpan semasa coaching — ibu bapa beri maklum balas setiap sesi.', 'hari');
        n := n + 1;
      end if;
    end loop;
  end loop;
  -- (c) Kehadiran selepas sesi: lihat run_attendance_nags()
  delete from public.reminder_log where created_at < now() - interval '30 days';
  return n;
end $function$;
