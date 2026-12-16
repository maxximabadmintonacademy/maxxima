-- v137: Smart scheduling — sesi kelas mingguan (Foundation/Performance/Elite) ialah slot.
-- 1) Sesi baharu program slot dicipta sebagai DRAF (court dulu → coach → buka).
-- 2) Bila slot dibuka, tempahan dalam sesi lama/draf pada tarikh, lokasi, program & masa yang sama
--    dipindah ke slot itu (ikut umur & kapasiti). Sesi lama yang kosong dibuang (tanpa notifikasi / tanpa batal).
-- Tetapan: settings.slot_rules.smart (lalai: hidup).

create or replace function _smart_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value->>'enabled')::boolean from settings where key = 'slot_rules'), true)
     and coalesce((select (value->>'smart')::boolean from settings where key = 'slot_rules'), true)
$$;

create or replace function _is_slot_prog(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from programmes pr join settings s on s.key = 'slot_rules'
                  where pr.id = p and coalesce(pr.kind, 'group') <> 'personal' and (s.value -> 'programmes') ? pr.name)
$$;

create or replace function _age_fits(band text, dob date, d date) returns boolean language plpgsql immutable as $$
declare a int; lo int; hi int;
begin
  if band is null or dob is null or band !~ '^\d+-\d+$' then return true; end if;
  a := extract(year from age(d, dob)); lo := split_part(band, '-', 1)::int; hi := split_part(band, '-', 2)::int;
  return a between lo and hi;
end $$;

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
    select x.id from class_sessions x join classes xc on xc.id = x.class_id
     where x.id <> s.id and x.session_date = s.d and x.status = 'scheduled' and coalesce(x.slot_state, 'draft') = 'draft'
       and coalesce(x.venue_id, xc.venue_id) = s.v and xc.programme_id = s.p and coalesce(x.start_time, xc.start_time) = s.t
  loop
    for a in select at.id, at.student_id, st.birth_date from attendance at join students st on st.id = at.student_id
              where at.session_id = src.id and at.status = 'booked' order by at.created_at, at.id
    loop
      select s.cap - count(*) into free from attendance where session_id = s.id and status in ('booked', 'present', 'late');
      exit when free <= 0;
      continue when exists (select 1 from attendance where session_id = s.id and student_id = a.student_id);
      continue when not _age_fits(s.age_band, a.birth_date, s.d);
      update attendance set session_id = s.id,
             note = coalesce(note || ' · ', '') || 'Dipindah ke slot (smart scheduling)'
       where id = a.id;
      n := n + 1;
    end loop;
    if not exists (select 1 from attendance where session_id = src.id)
       and not exists (select 1 from session_reports where session_id = src.id)
       and not exists (select 1 from session_notes where session_id = src.id) then
      delete from class_sessions where id = src.id;
    end if;
  end loop;
  return n;
end $$;
revoke all on function smart_absorb(uuid) from public, anon;

-- Slot dibuka → serap sesi lama/draf yang sama
create or replace function trg_smart_absorb() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.slot_state in ('open', 'confirmed') and old.slot_state is distinct from new.slot_state then perform smart_absorb(new.id); end if;
  return null;
end $$;
drop trigger if exists trg_z_smart_absorb on class_sessions;
create trigger trg_z_smart_absorb after update of slot_state on class_sessions for each row execute function trg_smart_absorb();

-- Sesi baharu program slot → draf
create or replace function trg_smart_draft() returns trigger language plpgsql security definer set search_path = public as $$
declare prog uuid; r jsonb; pn text;
begin
  if new.slot_state is not null or new.status <> 'scheduled' or not _smart_on() then return new; end if;
  select c.programme_id, p.name into prog, pn from classes c join programmes p on p.id = c.programme_id where c.id = new.class_id;
  if prog is null or not _is_slot_prog(prog) then return new; end if;
  select value -> 'programmes' -> pn into r from settings where key = 'slot_rules';
  new.slot_state := 'draft';
  new.cap := coalesce(new.cap, (r ->> 'cap')::int);
  new.min_students := coalesce(new.min_students, (r ->> 'min')::int);
  return new;
end $$;
drop trigger if exists trg_a_smart_draft on class_sessions;
create trigger trg_a_smart_draft before insert on class_sessions for each row execute function trg_smart_draft();

-- Sapuan berkala (tempahan baharu yang masuk sesi lama selepas slot dibuka)
create or replace function smart_sweep() returns int language plpgsql security definer set search_path = public as $$
declare x record; n int := 0;
begin
  for x in select cs.id from class_sessions cs
            where cs.session_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date and cs.status = 'scheduled'
              and cs.slot_state in ('open', 'confirmed')
            order by cs.session_date, (cs.age_band is null), cs.age_band, cs.id
  loop n := n + smart_absorb(x.id); end loop;
  return n;
end $$;
revoke all on function smart_sweep() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('smart-sweep') where exists (select 1 from cron.job where jobname = 'smart-sweep');
  perform cron.schedule('smart-sweep', '17 * * * *', 'select smart_sweep()');
end $$;

-- Hidupkan
update settings set value = value || '{"smart": true}'::jsonb where key = 'slot_rules';
