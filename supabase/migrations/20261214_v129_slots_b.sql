-- v129 B: Fungsi tempahan slot — kad slot ibu bapa, tempah, senarai menunggu, naik taraf automatik,
-- tanya coach sesi sambungan, buka/tutup/sahkan slot oleh admin, panggilan terakhir, kerja berkala.

create or replace function public._initials(n text) returns text
language sql immutable as $$
  select upper(coalesce(string_agg(left(w, 1), '' order by o), '?')) from (
    select w, o from regexp_split_to_table(trim(coalesce(n, '')), '\s+') with ordinality t(w, o)
     where w <> '' and w !~* '^(bin|binti|bt|b\.?|a/l|a/p|al|ap)$' order by o limit 2) z
$$;

create or replace function public._notify_guardian(p_student uuid, p_title text, p_body text, p_link text default 'tempah')
returns void language plpgsql security definer set search_path to 'public' as $$
declare g uuid;
begin
  select guardian_id into g from public.students where id = p_student;
  if g is not null then perform public.notify(g, 'class', p_title, p_body, p_link); end if;
end $$;

create or replace function public._slot_close_at(p_session uuid) returns timestamptz
language sql stable security definer set search_path to 'public' as $$
  select public.slot_start(p_session) - make_interval(hours => public.slot_setting('close_hours', 48))
$$;

-- ---------- Ketersediaan coach ----------
-- 'ok' | 'off' (cuti) | 'outside' (luar masa tersedia) | 'clash' (ada sesi lain)
create or replace function public.coach_free(p_staff uuid, p_date date, p_from time, p_to time, p_ignore uuid default null)
returns text language plpgsql stable security definer set search_path to 'public' as $$
declare av jsonb; dw int := extract(dow from p_date)::int;
begin
  if p_staff is null then return 'ok'; end if;
  if exists (select 1 from public.staff_avail_dates d where d.staff_id = p_staff and d.on_date = p_date and d.kind = 'off'
              and (d.from_time is null or (d.from_time < p_to and coalesce(d.to_time, '23:59') > p_from))) then return 'off'; end if;
  if exists (
      select 1 from public.class_sessions s join public.classes c on c.id = s.class_id
       where s.session_date = p_date and s.status <> 'cancelled' and s.id is distinct from p_ignore
         and (coalesce(s.coach_id, c.coach_id) = p_staff or exists (select 1 from public.session_groups g where g.session_id = s.id and g.coach_id = p_staff))
         and coalesce(s.start_time, c.start_time) < p_to and coalesce(s.end_time, c.end_time) > p_from
      union all
      select 1 from public.classes c
       where c.active and c.coach_id = p_staff and c.weekday = dw and c.start_time < p_to and c.end_time > p_from
         and not exists (select 1 from public.class_sessions s where s.class_id = c.id and s.session_date = p_date)
         and (p_ignore is null or c.id <> (select class_id from public.class_sessions where id = p_ignore))) then return 'clash'; end if;
  select availability into av from public.staff where id = p_staff;
  if av is null or jsonb_typeof(av) <> 'array' or jsonb_array_length(av) = 0 then return 'ok'; end if;
  if exists (select 1 from jsonb_array_elements(av) e where (e->>'d')::int = dw and (e->>'from')::time <= p_from and (e->>'to')::time >= p_to) then return 'ok'; end if;
  if exists (select 1 from public.staff_avail_dates d where d.staff_id = p_staff and d.on_date = p_date and d.kind = 'extra'
              and coalesce(d.from_time, '00:00') <= p_from and coalesce(d.to_time, '23:59') >= p_to) then return 'ok'; end if;
  return 'outside';
end $$;

-- Masa lapang coach (untuk personal coaching): [{date, from, to}]
create or replace function public.coach_free_times(p_coach uuid, p_from date default null, p_days int default 21)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare d date; dw int; av jsonb; base tsmultirange; busy tsmultirange; fr tsmultirange; res jsonb := '[]'; r tsrange;
  first_day date := greatest(coalesce(p_from, current_date), (now() at time zone 'Asia/Kuala_Lumpur')::date + 3);
begin
  if auth.uid() is null then raise exception 'Sila log masuk'; end if;
  select availability into av from public.staff where id = p_coach and active;
  if av is null then av := '[]'; end if;
  for i in 0 .. least(greatest(p_days, 1), 42) - 1 loop
    d := first_day + i; dw := extract(dow from d)::int;
    select coalesce(range_agg(tsrange(d + (e->>'from')::time, d + (e->>'to')::time)), '{}'::tsmultirange) into base
      from jsonb_array_elements(case when jsonb_typeof(av) = 'array' then av else '[]' end) e where (e->>'d')::int = dw and (e->>'from') < (e->>'to');
    base := base + coalesce((select range_agg(tsrange(d + coalesce(x.from_time, '07:00'), d + coalesce(x.to_time, '23:00')))
                               from public.staff_avail_dates x where x.staff_id = p_coach and x.on_date = d and x.kind = 'extra'), '{}');
    continue when isempty(base);
    busy := coalesce((select range_agg(tsrange(d + coalesce(x.from_time, '00:00'), d + coalesce(x.to_time, '23:59')))
                        from public.staff_avail_dates x where x.staff_id = p_coach and x.on_date = d and x.kind = 'off'), '{}');
    busy := busy + coalesce((select range_agg(tsrange(d + coalesce(s.start_time, c.start_time), d + coalesce(s.end_time, c.end_time)))
                               from public.class_sessions s join public.classes c on c.id = s.class_id
                              where s.session_date = d and s.status <> 'cancelled' and coalesce(s.start_time, c.start_time) < coalesce(s.end_time, c.end_time)
                                and (coalesce(s.coach_id, c.coach_id) = p_coach or exists (select 1 from public.session_groups g where g.session_id = s.id and g.coach_id = p_coach))), '{}');
    busy := busy + coalesce((select range_agg(tsrange(d + c.start_time, d + c.end_time)) from public.classes c
                              where c.active and c.coach_id = p_coach and c.weekday = dw and c.start_time < c.end_time
                                and not exists (select 1 from public.class_sessions s where s.class_id = c.id and s.session_date = d)), '{}');
    fr := base - busy;
    for r in select unnest(fr) loop
      if upper(r) - lower(r) >= interval '1 hour' then
        res := res || jsonb_build_object('date', d, 'from', to_char(lower(r), 'HH24:MI'), 'to', to_char(upper(r), 'HH24:MI'));
      end if;
    end loop;
  end loop;
  return res;
