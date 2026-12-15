-- v133: Aliran "court dulu" + cadangan coach pintar + lanjut pakej bila akademi batal sesi.
-- Owner tempah court → sistem cadang coach yang tersedia → slot dibuka → ibu bapa tempah.
-- T-54j: amaran bawah minimum (sempat batal court sebelum 48 jam). T-48j: tutup; cukup minimum → disahkan automatik.

update public.settings set value = value || jsonb_build_object('court_first', coalesce((value->>'court_first')::boolean, true), 'decision_hours', coalesce((value->>'decision_hours')::int, 54))
 where key = 'slot_rules';

-- Cadangan coach untuk satu slot (disusun: tersedia → mengajar program ini → kurang sesi minggu itu)
create or replace function public.slot_coach_options(p_venue uuid, p_date date, p_start time, p_end time, p_prog uuid, p_ignore uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare res jsonb; w0 date := p_date - ((extract(isodow from p_date)::int) - 1);
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select coalesce(jsonb_agg(x order by (x->>'rank')::int, (x->>'week')::int, x->>'name'), '[]') into res from (
    select jsonb_build_object('id', st.id, 'name', st.full_name, 'photo', st.photo_path, 'type', st.employment_type, 'langs', st.languages,
      'status', f.status,
      'teaches', exists (select 1 from public.classes c where c.coach_id = st.id and c.programme_id = p_prog and c.active),
      'venue', exists (select 1 from public.classes c where c.coach_id = st.id and c.venue_id = p_venue and c.active),
      'week', (select count(*) from public.class_sessions s join public.classes c on c.id = s.class_id
                where s.session_date between w0 and w0 + 6 and s.status <> 'cancelled' and coalesce(s.coach_id, c.coach_id) = st.id),
      'rating', (select r.rating from public.coach_ratings() r where r.coach_id = st.id),
      'rank', case f.status when 'ok' then case when exists (select 1 from public.classes c where c.coach_id = st.id and c.programme_id = p_prog and c.active) then 0 else 1 end
                            when 'outside' then 2 when 'clash' then 3 else 4 end
    ) x
    from public.staff st cross join lateral (select public.coach_free(st.id, p_date, p_start, p_end, p_ignore) status) f
   where st.active and st.profile_id is not null and coalesce(st.position, '') !~* 'pengurus'
  ) q;
  return res;
end $$;
grant execute on function public.slot_coach_options(uuid, date, time, time, uuid, uuid) to authenticated;

-- Simpan court (dan coach) pada slot; court_at = court sudah ditempah
create or replace function public.admin_slot_court(p_id uuid, p_court text, p_coach uuid default null, p_open boolean default false) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if coalesce(trim(p_court), '') = '' then raise exception 'Isi nombor court'; end if;
  update public.class_sessions set court = trim(p_court), court_at = coalesce(court_at, now()), coach_id = coalesce(p_coach, coach_id) where id = p_id;
  if p_open then perform public.admin_slot_set(array[p_id], 'open', true); end if;
end $$;
grant execute on function public.admin_slot_court(uuid, text, uuid, boolean) to authenticated;

-- Buka slot: jika "court dulu", slot tanpa court tidak dibuka (dilangkau)
create or replace function public._slot_has_court(p_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce(s.court, '') <> '' or exists (select 1 from public.session_groups g where g.session_id = s.id and coalesce(g.court, '') <> '')
    from public.class_sessions s where s.id = p_id
$$;
create or replace function public.admin_slot_open_ready(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(i), '{}') from unnest(p_ids) i
   where not coalesce(((select value from public.settings where key = 'slot_rules') ->> 'court_first')::boolean, true) or public._slot_has_court(i)
$$;

-- admin_slot_set: guna senarai yang sedia (court) bila buka
do $$ declare d text; begin
  select pg_get_functiondef('public.admin_slot_set(uuid[],text,boolean)'::regprocedure) into d;
  if position('admin_slot_open_ready' in d) = 0 then
    d := replace(d, 'if p_state not in (''draft'',''open'',''closed'',''confirmed'') then raise exception ''Status tidak sah''; end if;',
      'if p_state not in (''draft'',''open'',''closed'',''confirmed'') then raise exception ''Status tidak sah''; end if;
  if p_state = ''open'' then p_ids := public.admin_slot_open_ready(p_ids); end if;');
    execute d;
  end if;
end $$;

-- Kad slot ibu bapa: tambah court_ok (court sudah ditempah)
do $$ declare d text; begin
  select pg_get_functiondef('public.parent_slots(date,date)'::regprocedure) into d;
  if position('court_ok' in d) = 0 then
    d := replace(d, '''court'', s.court, ''ext''', '''court'', s.court, ''court_ok'', s.court_at is not null or s.slot_state = ''confirmed'', ''ext''');
    execute d;
  end if;
end $$;

-- Kerja berkala: amaran keputusan (T-54j) & tutup T-48j dengan pengesahan automatik bila court sudah ditempah
create or replace function public.run_slot_jobs() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare s record; w record; co uuid; g record; n int := 0; lc int := public.slot_setting('last_call_hours', 72); dh int := public.slot_setting('decision_hours', 54); auto_lc boolean;
begin
  select coalesce((value->>'auto_last_call')::boolean, false) into auto_lc from public.settings where key = 'slot_rules';
  -- 0) amaran keputusan: court sudah ditempah tapi bawah minimum → sempat batal court sebelum 48 jam
  for s in select cs.id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.court_at is not null
            and cs.session_date <= current_date + 4 and now() >= public.slot_start(cs.id) - make_interval(hours => dh)
            and public.slot_count(cs.id) < public.slot_min(cs.id) loop
    if public._remind_once('slot-decide:' || s.id) then
      perform public.notify_admins('class', '⚠️ Bawah minimum — putuskan sekarang',
        public.slot_label(s.id) || ' · ' || public.slot_count(s.id) || '/' || public.slot_cap(s.id) || ' (min ' || public.slot_min(s.id) || '). Batal court sebelum '
        || public._fmt_kl(public.slot_start(s.id) - interval '48 hours') || ' jika tidak cukup, atau teruskan sesi.', 'slot');
      n := n + 1;
    end if;
  end loop;
  -- 1) tutup automatik T-48j
  for s in select cs.id, cs.court_at, cs.court, cs.class_id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.session_date <= current_date + 4
            and now() >= public._slot_close_at(cs.id) loop
    for w in select * from public.slot_waitlist where session_id = s.id and status = 'waiting' loop
      update public.slot_waitlist set status = 'expired' where id = w.id;
      perform public._notify_guardian(w.student_id, 'Senarai menunggu tamat', public.slot_label(s.id) || ' sudah ditutup. Sila pilih slot lain.', 'tempah');
    end loop;
    if s.court_at is not null and public.slot_count(s.id) >= public.slot_min(s.id) then
      update public.class_sessions set slot_state = 'confirmed', closed_at = now() where id = s.id;
      for g in select distinct st.guardian_id, st.full_name from public.expected_students(s.class_id, s.id) e join public.students st on st.id = e.student_id where st.guardian_id is not null loop
        perform public.notify(g.guardian_id, 'class', 'Sesi disahkan ✅', g.full_name || ' · ' || public.slot_label(s.id) || coalesce(' · Court ' || s.court, '') || '. Jumpa di court!', 'jadual');
      end loop;
      for co in select x from public.session_coaches(s.id) x loop
        perform public._notify_staff(co, 'Sesi disahkan — court ditempah', public.slot_label(s.id) || coalesce(' · Court ' || s.court, '') || ' · ' || public.slot_count(s.id) || ' pelajar.', 'hari');
      end loop;
    else
      update public.class_sessions set slot_state = 'closed', closed_at = now() where id = s.id;
      if public._remind_once('slot-closed:' || s.id) then
        perform public.notify_admins('class',
          case when public.slot_count(s.id) < public.slot_min(s.id) then '⚠️ Slot ditutup — bawah minimum' else '🏸 Slot ditutup — sila tempah court' end,
          public.slot_label(s.id) || ' · ' || public.slot_count(s.id) || '/' || public.slot_cap(s.id) || ' pelajar (min ' || public.slot_min(s.id) || ').', 'slot');
      end if;
    end if;
    n := n + 1;
  end loop;
  -- 2) panggilan terakhir automatik
  if auto_lc then
    for s in select cs.id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.last_call_at is null
              and cs.session_date <= current_date + 5 and now() >= public.slot_start(cs.id) - make_interval(hours => lc) loop
      perform public._slot_lastcall(s.id); n := n + 1;
    end loop;
  end if;
  -- 3) peringatan laporan setiap coach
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

