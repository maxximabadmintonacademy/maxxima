-- v138: Smart scheduling — pelajar jadual tetap ikut ke slot tambahan; batal kelas mingguan yang sudah
-- diganti slot TIDAK dimaklumkan sebagai "kelas dibatalkan" dan TIDAK melanjutkan pakej.

-- Ada slot dibuka pada tarikh, lokasi, program & masa yang sama?
create or replace function _slot_replaced(p_sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select _smart_on() and exists (
    select 1 from class_sessions cs join classes c on c.id = cs.class_id, class_sessions x join classes xc on xc.id = x.class_id
     where cs.id = p_sid and _is_slot_prog(c.programme_id)
       and x.id <> cs.id and x.session_date = cs.session_date and x.status = 'scheduled' and x.slot_state in ('open', 'confirmed')
       and xc.programme_id = c.programme_id
       and coalesce(x.venue_id, xc.venue_id) = coalesce(cs.venue_id, c.venue_id)
       and coalesce(x.start_time, xc.start_time) = coalesce(cs.start_time, c.start_time))
$$;

-- Tampal 2 fungsi batal: keluar awal jika sesi sudah diganti slot
do $$ declare f text; p text;
begin
  foreach p in array array['session_cancelled', 'trg_cancel_extend'] loop
    f := pg_get_functiondef(p::regproc);
    if position('_slot_replaced' in f) = 0 then
      f := regexp_replace(f, 'begin(\s+)if new\.status = ''cancelled''', 'begin\1if public._slot_replaced(new.id) then return new; end if;\1if new.status = ''cancelled''');
      execute f;
    end if;
  end loop;
end $$;

-- Serap juga tempahan daripada sesi mingguan yang dibatalkan kerana diganti slot
create or replace function smart_absorb(p_slot uuid) returns int
language plpgsql security definer set search_path = public as $$
declare s record; src record; a record; n int := 0; free int;
begin
  select cs.id, cs.session_date d, coalesce(cs.venue_id, c.venue_id) v, c.programme_id p, coalesce(cs.start_time, c.start_time) t,
         cs.age_band, coalesce(cs.cap, c.capacity, 99) cap
    into s from class_sessions cs join classes c on c.id = cs.class_id
   where cs.id = p_slot and cs.slot_state in ('open', 'confirmed') and cs.status = 'scheduled';
  if not found or not _smart_on() or not _is_slot_prog(s.p) then return 0; end if;
  for src in
    select x.id, x.status from class_sessions x join classes xc on xc.id = x.class_id
     where x.id <> s.id and x.session_date = s.d and coalesce(x.slot_state, 'draft') = 'draft'
       and (x.status = 'scheduled' or (x.status = 'cancelled' and xc.active))
       and coalesce(x.venue_id, xc.venue_id) = s.v and xc.programme_id = s.p and coalesce(x.start_time, xc.start_time) = s.t
  loop
    for a in select at.id, at.student_id, st.birth_date from attendance at join students st on st.id = at.student_id
              where at.session_id = src.id and at.status = 'booked' order by at.created_at, at.id
    loop
      select s.cap - count(*) into free from attendance where session_id = s.id and status in ('booked', 'present', 'late');
      exit when free <= 0;
      continue when exists (select 1 from attendance where session_id = s.id and student_id = a.student_id);
      continue when not _age_fits(s.age_band, a.birth_date, s.d);
      update attendance set session_id = s.id, note = coalesce(note || ' · ', '') || 'Dipindah ke slot (smart scheduling)' where id = a.id;
      n := n + 1;
    end loop;
    if src.status = 'scheduled'
       and not exists (select 1 from attendance where session_id = src.id)
       and not exists (select 1 from session_reports where session_id = src.id)
       and not exists (select 1 from session_notes where session_id = src.id) then
      delete from class_sessions where id = src.id;
    end if;
  end loop;
  return n;
end $$;

-- Pelajar jadual tetap (kelas mingguan pada hari, masa, lokasi & program sama) → slot yang dibuka
create or replace function smart_reserve_fixed(p_slot uuid) returns int
language plpgsql security definer set search_path = public as $$
declare s record; st record; pkg uuid; free int; n int := 0;
begin
  select cs.id, cs.session_date d, coalesce(cs.venue_id, c.venue_id) v, c.programme_id p, coalesce(cs.start_time, c.start_time) t,
         cs.age_band, coalesce(cs.cap, c.capacity, 99) cap
    into s from class_sessions cs join classes c on c.id = cs.class_id
   where cs.id = p_slot and cs.slot_state in ('open', 'confirmed') and cs.status = 'scheduled' and not cs.fixed_roster;
  if not found or not _smart_on() or not _is_slot_prog(s.p) then return 0; end if;
  if ((s.d + s.t) at time zone 'Asia/Kuala_Lumpur') <= now() then return 0; end if;
  for st in
    select distinct x.id, x.full_name, x.birth_date
      from class_enrolments e join classes c on c.id = e.class_id join students x on x.id = e.student_id
     where c.active and c.programme_id = s.p and c.weekday = extract(dow from s.d)::int and c.start_time = s.t
       and coalesce((select y.venue_id from class_sessions y where y.class_id = c.id and y.session_date = s.d limit 1), c.venue_id) = s.v
       and x.status = 'active' and x.archived_at is null and x.merged_into is null
       and not exists (select 1 from attendance a join class_sessions y on y.id = a.session_id join classes yc on yc.id = y.class_id
                        where a.student_id = x.id and y.session_date = s.d and yc.programme_id = s.p
                          and (y.status <> 'cancelled' or a.status in ('excused', 'late_cancel')))
     order by x.full_name
  loop
    select s.cap - count(*) into free from attendance where session_id = s.id and status in ('booked', 'present', 'late');
    exit when free <= 0;
    continue when not _age_fits(s.age_band, st.birth_date, s.d);
    select sp.id into pkg from student_packages sp
     where sp.student_id = st.id and sp.programme_id = s.p and sp.status = 'active' and sp.schedule_mode is distinct from 'flexible'
       and coalesce(sp.unit, 'sesi') <> 'jam' and (sp.starts_on is null or sp.starts_on <= s.d) and (sp.expires_on is null or sp.expires_on >= s.d)
       and sp.sessions_total > sp.sessions_used + (select count(*) from attendance a where a.student_package_id = sp.id and a.status = 'booked')
     order by sp.expires_on nulls last, sp.created_at limit 1;
    continue when pkg is null;                                   -- bayar dulu: tiada pakej berbayar → tidak ditempah
    continue when not _remind_once('smart-fix:' || s.d || ':' || s.p || ':' || st.id);   -- sekali sahaja (admin boleh buang)
    insert into attendance (session_id, student_id, status, student_package_id, fixed_slot_booking, note)
      values (s.id, st.id, 'booked', pkg, true, 'Jadual tetap → slot (smart scheduling)');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function smart_reserve_fixed(uuid) from public, anon, authenticated;

create or replace function trg_smart_absorb() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.slot_state in ('open', 'confirmed') and old.slot_state is distinct from new.slot_state then
    perform smart_absorb(new.id); perform smart_reserve_fixed(new.id);
  end if;
  return null;
end $$;

create or replace function smart_sweep() returns int language plpgsql security definer set search_path = public as $$
declare x record; n int := 0;
begin
  for x in select cs.id from class_sessions cs
            where cs.session_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date and cs.status = 'scheduled'
              and cs.slot_state in ('open', 'confirmed')
            order by cs.session_date, (cs.age_band is null), cs.age_band, cs.id
  loop n := n + smart_absorb(x.id) + smart_reserve_fixed(x.id); end loop;
  return n;
end $$;
