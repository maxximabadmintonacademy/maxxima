-- v131: Laporan sesi ikut coach (setiap coach kumpulan isi laporan sendiri), simpan atomik,
-- status komen 'approved' (diluluskan untuk coach) dipisahkan daripada 'read' (dibaca admin),
-- makluman admin bila coach tanda cuti pada hari yang ada sesi.

-- 1) Satu laporan bagi setiap (sesi, coach)
alter table public.session_reports drop constraint if exists session_reports_session_id_key;
do $$ begin
  alter table public.session_reports add constraint session_reports_session_staff_key unique (session_id, staff_id);
exception when duplicate_object then null; end $$;

-- Coach yang bertanggungjawab atas sesi: coach utama + coach kumpulan
create or replace function public.session_coaches(p_session uuid) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select coalesce(s.coach_id, c.coach_id) from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session and coalesce(s.coach_id, c.coach_id) is not null
  union
  select g.coach_id from public.session_groups g where g.session_id = p_session and g.coach_id is not null
$$;

-- 2) Simpan laporan + nota pelajar dalam SATU transaksi (semua berjaya atau tiada yang disimpan)
create or replace function public.coach_save_report(p_session uuid, p_focus text, p_notes jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := public.my_staff_id(); adm boolean := public.is_admin(); n jsonb; sid uuid;
begin
  if coalesce(trim(p_focus), '') = '' then raise exception 'Sila isi fokus latihan'; end if;
  if not adm and (me is null or me not in (select public.session_coaches(p_session))) then raise exception 'Anda bukan coach sesi ini'; end if;
  if me is null then select coalesce(s.coach_id, c.coach_id) into me from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session; end if;
  insert into public.session_reports (session_id, staff_id, focus, updated_at) values (p_session, me, trim(p_focus), now())
    on conflict (session_id, staff_id) do update set focus = excluded.focus, updated_at = now();
  for n in select * from jsonb_array_elements(coalesce(p_notes, '[]'::jsonb)) loop
    sid := (n->>'student_id')::uuid;
    if not exists (select 1 from public.attendance a where a.session_id = p_session and a.student_id = sid and a.status in ('present','late')) then
      raise exception 'Pelajar tidak ditanda hadir dalam sesi ini'; end if;
    insert into public.session_notes (session_id, student_id, staff_id, note, media, updated_at)
    values (p_session, sid, me, nullif(trim(coalesce(n->>'note', '')), ''), coalesce(n->'media', '[]'::jsonb), now())
    on conflict (session_id, student_id) do update set note = excluded.note, media = excluded.media, staff_id = excluded.staff_id, updated_at = now();
  end loop;
end $$;
grant execute on function public.coach_save_report(uuid, text, jsonb) to authenticated;

-- Peringatan laporan: setiap coach yang bertanggungjawab & belum hantar laporan sendiri
create or replace function public.run_slot_jobs() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare s record; w record; co uuid; n int := 0; lc int := public.slot_setting('last_call_hours', 72); auto_lc boolean;
begin
  select coalesce((value->>'auto_last_call')::boolean, false) into auto_lc from public.settings where key = 'slot_rules';
  for s in select cs.id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.session_date <= current_date + 4
            and now() >= public._slot_close_at(cs.id) loop
    update public.class_sessions set slot_state = 'closed', closed_at = now() where id = s.id;
    for w in select * from public.slot_waitlist where session_id = s.id and status = 'waiting' loop
      update public.slot_waitlist set status = 'expired' where id = w.id;
      perform public._notify_guardian(w.student_id, 'Senarai menunggu tamat', public.slot_label(s.id) || ' sudah ditutup. Sila pilih slot lain.', 'tempah');
    end loop;
    if public._remind_once('slot-closed:' || s.id) then
      perform public.notify_admins('class',
        case when public.slot_count(s.id) < public.slot_min(s.id) then '⚠️ Slot ditutup — bawah minimum' else '🏸 Slot ditutup — sila tempah court' end,
        public.slot_label(s.id) || ' · ' || public.slot_count(s.id) || '/' || public.slot_cap(s.id) || ' pelajar (min ' || public.slot_min(s.id) || ').', 'slot');
    end if;
    n := n + 1;
  end loop;
  if auto_lc then
    for s in select cs.id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.last_call_at is null
              and cs.session_date <= current_date + 5 and now() >= public.slot_start(cs.id) - make_interval(hours => lc) loop
      perform public._slot_lastcall(s.id); n := n + 1;
    end loop;
  end if;
  for s in select cs.id, ((cs.session_date + coalesce(cs.end_time, c.end_time))::timestamp at time zone 'Asia/Kuala_Lumpur') end_at
             from public.class_sessions cs join public.classes c on c.id = cs.class_id
            where cs.session_date between greatest(date '2026-12-15', current_date - 3) and current_date and cs.status <> 'cancelled'
              and exists (select 1 from public.attendance a where a.session_id = cs.id and a.status in ('present','late')) loop
    for co in select x from public.session_coaches(s.id) x
               where not exists (select 1 from public.session_reports r where r.session_id = s.id and r.staff_id = x) loop
      if now() > s.end_at + interval '2 hours' and public._remind_once('rep:' || s.id || ':' || co) then
        perform public._notify_staff(co, 'Isi laporan sesi 📝', public.slot_label(s.id) || ' — fokus latihan & nota setiap pelajar kumpulan anda (gambar/video jika ada).', 'hari');
        n := n + 1;
      end if;
      if now() > s.end_at + make_interval(hours => public.slot_setting('report_hours', 24)) and public._remind_once('rep-adm:' || s.id || ':' || co) then
        perform public.notify_admins('class', 'Laporan sesi belum diisi', public.slot_label(s.id) || ' · ' || coalesce((select full_name from public.staff where id = co), 'Coach'), 'slot');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public.run_slot_jobs() from public, anon, authenticated;

-- 3) Komen: 'read' = dibaca admin; 'approved' = diluluskan untuk coach; 'hidden' = disembunyikan
alter table public.feedback drop constraint if exists feedback_status_check;
alter table public.feedback add constraint feedback_status_check check (status = any (array['new','read','approved','hidden']));
update public.feedback set status = 'approved' where status = 'read';   -- v129: 'read' bermaksud dipaparkan kepada coach
drop policy if exists feedback_coach_select on public.feedback;
create policy feedback_coach_select on public.feedback for select using (
  (select public.my_role()) = 'coach' and status = 'approved'
  and (coach_id = (select public.my_staff_id()) or session_id in (select public.coach_session_ids())));