end $$;

-- ---------- Penilaian coach ----------
create or replace function public.coach_ratings() returns table(coach_id uuid, rating numeric, n int)
language sql stable security definer set search_path to 'public' as $$
  select f.coach_id, round(avg(f.rating)::numeric, 1), count(*)::int from public.feedback f
   where auth.uid() is not null and f.coach_id is not null and f.kind = 'session' and f.status <> 'hidden' group by f.coach_id
$$;

drop function if exists public.parent_coaches();
create function public.parent_coaches()
returns table(id uuid, full_name text, "position" text, languages text[], qualifications text, photo_path text, bio text, specialty text, rating numeric, rating_n int, has_avail boolean)
language sql stable security definer set search_path to 'public' as $$
  select s.id, s.full_name, s."position", s.languages, s.qualifications, s.photo_path, s.bio, s.specialty, r.rating, coalesce(r.n, 0),
         (jsonb_typeof(s.availability) = 'array' and jsonb_array_length(s.availability) > 0)
    from public.staff s left join public.coach_ratings() r on r.coach_id = s.id
   where public.my_role() is not null and s.active order by s.full_name
$$;

-- ---------- Kad slot untuk ibu bapa ----------
create or replace function public.parent_slots(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare kids uuid[]; res jsonb; f date := coalesce(p_from, (now() at time zone 'Asia/Kuala_Lumpur')::date);
begin
  if auth.uid() is null then raise exception 'Sila log masuk'; end if;
  kids := array(select public.parent_student_ids());
  select coalesce(jsonb_agg(x order by x->>'date', x->>'start', x->>'programme'), '[]') into res from (
    select jsonb_build_object(
      'id', s.id, 'class_id', s.class_id, 'date', s.session_date,
      'start', to_char(coalesce(s.start_time, c.start_time), 'HH24:MI'), 'end', to_char(coalesce(s.end_time, c.end_time), 'HH24:MI'),
      'programme', p.name, 'programme_id', c.programme_id, 'venue', v.name,
      'coach', st.full_name, 'coach_id', st.id, 'coach_photo', st.photo_path,
      'age_band', coalesce(s.age_band, c.age_band), 'cap', public.slot_cap(s.id), 'min', public.slot_min(s.id),
      'count', public.slot_count(s.id), 'seats', greatest(public.session_seats(s.id), 0), 'state', s.slot_state, 'kind', s.slot_kind,
      'note', coalesce(s.slot_note, c.slot_note), 'court', s.court, 'ext', s.parent_session_id is not null,
      'close_at', public._slot_close_at(s.id),
      'waiting', (select count(*) from public.slot_waitlist w where w.session_id = s.id and w.status = 'waiting'),
      'kids', (select coalesce(jsonb_agg(jsonb_build_object('i', public._initials(k.full_name), 't', k.avatar_thumb)), '[]')
                 from public.expected_students(s.class_id, s.id) e join public.students k on k.id = e.student_id),
      'mine', (select coalesce(jsonb_agg(jsonb_build_object('student_id', m,
                 'status', coalesce(
                    (select a.status from public.attendance a where a.session_id = s.id and a.student_id = m and a.status in ('booked','present','late')),
                    (select 'enrolled' from public.class_enrolments ce where ce.class_id = s.class_id and ce.student_id = m limit 1),
                    (select 'waiting' from public.slot_waitlist w where w.session_id = s.id and w.student_id = m and w.status = 'waiting'),
                    (select 'pending' from public.booking_requests b where b.session_id = s.id and b.student_id = m and b.status = 'new' limit 1)),
                 'attendance_id', (select a.id from public.attendance a where a.session_id = s.id and a.student_id = m and a.status = 'booked'),
                 'age', public.slot_age_check(m, s.id))), '[]') from unnest(kids) m)
    ) x
    from public.class_sessions s join public.classes c on c.id = s.class_id
    left join public.programmes p on p.id = c.programme_id
    left join public.venues v on v.id = coalesce(s.venue_id, c.venue_id)
    left join public.staff st on st.id = coalesce(s.coach_id, c.coach_id)
   where s.slot_state in ('open','closed','confirmed') and s.status = 'scheduled'
     and s.session_date between f and coalesce(p_to, f + 42)
  ) q;
  return res;
end $$;

-- ---------- Tempah slot ----------
create or replace function public.slot_book(p_student uuid, p_session uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s public.class_sessions; c public.classes; adm boolean := public.is_admin(); ag text; pk uuid; rid uuid; nm text; ex public.attendance;
begin
  if auth.uid() is not null and not adm and p_student not in (select public.parent_student_ids()) then raise exception 'Tiada kebenaran'; end if;
  select * into s from public.class_sessions where id = p_session for update;
  if not found or s.status <> 'scheduled' then raise exception 'Slot tidak tersedia'; end if;
  select * into c from public.classes where id = s.class_id;
  if not adm and s.slot_state is distinct from 'open' then raise exception 'Slot ini belum dibuka atau sudah ditutup'; end if;
  if not adm and now() > public._slot_close_at(p_session) then
    raise exception 'Tempahan ditutup % jam sebelum sesi', public.slot_setting('close_hours', 48); end if;
  if s.session_date < (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Sesi sudah lepas'; end if;
  select * into ex from public.attendance where session_id = p_session and student_id = p_student;
  if (found and ex.status in ('booked','present','late')) or exists (select 1 from public.class_enrolments where class_id = s.class_id and student_id = p_student) then
    raise exception 'Anak ini sudah ada dalam slot ini'; end if;
  if ex.id is not null and ex.status in ('late_cancel','absent') and not adm then raise exception 'Slot ini sudah dibatalkan lewat sebelum ini. Sila hubungi admin.'; end if;
  if not adm and exists (select 1 from public.slot_waitlist where session_id = p_session and student_id = p_student and status = 'waiting') then
    raise exception 'Anak ini sudah dalam senarai menunggu slot ini'; end if;
  if not adm and exists (select 1 from public.booking_requests where session_id = p_session and student_id = p_student and status = 'new') then
    raise exception 'Permohonan untuk slot ini sedang disemak admin'; end if;
  select full_name into nm from public.students where id = p_student;
  ag := public.slot_age_check(p_student, p_session);
  if not adm and ag = 'no' then
    raise exception 'Umur anak tidak sesuai untuk slot ini (kumpulan %). Sila pilih slot lain atau guna "Mohon slot".', coalesce(s.age_band, c.age_band); end if;
  if not adm and ag = 'ask' then
    insert into public.booking_requests (student_id, requested_by, kind, action, class_id, session_id, session_date, programme_id, venue_id, notes, status, source)
    values (p_student, auth.uid(), 'group', 'join', s.class_id, p_session, s.session_date, c.programme_id, coalesce(s.venue_id, c.venue_id),
            nullif(trim(coalesce(p_note, '')), ''), 'new', 'slot') returning id into rid;
    return jsonb_build_object('result', 'join_request', 'id', rid);
  end if;
  if public.session_seats(p_session) <= 0 then
    insert into public.slot_waitlist (session_id, student_id, note) values (p_session, p_student, p_note)
      on conflict (session_id, student_id) do update set status = 'waiting', created_at = now(), note = excluded.note, promoted_at = null
      returning id into rid;
    perform public.notify_admins('class', 'Senarai menunggu', nm || ' menunggu ' || public.slot_label(p_session), 'slot');
    return jsonb_build_object('result', 'waitlist', 'id', rid,
      'pos', (select count(*) from public.slot_waitlist where session_id = p_session and status = 'waiting'));
  end if;
  pk := public.slot_pkg(p_student, c.programme_id, s.session_date);
  if pk is null and not adm then
    insert into public.booking_requests (student_id, requested_by, kind, action, class_id, session_id, session_date, programme_id, venue_id, notes, status, source)
    values (p_student, auth.uid(), 'group', 'book', s.class_id, p_session, s.session_date, c.programme_id, coalesce(s.venue_id, c.venue_id),
            nullif(trim(coalesce(p_note, '')), ''), 'new', 'slot') returning id into rid;
    return jsonb_build_object('result', 'request', 'id', rid);
  end if;
  if ex.id is not null then
    update public.attendance set status = 'booked', student_package_id = pk, marked_by = auth.uid(), note = nullif(trim(coalesce(p_note, '')), '')
     where id = ex.id returning id into rid;
  else
    insert into public.attendance (session_id, student_id, status, student_package_id, marked_by, note)
    values (p_session, p_student, 'booked', pk, auth.uid(), nullif(trim(coalesce(p_note, '')), '')) returning id into rid;
  end if;
  update public.slot_waitlist set status = 'promoted', promoted_at = now() where session_id = p_session and student_id = p_student and status = 'waiting';
  return jsonb_build_object('result', 'booked', 'id', rid);
end $$;

create or replace function public.slot_leave_wait(p_session uuid, p_student uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() and p_student not in (select public.parent_student_ids()) then raise exception 'Tiada kebenaran'; end if;
  update public.slot_waitlist set status = 'left' where session_id = p_session and student_id = p_student and status = 'waiting';
end $$;

-- Admin terima permohonan slot (umur luar kumpulan / tiada pakej)
create or replace function public.slot_accept_request(p_req uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare b public.booking_requests; r jsonb;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select * into b from public.booking_requests where id = p_req for update;
  if not found or b.status <> 'new' or b.session_id is null then raise exception 'Permohonan tidak sah'; end if;
  update public.booking_requests set status = 'accepted', handled_at = now(), admin_note = coalesce(p_note, admin_note) where id = p_req;
  r := public.slot_book(b.student_id, b.session_id, b.notes);
  perform public._notify_guardian(b.student_id,
    case r->>'result' when 'booked' then 'Tempahan diterima ✅' else 'Dalam senarai menunggu' end,
    coalesce((select full_name from public.students where id = b.student_id), '') || ' · ' || public.slot_label(b.session_id) ||
    case r->>'result' when 'booked' then '' else ' — slot penuh, anak dimasukkan ke senarai menunggu.' end, 'tempah');
  return r;
end $$;

-- ---------- Naik taraf senarai menunggu & semakan penuh ----------
create or replace function public.slot_promote(p_session uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare s public.class_sessions; prog uuid; w record; pk uuid; nm text; lbl text;
begin
  select * into s from public.class_sessions where id = p_session;
  if not found or s.slot_state is distinct from 'open' or s.status <> 'scheduled' then return; end if;
  if now() > public._slot_close_at(p_session) then return; end if;
  select programme_id into prog from public.classes where id = s.class_id;
  lbl := public.slot_label(p_session);
  for w in select * from public.slot_waitlist where session_id = p_session and status = 'waiting' order by created_at loop
    exit when public.session_seats(p_session) <= 0;
    select full_name into nm from public.students where id = w.student_id;
    pk := public.slot_pkg(w.student_id, prog, s.session_date);
    if pk is null then
      if public._remind_once('wl-offer:' || p_session || ':' || w.student_id) then
        perform public._notify_guardian(w.student_id, 'Ada tempat kosong 🎉',
          nm || ' · ' || lbl || ' — tempat sudah kosong. Pakej anak belum ada baki, sila tempah & buat bayaran segera sebelum tempat diambil.', 'tempah');
      end if;
      continue;
    end if;
    if exists (select 1 from public.attendance where session_id = p_session and student_id = w.student_id) then
      update public.attendance set status = 'booked', student_package_id = pk, note = 'Dari senarai menunggu'
       where session_id = p_session and student_id = w.student_id and status = 'excused';
      if not found then continue; end if;
    else
      insert into public.attendance (session_id, student_id, status, student_package_id, note)
      values (p_session, w.student_id, 'booked', pk, 'Dari senarai menunggu');
    end if;
    update public.slot_waitlist set status = 'promoted', promoted_at = now() where id = w.id;
    perform public._notify_guardian(w.student_id, 'Anda dapat tempat ✅', nm || ' sudah ditempah untuk ' || lbl || ' (dari senarai menunggu).', 'jadual');
  end loop;
end $$;

create or replace function public.slot_check_full(p_session uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare s public.class_sessions; c public.classes; v_cap int; cnt int; st time; en time; co uuid; lbl text;
begin
  select * into s from public.class_sessions where id = p_session;
  if not found or s.slot_state is distinct from 'open' or s.status <> 'scheduled' then return; end if;
  select * into c from public.classes where id = s.class_id;
  v_cap := public.slot_cap(p_session); cnt := public.slot_count(p_session); lbl := public.slot_label(p_session);
  if s.slot_kind = 'group' and s.parent_session_id is null and v_cap >= 2 and cnt >= v_cap - 1
     and not exists (select 1 from public.slot_asks where session_id = p_session) then
    st := coalesce(s.end_time, c.end_time); en := st + (coalesce(s.end_time, c.end_time) - coalesce(s.start_time, c.start_time));
    if en <= st then en := '23:00'; end if;
    co := coalesce(s.coach_id, c.coach_id);
    insert into public.slot_asks (session_id, coach_id, start_time, end_time) values (p_session, co, st, en) on conflict (session_id) do nothing;
    if co is not null then
      perform public._notify_staff(co, 'Slot hampir penuh — boleh sambung?',
        lbl || ' sudah ' || cnt || '/' || v_cap || '. Boleh ajar sesi sambungan ' || to_char(st, 'HH24:MI') || '–' || to_char(en, 'HH24:MI') || '? Sila jawab di app.', 'hari');
    end if;
    perform public.notify_admins('class', 'Slot hampir penuh', lbl || ' · ' || cnt || '/' || v_cap || '. Coach sudah ditanya tentang sesi sambungan.', 'slot');
  end if;
  if cnt >= v_cap and public._remind_once('slot-full:' || p_session) then
    perform public.notify_admins('class', 'Slot penuh', lbl || ' · ' || cnt || '/' || v_cap || '. Ibu bapa baharu akan masuk senarai menunggu.', 'slot');
  end if;
end $$;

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
  end if;
  if tg_op <> 'DELETE' and new.status = 'booked' then perform public.slot_check_full(sid); end if;
  return null;
end $$;
drop trigger if exists trg_attendance_d_slot on public.attendance;
create trigger trg_attendance_d_slot after insert or update of status or delete on public.attendance
  for each row execute function public.slot_watch();

create or replace function public.zz_trg(p_on boolean) returns void
language plpgsql as $$
begin
  if p_on then
    alter table attendance enable trigger trg_attendance_a0_guard; alter table attendance enable trigger trg_attendance_b_assign; alter table attendance enable trigger trg_attendance_c_after;
    alter table attendance enable trigger trg_attendance_d_slot;
    alter table invoices enable trigger trg_invoice_created; alter table payments enable trigger trg_payments_notify_ok; alter table payments enable trigger trg_apply_payment;
  else
    alter table attendance disable trigger trg_attendance_a0_guard; alter table attendance disable trigger trg_attendance_b_assign; alter table attendance disable trigger trg_attendance_c_after;
    alter table attendance disable trigger trg_attendance_d_slot;
    alter table invoices disable trigger trg_invoice_created; alter table payments disable trigger trg_payments_notify_ok; alter table payments disable trigger trg_apply_payment;
  end if;
end $$;

-- ---------- Sesi sambungan ----------
create or replace function public.coach_slot_ask_reply(p_ask uuid, p_yes boolean, p_note text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare a public.slot_asks; nm text;
begin
  select * into a from public.slot_asks where id = p_ask for update;
  if not found then raise exception 'Permintaan tidak dijumpai'; end if;
  if not public.is_admin() and a.coach_id is distinct from public.my_staff_id() then raise exception 'Tiada kebenaran'; end if;
  if a.status <> 'asked' then raise exception 'Permintaan ini sudah dijawab'; end if;
  update public.slot_asks set status = case when p_yes then 'accepted' else 'declined' end, responded_at = now(), note = p_note where id = p_ask;
  select full_name into nm from public.staff where id = a.coach_id;
  perform public.notify_admins('class', case when p_yes then 'Coach setuju sesi sambungan ✅' else 'Coach tidak dapat sambung' end,
    coalesce(nm, 'Coach') || ' · ' || public.slot_label(a.session_id) || ' → ' || to_char(a.start_time, 'HH24:MI') || '–' || to_char(a.end_time, 'HH24:MI')
    || coalesce(' · ' || p_note, '') || case when p_yes then '. Sila tempah court & buka slot.' else '' end, 'slot');
end $$;

-- Cipta sesi slot baharu (sambungan / personal kongsi / slot tambahan) pada kelas templat tidak aktif
create or replace function public._slot_make(p_venue uuid, p_prog uuid, p_date date, p_start time, p_end time, p_coach uuid,
  p_cap int, p_min int, p_age text, p_note text, p_kind text, p_state text, p_parent uuid default null, p_billing text default 'package')
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare cid uuid; sid uuid; wd int := extract(dow from p_date)::int;
begin
  if p_start >= p_end then raise exception 'Masa tamat mesti selepas masa mula'; end if;
  select c.id into cid from public.classes c
   where not c.active and c.venue_id = p_venue and c.programme_id = p_prog and c.weekday = wd and c.start_time = p_start and c.end_time = p_end
     and c.title like 'Slot %' and c.coach_id is not distinct from p_coach
     and not exists (select 1 from public.class_sessions x where x.class_id = c.id and x.session_date = p_date) limit 1;
  if cid is null then
    insert into public.classes (venue_id, programme_id, weekday, start_time, end_time, coach_id, capacity, active, title, age_band, billing, review_note)
    values (p_venue, p_prog, wd, p_start, p_end, p_coach, greatest(coalesce(p_cap, 6), 1), false,
            'Slot ' || case p_kind when 'personal_open' then 'personal kongsi' when 'ext' then 'sambungan' else 'tambahan' end, p_age, coalesce(p_billing, 'package'),
            'Templat slot (v129) — tidak menjana jadual mingguan') returning id into cid;
  end if;
  insert into public.class_sessions (class_id, session_date, status, coach_id, start_time, end_time, venue_id, slot_state, slot_kind, cap, min_students,
                                     age_band, slot_note, parent_session_id, opened_at)
  values (cid, p_date, 'scheduled', p_coach, p_start, p_end, p_venue, p_state, case when p_kind = 'personal_open' then 'personal_open' else 'group' end,
          p_cap, p_min, p_age, p_note, p_parent, case when p_state = 'open' then now() end) returning id into sid;
  return sid;
end $$;

create or replace function public.admin_slot_extend(p_ask uuid, p_open boolean default true) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare a public.slot_asks; s public.class_sessions; c public.classes; sid uuid; w record; lbl text;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select * into a from public.slot_asks where id = p_ask for update;
  if not found or a.status not in ('asked','accepted') then raise exception 'Permintaan tidak sah'; end if;
  select * into s from public.class_sessions where id = a.session_id;
  select * into c from public.classes where id = s.class_id;
  sid := public._slot_make(coalesce(s.venue_id, c.venue_id), c.programme_id, s.session_date, a.start_time, a.end_time, coalesce(a.coach_id, s.coach_id, c.coach_id),
                           coalesce(s.cap, public.slot_rule(c.programme_id, 'cap'), c.capacity), coalesce(s.min_students, c.min_students),
                           coalesce(s.age_band, c.age_band), coalesce(s.slot_note, c.slot_note), 'ext', case when p_open then 'open' else 'draft' end, s.id, c.billing);
  update public.slot_asks set status = 'opened', new_session_id = sid, responded_at = coalesce(responded_at, now()) where id = p_ask;
  if p_open then
    lbl := public.slot_label(sid);
    for w in select distinct student_id from public.slot_waitlist where session_id = s.id and status = 'waiting' loop
      perform public._notify_guardian(w.student_id, 'Sesi sambungan dibuka 🏸', lbl || ' — tempat masih ada. Tempah di app jika masa ini sesuai.', 'tempah');
    end loop;
    perform public._notify_staff(coalesce(a.coach_id, c.coach_id), 'Sesi sambungan dibuka', lbl || '. Terima kasih!', 'hari');
  end if;
  return sid;
end $$;

-- Admin cipta slot tambahan / personal kongsi (2-to-1, 3-to-1)
create or replace function public.admin_slot_create(p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; k text := coalesce(p->>'kind', 'group'); prog uuid := (p->>'programme_id')::uuid;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if (p->>'venue_id') is null or prog is null or (p->>'date') is null then raise exception 'Lokasi, program dan tarikh diperlukan'; end if;
  sid := public._slot_make((p->>'venue_id')::uuid, prog, (p->>'date')::date, (p->>'start')::time, (p->>'end')::time, nullif(p->>'coach_id', '')::uuid,
          coalesce(nullif(p->>'cap', '')::int, case when k = 'personal_open' then 2 else public.slot_rule(prog, 'cap') end),
          coalesce(nullif(p->>'min', '')::int, case when k = 'personal_open' then 2 else public.slot_rule(prog, 'min') end),
          nullif(p->>'age_band', ''), nullif(p->>'note', ''), k, coalesce(nullif(p->>'state', ''), 'draft'), null,
          'package');
  return sid;
end $$;

-- ---------- Jana draf slot dari jadual mingguan ----------
create or replace function public.admin_slot_generate(p_from date, p_to date, p_classes uuid[] default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c record; d date; sid uuid; st text; made int := 0; marked int := 0; warn jsonb := '[]'; v_cap int; fr text;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if p_to < p_from or p_to - p_from > 62 then raise exception 'Julat tarikh tidak sah (maks 9 minggu)'; end if;
  for c in select cl.*, pr.kind pkind, pr.name pname from public.classes cl join public.programmes pr on pr.id = cl.programme_id
            where cl.active and pr.kind = 'group' and (p_classes is null or cl.id = any(p_classes)) loop
    v_cap := least(c.capacity, coalesce(public.slot_rule(c.programme_id, 'cap'), c.capacity) * (1 + coalesce(array_length(c.extra_coach_ids, 1), 0)));
    d := p_from + ((c.weekday - extract(dow from p_from)::int + 7) % 7);
    while d <= p_to loop
      if d >= (now() at time zone 'Asia/Kuala_Lumpur')::date then
        select id, slot_state into sid, st from public.class_sessions where class_id = c.id and session_date = d;
        if sid is null then
          insert into public.class_sessions (class_id, session_date, status, slot_state, cap, min_students, age_band)
          values (c.id, d, 'scheduled', 'draft', v_cap, coalesce(c.min_students, public.slot_rule(c.programme_id, 'min')), c.age_band) returning id into sid;
          made := made + 1;
        elsif st is null and exists (select 1 from public.class_sessions where id = sid and status = 'scheduled') then
          update public.class_sessions set slot_state = 'draft', cap = coalesce(cap, v_cap),
                 min_students = coalesce(min_students, c.min_students, public.slot_rule(c.programme_id, 'min')), age_band = coalesce(age_band, c.age_band)
           where id = sid;
          marked := marked + 1;
        end if;
        if sid is not null then
          fr := public.coach_free(coalesce((select coach_id from public.class_sessions where id = sid), c.coach_id), d, c.start_time, c.end_time, sid);
          if fr in ('off','outside') then
            warn := warn || jsonb_build_object('session_id', sid, 'label', public.slot_label(sid), 'issue', fr);
          end if;
        end if;
        sid := null; st := null;
      end if;
      d := d + 7;
    end loop;
  end loop;
  return jsonb_build_object('created', made, 'marked', marked, 'warnings', warn);
end $$;

-- ---------- Tukar status slot ----------
create or replace function public.admin_slot_set(p_ids uuid[], p_state text, p_notify boolean default true) returns int
language plpgsql security definer set search_path to 'public' as $$
declare s record; n int := 0; g record; progs uuid[] := '{}'; co record; w record;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if p_state not in ('draft','open','closed','confirmed') then raise exception 'Status tidak sah'; end if;
  for s in select cs.*, c.programme_id prog, coalesce(cs.coach_id, c.coach_id) co_id from public.class_sessions cs join public.classes c on c.id = cs.class_id
            where cs.id = any(p_ids) and cs.status = 'scheduled' and cs.slot_state is not null loop
    if p_state = 'open' then
      if s.slot_state = 'open' then continue; end if;
      update public.class_sessions set slot_state = 'open', opened_at = coalesce(opened_at, now()), closed_at = null where id = s.id;
      progs := progs || s.prog;
    elsif p_state = 'closed' then
      update public.class_sessions set slot_state = 'closed', closed_at = now() where id = s.id;
      for w in select * from public.slot_waitlist where session_id = s.id and status = 'waiting' loop
        update public.slot_waitlist set status = 'expired' where id = w.id;
        if p_notify then perform public._notify_guardian(w.student_id, 'Senarai menunggu tamat', public.slot_label(s.id) || ' sudah ditutup. Sila pilih slot lain.', 'tempah'); end if;
      end loop;
    elsif p_state = 'confirmed' then
      update public.class_sessions set slot_state = 'confirmed', court_at = coalesce(court_at, now()), closed_at = coalesce(closed_at, now()) where id = s.id;
      if p_notify then
        for g in select distinct st.guardian_id, st.full_name from public.expected_students(s.class_id, s.id) e join public.students st on st.id = e.student_id where st.guardian_id is not null loop
          perform public.notify(g.guardian_id, 'class', 'Sesi disahkan ✅', g.full_name || ' · ' || public.slot_label(s.id) || coalesce(' · Court ' || s.court, '') || '. Jumpa di court!', 'jadual');
        end loop;
        if s.co_id is not null then
          perform public._notify_staff(s.co_id, 'Sesi disahkan — court ditempah', public.slot_label(s.id) || coalesce(' · Court ' || s.court, '') || ' · ' || public.slot_count(s.id) || ' pelajar.', 'hari');
        end if;
      end if;
    else
      update public.class_sessions set slot_state = 'draft' where id = s.id;
    end if;
    n := n + 1;
  end loop;
  if p_state = 'open' and p_notify and coalesce(array_length(progs, 1), 0) > 0 then
    for g in select distinct st.guardian_id from public.students st
              where st.guardian_id is not null and st.status = 'active' and st.archived_at is null
                and (st.programme_id = any(progs) or exists (select 1 from public.student_packages sp where sp.student_id = st.id and sp.status = 'active' and sp.programme_id = any(progs))) loop
      perform public.notify(g.guardian_id, 'class', 'Slot latihan baharu dibuka 🏸',
        'Slot ' || (select string_agg(distinct name, ', ') from public.programmes where id = any(progs)) || ' sudah dibuka. Tempah awal — tempahan tutup ' ||
        public.slot_setting('close_hours', 48) || ' jam sebelum sesi.', 'tempah');
    end loop;
    for co in select coalesce(cs.coach_id, c.coach_id) cid, count(*) n from public.class_sessions cs join public.classes c on c.id = cs.class_id
               where cs.id = any(p_ids) and cs.slot_state = 'open' and coalesce(cs.coach_id, c.coach_id) is not null group by 1 loop
      perform public._notify_staff(co.cid, 'Slot anda dibuka', co.n || ' slot anda kini dibuka untuk tempahan ibu bapa.', 'minggu');
    end loop;
  end if;
  return n;
end $$;

create or replace function public.admin_slot_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare w record; lbl text;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  lbl := public.slot_label(p_id);
  for w in select * from public.slot_waitlist where session_id = p_id and status = 'waiting' loop
    update public.slot_waitlist set status = 'expired' where id = w.id;
    perform public._notify_guardian(w.student_id, 'Slot dibatalkan', lbl || coalesce(' — ' || nullif(p_reason, ''), '') || '. Sila pilih slot lain.', 'tempah');
  end loop;
  update public.booking_requests set status = 'cancelled', handled_at = now(), admin_note = 'Slot dibatalkan' where session_id = p_id and status = 'new';
  update public.class_sessions set status = 'cancelled', cancel_reason = coalesce(nullif(p_reason, ''), 'Slot dibatalkan akademi') where id = p_id;
end $$;

-- Panggilan terakhir
create or replace function public._slot_lastcall(p_id uuid) returns int
language plpgsql security definer set search_path to 'public' as $$
declare s record; g record; n int := 0; seats int;
begin
  select cs.*, c.programme_id prog into s from public.class_sessions cs join public.classes c on c.id = cs.class_id where cs.id = p_id;
  if not found or s.slot_state <> 'open' or s.status <> 'scheduled' then return 0; end if;
  seats := public.session_seats(p_id);
  update public.class_sessions set last_call_at = now() where id = p_id;
  if seats <= 0 then return 0; end if;
  for g in select st.guardian_id from public.students st
            where st.guardian_id is not null and st.status = 'active' and st.archived_at is null
              and (st.programme_id = s.prog or exists (select 1 from public.student_packages sp where sp.student_id = st.id and sp.status = 'active' and sp.programme_id = s.prog))
              and public.slot_age_check(st.id, p_id) <> 'no'
              and st.id not in (select e.student_id from public.expected_students(s.class_id, p_id) e)
            group by st.guardian_id loop
    perform public.notify(g.guardian_id, 'class', 'Panggilan terakhir ⏰',
      public.slot_label(p_id) || ' — tinggal ' || seats || ' tempat. Tempahan tutup ' || public._fmt_kl(public._slot_close_at(p_id)) || '.', 'tempah');
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.admin_slot_lastcall(p_ids uuid[]) returns int
language plpgsql security definer set search_path to 'public' as $$
declare i uuid; n int := 0;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  foreach i in array p_ids loop n := n + public._slot_lastcall(i); end loop;
  return n;
end $$;

-- ---------- Senarai slot untuk admin ----------
create or replace function public.admin_slot_list(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select coalesce(jsonb_agg(x order by x->>'date', x->>'start', x->>'programme'), '[]') into res from (
    select jsonb_build_object(
      'id', s.id, 'class_id', s.class_id, 'date', s.session_date,
      'start', to_char(coalesce(s.start_time, c.start_time), 'HH24:MI'), 'end', to_char(coalesce(s.end_time, c.end_time), 'HH24:MI'),
      'programme', p.name, 'programme_id', c.programme_id, 'venue', v.name, 'venue_id', coalesce(s.venue_id, c.venue_id),
      'coach', st.full_name, 'coach_id', st.id, 'age_band', coalesce(s.age_band, c.age_band),
      'cap', public.slot_cap(s.id), 'min', public.slot_min(s.id), 'count', public.slot_count(s.id), 'seats', public.session_seats(s.id),
      'state', s.slot_state, 'kind', s.slot_kind, 'note', coalesce(s.slot_note, c.slot_note), 'court', s.court, 'court_at', s.court_at,
      'last_call_at', s.last_call_at, 'opened_at', s.opened_at, 'ext', s.parent_session_id is not null, 'parent_session_id', s.parent_session_id,
      'close_at', public._slot_close_at(s.id), 'start_at', public.slot_start(s.id),
      'coach_ok', public.coach_free(coalesce(s.coach_id, c.coach_id), s.session_date, coalesce(s.start_time, c.start_time), coalesce(s.end_time, c.end_time), s.id),
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.full_name, 'age', public.age_on(k.birth_date, s.session_date)) order by k.full_name), '[]')
                     from public.expected_students(s.class_id, s.id) e join public.students k on k.id = e.student_id),
      'waitlist', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'student_id', k.id, 'name', k.full_name) order by w.created_at), '[]')
                     from public.slot_waitlist w join public.students k on k.id = w.student_id where w.session_id = s.id and w.status = 'waiting'),
      'ask', (select to_jsonb(a) from public.slot_asks a where a.session_id = s.id),
      'groups', (select coalesce(jsonb_agg(jsonb_build_object('category', g.category, 'coach_id', g.coach_id, 'court', g.court)), '[]') from public.session_groups g where g.session_id = s.id)
    ) x
    from public.class_sessions s join public.classes c on c.id = s.class_id
    left join public.programmes p on p.id = c.programme_id
    left join public.venues v on v.id = coalesce(s.venue_id, c.venue_id)
    left join public.staff st on st.id = coalesce(s.coach_id, c.coach_id)
   where s.slot_state is not null and s.status = 'scheduled' and s.session_date between p_from and p_to
  ) q;
  return res;
end $$;

-- ---------- Gambar kecil anak (untuk kad slot) ----------
create or replace function public.parent_set_thumb(p_student uuid, p_path text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() and p_student not in (select public.parent_student_ids()) then raise exception 'Tiada kebenaran'; end if;
  if p_path is not null and p_path !~ '^kid/[0-9a-f-]{36}/[A-Za-z0-9_-]{16,}\.(webp|jpg|jpeg|png)$' then raise exception 'Laluan gambar tidak sah'; end if;
  update public.students set avatar_thumb = p_path where id = p_student;
end $$;
drop policy if exists public_media_kid_thumb on storage.objects;
create policy public_media_kid_thumb on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = 'kid' and (storage.foldername(name))[2] = (select auth.uid())::text);
drop policy if exists public_media_kid_thumb_del on storage.objects;
create policy public_media_kid_thumb_del on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (storage.foldername(name))[1] = 'kid' and owner = (select auth.uid()));

-- ---------- Maklum balas: hanya yang hadir, satu kali, komen disemak pemilik ----------
alter table public.feedback drop constraint if exists feedback_status_check;
alter table public.feedback add constraint feedback_status_check check (status = any (array['new','read','hidden']));
create or replace function public.trg_feedback_before() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare who text; pid uuid;
begin
  if new.session_id is not null and new.coach_id is null then
    select coalesce(cs.coach_id, c.coach_id) into new.coach_id from public.class_sessions cs join public.classes c on c.id = cs.class_id where cs.id = new.session_id;
  end if;
  if public.my_role() = 'parent' and new.kind = 'session' and new.session_id is not null then
    if not exists (select 1 from public.attendance a where a.session_id = new.session_id and a.student_id = new.student_id and a.status in ('present','late')) then
      raise exception 'Penilaian hanya untuk sesi yang anak hadir'; end if;
    if exists (select 1 from public.feedback f where f.session_id = new.session_id and f.student_id = new.student_id) then
      raise exception 'Penilaian untuk sesi ini sudah dihantar'; end if;
  end if;
  who := coalesce((select full_name from public.students where id = new.student_id), (select child_name from public.leads where id = new.lead_id), (select guardian_name from public.leads where id = new.lead_id), '');
  perform public.notify_admins('info', 'Maklum balas baharu ' || repeat('★', coalesce(new.rating, 0)), who || coalesce(' · ' || left(new.comment, 80), ''), 'maklumbalas');
  select profile_id into pid from public.staff where id = new.coach_id;
  if pid is not null and new.rating is not null then
    perform public.notify(pid, 'info', 'Penilaian sesi baharu ' || repeat('★', new.rating), 'Komen akan dipaparkan selepas disemak admin.', 'akaun');
  end if;
  return new;
end $$;
drop policy if exists feedback_coach_select on public.feedback;
create policy feedback_coach_select on public.feedback for select using (
  (select public.my_role()) = 'coach' and status = 'read'
  and (coach_id = (select public.my_staff_id()) or session_id in (select public.coach_session_ids())));

-- ---------- Laporan sesi: makluman kepada ibu bapa ----------
create or replace function public.trg_session_note_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(trim(new.note), '') = '' and jsonb_array_length(coalesce(new.media, '[]')) = 0 then return new; end if;
  if public._remind_once('snote:' || new.session_id || ':' || new.student_id) then
    perform public._notify_guardian(new.student_id, 'Laporan latihan daripada coach 📝',
      coalesce((select full_name from public.students where id = new.student_id), '') || ' · ' || public.slot_label(new.session_id), 'progres');
  end if;
  return new;
end $$;
drop trigger if exists trg_session_note_notify on public.session_notes;
create trigger trg_session_note_notify after insert or update on public.session_notes for each row execute function public.trg_session_note_notify();

-- Makluman admin untuk permohonan slot / umur
create or replace function public.trg_notify_booking() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.action in ('book','join','request') then
    perform public.notify_admins('booking',
      case new.action when 'join' then 'Mohon sertai slot (umur)' when 'request' then 'Mohon slot baharu' else 'Tempahan baharu (' || case new.kind when 'group' then 'kumpulan' else 'personal' end || ')' end,
      coalesce((select full_name from public.students where id = new.student_id), '') || coalesce(' · ' || to_char(new.session_date, 'DD/MM'), '')
      || case when new.kind = 'personal' then ' · Menunggu court' else '' end, 'tempahan');
  end if;
  return new;
end $$;

-- ---------- Kerja berkala (setiap 5 minit) ----------
create or replace function public.run_slot_jobs() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare s record; w record; n int := 0; lc int := public.slot_setting('last_call_hours', 72); auto_lc boolean;
begin
  select coalesce((value->>'auto_last_call')::boolean, false) into auto_lc from public.settings where key = 'slot_rules';
  -- 1) tutup automatik T-48j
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
  -- 2) panggilan terakhir automatik (jika dihidupkan)
  if auto_lc then
    for s in select cs.id from public.class_sessions cs where cs.slot_state = 'open' and cs.status = 'scheduled' and cs.last_call_at is null
              and cs.session_date <= current_date + 5 and now() >= public.slot_start(cs.id) - make_interval(hours => lc) loop
      perform public._slot_lastcall(s.id); n := n + 1;
    end loop;
  end if;
  -- 3) peringatan laporan sesi (coach 2 jam selepas tamat, admin selepas tempoh laporan)
  for s in select cs.id, coalesce(cs.coach_id, c.coach_id) co,
                  ((cs.session_date + coalesce(cs.end_time, c.end_time))::timestamp at time zone 'Asia/Kuala_Lumpur') end_at
             from public.class_sessions cs join public.classes c on c.id = cs.class_id
            where cs.session_date between greatest(date '2026-12-15', current_date - 3) and current_date and cs.status <> 'cancelled'
              and exists (select 1 from public.attendance a where a.session_id = cs.id and a.status in ('present','late'))
              and not exists (select 1 from public.session_reports r where r.session_id = cs.id) loop
    if s.co is not null and now() > s.end_at + interval '2 hours' and public._remind_once('rep:' || s.id) then
      perform public._notify_staff(s.co, 'Isi laporan sesi 📝', public.slot_label(s.id) || ' — fokus latihan & nota setiap pelajar (gambar/video jika ada).', 'hari');
      n := n + 1;
    end if;
    if now() > s.end_at + make_interval(hours => public.slot_setting('report_hours', 24)) and public._remind_once('rep-adm:' || s.id) then
      perform public.notify_admins('class', 'Laporan sesi belum diisi', public.slot_label(s.id) || coalesce(' · ' || (select full_name from public.staff where id = s.co), ''), 'slot');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.run_frequent_jobs() returns integer
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Hanya admin.'; end if;
  return public.run_session_reminders() + public.run_assignment_expiry() + public.run_checkin_alerts() + public.run_attendance_nags() + public.run_slot_jobs();