-- Akademi batal sesi → pakej pelajar terlibat dilanjutkan 7 hari (sekali bagi setiap sesi & pakej)
create or replace function public.trg_cancel_extend() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare r record; prog uuid;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    select programme_id into prog from public.classes where id = new.class_id;
    for r in select distinct sp.id from public.student_packages sp
              where sp.status = 'active' and sp.programme_id = prog and sp.expires_on is not null and sp.expires_on >= new.session_date
                and (sp.student_id in (select student_id from public.class_enrolments where class_id = new.class_id)
                     or sp.student_id in (select student_id from public.attendance where session_id = new.id and status in ('booked','present','late'))) loop
      if public._remind_once('cxl-ext:' || new.id || ':' || r.id) then
        update public.student_packages set extended_days = coalesce(extended_days, 0) + 7, expires_on = expires_on + 7 where id = r.id;
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists trg_a_cancel_extend on public.class_sessions;
create trigger trg_a_cancel_extend before update of status on public.class_sessions for each row execute function public.trg_cancel_extend();

-- Slot tambahan: court boleh diisi terus (court dulu)
create or replace function public.admin_slot_create(p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; k text := coalesce(p->>'kind', 'group'); prog uuid := (p->>'programme_id')::uuid;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if (p->>'venue_id') is null or prog is null or (p->>'date') is null then raise exception 'Lokasi, program dan tarikh diperlukan'; end if;
  sid := public._slot_make((p->>'venue_id')::uuid, prog, (p->>'date')::date, (p->>'start')::time, (p->>'end')::time, nullif(p->>'coach_id', '')::uuid,
          coalesce(nullif(p->>'cap', '')::int, case when k = 'personal_open' then 2 else public.slot_rule(prog, 'cap') end),
          coalesce(nullif(p->>'min', '')::int, case when k = 'personal_open' then 2 else public.slot_rule(prog, 'min') end),
          nullif(p->>'age_band', ''), nullif(p->>'note', ''), k, 'draft', null, 'package');
  if coalesce(trim(p->>'court'), '') <> '' then update public.class_sessions set court = trim(p->>'court'), court_at = now() where id = sid; end if;
  return sid;
end $$;

-- ===== Jadual tetap vs fleksibel =====
-- (a) Pelajar tetap batal satu sesi (excused / late_cancel) → tempat kosong → senarai menunggu dinaikkan
create or replace function public.slot_watch() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := coalesce(new.session_id, old.session_id); st text;
begin
  select slot_state into st from public.class_sessions where id = sid;
  if st is distinct from 'open' then return null; end if;
  if tg_op = 'DELETE' then
    if old.status in ('booked','present','late') then perform public.slot_promote(sid); end if;
  elsif tg_op = 'UPDATE' and old.status in ('booked','present','late') and new.status not in ('booked','present','late') then
    perform public.slot_promote(sid);
  elsif new.status in ('excused','late_cancel') and (tg_op = 'INSERT' or old.status not in ('excused','late_cancel')) then
    perform public.slot_promote(sid);
  end if;
  if tg_op <> 'DELETE' and new.status = 'booked' then perform public.slot_check_full(sid); end if;
  return null;
end $$;

-- (b) Pelajar keluar dari jadual tetap → tempat dalam slot dibuka dinaikkan kepada senarai menunggu
create or replace function public.trg_enrol_freed() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare s uuid;
begin
  for s in select id from public.class_sessions where class_id = old.class_id and slot_state = 'open' and status = 'scheduled'
            and session_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date loop
    perform public.slot_promote(s);
  end loop;
  return null;
end $$;
drop trigger if exists trg_enrol_freed on public.class_enrolments;
create trigger trg_enrol_freed after delete on public.class_enrolments for each row execute function public.trg_enrol_freed();

-- (c) Tukar tetap → fleksibel: slot yang SUDAH dibuka/disahkan dikekalkan sebagai tempahan (tempat anak tidak hilang)
do $$ declare d text; begin
  select pg_get_functiondef('public.parent_set_mode(uuid,text,uuid,uuid[])'::regprocedure) into d;
  if position('tukar ke fleksibel' in d) = 0 then
    d := replace(d, '    -- fleksibel: buang slot mingguan tetap bagi program ini supaya ibu bapa tempah sendiri',
'    -- slot yang sudah dibuka / disahkan dikekalkan sebagai tempahan (tukar ke fleksibel); slot akan datang ditempah sendiri
    insert into public.attendance (session_id, student_id, status, student_package_id, note)
    select s.id, sp.student_id, ''booked'', sp.id, ''Dari jadual tetap (tukar ke fleksibel)''
      from public.class_sessions s join public.class_enrolments e on e.class_id = s.class_id and e.student_id = sp.student_id
      join public.classes k on k.id = s.class_id and k.programme_id = sp.programme_id
     where s.status = ''scheduled'' and s.slot_state is not null and s.session_date >= (now() at time zone ''Asia/Kuala_Lumpur'')::date
       and (sp.expires_on is null or s.session_date <= sp.expires_on)
       and not exists (select 1 from public.attendance a where a.session_id = s.id and a.student_id = sp.student_id);
    -- fleksibel: buang slot mingguan tetap bagi program ini supaya ibu bapa tempah sendiri');
    execute d;
  end if;
end $$;

-- (d) Jana draf: had slot tidak kurang daripada bilangan pelajar tetap
do $$ declare d text; begin
  select pg_get_functiondef('public.admin_slot_generate(date,date,uuid[])'::regprocedure) into d;
  if position('pelajar tetap' in d) = 0 then
    d := replace(d, '* (1 + coalesce(array_length(c.extra_coach_ids, 1), 0)));',
      '* (1 + coalesce(array_length(c.extra_coach_ids, 1), 0)));
    -- pelajar tetap sentiasa ada tempat
    v_cap := greatest(v_cap, (select count(*) from public.class_enrolments e join public.students x on x.id = e.student_id where e.class_id = c.id and x.status = ''active'')::int);');
    execute d;
  end if;
end $$;

-- (e) Notifikasi "slot dibuka" tidak dihantar kepada keluarga yang anaknya sudah dalam jadual tetap kelas itu
do $$ declare d text; begin
  select pg_get_functiondef('public.admin_slot_set(uuid[],text,boolean)'::regprocedure) into d;
  if position('ce.class_id = cs.class_id' in d) = 0 then
    d := replace(d, 'where cs.id = any(opened) and public.slot_age_check(st.id, cs.id) <> ''no''',
      'where cs.id = any(opened) and public.slot_age_check(st.id, cs.id) <> ''no''
                and not exists (select 1 from public.class_enrolments ce where ce.class_id = cs.class_id and ce.student_id = st.id)');
    execute d;
  end if;
end $$;

-- v133b: court pada slot draf tidak dimaklumkan kepada ibu bapa (notis keluar bila slot dibuka / disahkan)
-- (trg_session_court: tambah `if new.slot_state = 'draft' then return new; end if;`)