-- 4) Coach tanda cuti pada hari yang ada sesi → admin dimaklumkan untuk cari pengganti
create or replace function public.trg_avail_off_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare k int; nm text;
begin
  if new.kind <> 'off' then return new; end if;
  select count(*) into k from public.class_sessions s join public.classes c on c.id = s.class_id
   where s.session_date = new.on_date and s.status <> 'cancelled'
     and (coalesce(s.coach_id, c.coach_id) = new.staff_id or exists (select 1 from public.session_groups g where g.session_id = s.id and g.coach_id = new.staff_id))
     and (new.from_time is null or (coalesce(s.start_time, c.start_time) < coalesce(new.to_time, '23:59') and coalesce(s.end_time, c.end_time) > new.from_time));
  k := k + (select count(*) from public.classes c where c.active and c.coach_id = new.staff_id and c.weekday = extract(dow from new.on_date)::int
             and not exists (select 1 from public.class_sessions s where s.class_id = c.id and s.session_date = new.on_date)
             and (new.from_time is null or (c.start_time < coalesce(new.to_time, '23:59') and c.end_time > new.from_time)));
  if k > 0 then
    select full_name into nm from public.staff where id = new.staff_id;
    perform public.notify_admins('class', 'Coach tidak tersedia — perlu pengganti', coalesce(nm, 'Coach') || ' tandakan cuti pada ' || to_char(new.on_date, 'DD/MM') || ' · ' || k || ' sesi masih ditugaskan.', 'checkin');
  end if;
  return new;
end $$;
drop trigger if exists trg_avail_off_notify on public.staff_avail_dates;
create trigger trg_avail_off_notify after insert on public.staff_avail_dates for each row execute function public.trg_avail_off_notify();