end $$;

grant execute on function public.parent_slots(date, date), public.slot_book(uuid, uuid, text), public.slot_leave_wait(uuid, uuid),
  public.coach_free_times(uuid, date, int), public.coach_ratings(), public.parent_coaches(), public.parent_set_thumb(uuid, text),
  public.coach_slot_ask_reply(uuid, boolean, text), public.slot_accept_request(uuid, text), public.admin_slot_extend(uuid, boolean),
  public.admin_slot_create(jsonb), public.admin_slot_generate(date, date, uuid[]), public.admin_slot_set(uuid[], text, boolean),
  public.admin_slot_cancel(uuid, text), public.admin_slot_lastcall(uuid[]), public.admin_slot_list(date, date), public.coach_free(uuid, date, time, time, uuid)
  to authenticated;
revoke execute on function public.run_slot_jobs(), public._slot_make(uuid, uuid, date, time, time, uuid, int, int, text, text, text, text, uuid, text),
  public.slot_promote(uuid), public.slot_check_full(uuid), public._slot_lastcall(uuid) from public, anon, authenticated;

-- ---------- Penonton slot: program sama + lokasi sama (atau pernah hadir di lokasi itu 120 hari) ----------
-- (versi akhir _slot_lastcall & admin_slot_set menggunakan fungsi ini — lihat migrasi v129_slots_audience)
