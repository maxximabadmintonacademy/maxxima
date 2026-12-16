-- Forward-only migration; no data backfill. Existing live sessions and attendance
-- retain their prior behaviour. New weekly group openings use dated reservations.
begin;

alter table public.class_sessions add column if not exists fixed_roster boolean not null default false;
alter table public.attendance add column if not exists fixed_slot_booking boolean not null default false;

create or replace function public.expected_students(p_class uuid, p_session uuid)
returns table(student_id uuid)
language sql stable security definer set search_path = '' as $$
  select e.student_id from public.class_enrolments e join public.students s on s.id = e.student_id
   where e.class_id = p_class and s.status = 'active' and s.archived_at is null
     and not exists (select 1 from public.class_sessions s2 where s2.id = p_session and (s2.fixed_roster or s2.slot_state = 'draft'))
     and not exists (select 1 from public.attendance a where a.session_id = p_session and a.student_id = e.student_id and a.status in ('excused','late_cancel'))
  union
  select a.student_id from public.attendance a where a.session_id = p_session and a.status in ('booked','present','late')
$$;

create or replace function public.session_seats(p_session uuid)
returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(s.cap, c.capacity) -
    case when s.fixed_roster or s.slot_state = 'draft' then
        (select count(*) from public.attendance a where a.session_id = s.id and a.status in ('booked','present','late'))
    else
        (select count(*) from public.class_enrolments e join public.students st on st.id = e.student_id
         where e.class_id = c.id and st.status = 'active'
         and not exists (select 1 from public.attendance x where x.session_id = s.id and x.student_id = e.student_id
                         and x.status in ('excused','cancelled','late_cancel','absent')))
        + (select count(*) from public.attendance a where a.session_id = s.id and a.status in ('booked','present','late')
           and not exists (select 1 from public.class_enrolments e2 where e2.class_id = c.id and e2.student_id = a.student_id))
    end
  from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session
$$;

-- Only existing weekly assignments on the exact class template are eligible.
-- Use a row lock on the package and recheck its balance in a separate statement.
create or replace function public.reserve_fixed_slot_on_open()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg record;
  student_rec record;
  pkg uuid;
  reserved integer;
  free_seats integer;
  inserted int;
begin
  if new.slot_state is distinct from 'open' or old.slot_state is not distinct from 'open'
     or old.fixed_roster or new.status is distinct from 'scheduled'
     or new.opened_at is null or old.opened_at is not null then return new; end if;

  select c.id, c.weekday, c.programme_id, c.start_time, c.end_time, c.capacity
    into cfg from public.classes c join public.programmes p on p.id = c.programme_id
   where c.id = new.class_id and c.active and p.kind = 'group';
  if not found or extract(dow from new.session_date)::int <> cfg.weekday then return new; end if;
  if ((new.session_date + coalesce(new.start_time, cfg.start_time)) at time zone 'Asia/Kuala_Lumpur') <= now() then return new; end if;

  new.fixed_roster := true;
  free_seats := coalesce(new.cap, cfg.capacity, 0) - (select count(*) from public.attendance a
    where a.session_id = new.id and a.status in ('booked','present','late'));

  for student_rec in
    select st.id from public.class_enrolments e join public.students st on st.id = e.student_id
     where e.class_id = cfg.id and st.status = 'active' and st.archived_at is null and st.merged_into is null
       and not exists (select 1 from public.attendance a where a.session_id = new.id and a.student_id = st.id)
     order by st.id
  loop
    exit when free_seats <= 0;
    -- Share the same per-student row lock as existing slot booking/promotion.
    perform 1 from public.students where id = student_rec.id for no key update;
    pkg := null;
    for pkg in
      select sp.id from public.student_packages sp
       where sp.student_id = student_rec.id and sp.programme_id = cfg.programme_id
         and sp.status = 'active' and sp.schedule_mode is distinct from 'flexible'
         and coalesce(sp.unit, 'sesi') <> 'jam'
         and (sp.starts_on is null or sp.starts_on <= new.session_date)
         and (sp.expires_on is null or sp.expires_on >= new.session_date)
         and sp.sessions_total > sp.sessions_used
       order by sp.expires_on nulls last, sp.created_at, sp.id
       for no key update
    loop
      select count(*) into reserved from public.attendance a where a.student_package_id = pkg and a.status = 'booked';
      if exists (select 1 from public.student_packages sp where sp.id = pkg and sp.sessions_total - sp.sessions_used > reserved) then
        insert into public.attendance(session_id, student_id, status, student_package_id, fixed_slot_booking)
        values (new.id, student_rec.id, 'booked', pkg, true)
        on conflict (session_id, student_id) do nothing;
        get diagnostics inserted = row_count;
        free_seats := free_seats - inserted;
        exit;
      end if;
    end loop;
  end loop;
  return new;
end $$;

revoke all on function public.reserve_fixed_slot_on_open() from public, anon, authenticated;
drop trigger if exists trg_fixed_slot_open on public.class_sessions;
create trigger trg_fixed_slot_open before update of slot_state on public.class_sessions
for each row execute function public.reserve_fixed_slot_on_open();

-- Coach may mark attendance but only Admin may open slots or set reservation metadata.
create or replace function public.guard_fixed_slot_metadata()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_admin() then return new; end if;
  if tg_table_name = 'class_sessions' then
    if tg_op = 'INSERT' then
      if new.fixed_roster or new.slot_state = 'open' then raise exception 'Hanya admin boleh membuka slot'; end if;
    elsif new.fixed_roster is distinct from old.fixed_roster or
      (new.slot_state = 'open' and old.slot_state is distinct from 'open') then
      raise exception 'Hanya admin boleh membuka slot';
    end if;
  elsif tg_op = 'INSERT' then
    if new.fixed_slot_booking then raise exception 'Tempahan tetap ditetapkan secara automatik'; end if;
  elsif new.fixed_slot_booking is distinct from old.fixed_slot_booking then
    raise exception 'Tempahan tetap ditetapkan secara automatik';
  end if;
  return new;
end $$;
revoke all on function public.guard_fixed_slot_metadata() from public, anon, authenticated;
drop trigger if exists trg_aa_fixed_metadata on public.class_sessions;
create trigger trg_aa_fixed_metadata before insert or update on public.class_sessions
for each row execute function public.guard_fixed_slot_metadata();
drop trigger if exists trg_aa_fixed_metadata on public.attendance;
create trigger trg_aa_fixed_metadata before insert or update on public.attendance
for each row execute function public.guard_fixed_slot_metadata();

-- A dated reservation is not consumption: defer the existing finance workflow
-- until the coach/admin records a status that actually consumes a session.
create or replace function public.attendance_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.fixed_slot_booking and new.status = 'booked' then return null; end if;
  if tg_op in ('UPDATE','DELETE') and old.student_package_id is not null then
    perform public.recount_package(old.student_package_id);
  end if;
  if tg_op in ('INSERT','UPDATE') and new.student_package_id is not null then
    perform public.recount_package(new.student_package_id);
    if not (new.fixed_slot_booking and not public.att_consumes(new.status)) then
      perform public.maybe_renew(new.student_package_id);
    end if;
  end if;
  return null;
end $$;

-- Serialize reservations against the same learner without changing the
-- existing manual booking/waitlist policy or payment flow.
create or replace function public.slot_pkg(p_student uuid, p_prog uuid, p_date date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare pk uuid;
begin
  perform 1 from public.students where id = p_student for no key update;
  select sp.id into pk from public.student_packages sp
   where sp.student_id = p_student and sp.status = 'active' and sp.programme_id = p_prog
     and (sp.expires_on is null or sp.expires_on >= p_date)
     and sp.sessions_total - sp.sessions_used > (select count(*) from public.attendance a where a.student_package_id = sp.id and a.status = 'booked')
   order by sp.expires_on nulls last, sp.created_at, sp.id limit 1;
  return pk;
end $$;
revoke execute on function public.slot_pkg(uuid, uuid, date) from public, anon, authenticated;

-- Amend narrow predicates in existing deployed RPCs; fail the migration
-- atomically if the upstream definitions have changed unexpectedly.
do $migration$
declare src text; patched text;
begin
  select pg_get_functiondef('public.admin_slot_set(uuid[],text,boolean)'::regprocedure) into src;
  patched := replace(src,
    ' sudah dibuka. Tempah awal — tempahan tutup ',
    ' sudah dibuka. Slot tetap: semak Jadual. Slot fleksibel: tempah sebelum had ');
  if src = patched then raise exception 'Unexpected admin_slot_set notification'; end if;
  execute patched;

  select pg_get_functiondef('public.slot_book(uuid,uuid,text)'::regprocedure) into src;
  patched := replace(src, 'or exists (select 1 from public.class_enrolments where class_id = s.class_id and student_id = p_student)',
                          'or (not s.fixed_roster and exists (select 1 from public.class_enrolments where class_id = s.class_id and student_id = p_student))');
  if src = patched then raise exception 'Unexpected slot_book definition'; end if;
  execute patched;

  select pg_get_functiondef('public.parent_slots(date,date)'::regprocedure) into src;
  patched := replace(src, 'where ce.class_id = s.class_id and ce.student_id = m limit 1',
                           'where not s.fixed_roster and ce.class_id = s.class_id and ce.student_id = m limit 1');
  if src = patched then raise exception 'Unexpected parent_slots enrolment predicate'; end if;
  src := patched;
  patched := regexp_replace(src, '''kids'', \(select coalesce\(jsonb_agg\(jsonb_build_object\(''i''.*?\),[[:space:]]*''mine'',', '''kids'', ''[]''::jsonb, ''mine'',', 's');
  if src = patched then raise exception 'Unexpected parent_slots privacy payload'; end if;
  execute patched;

  select pg_get_functiondef('public.parent_set_mode(uuid,text,uuid,uuid[])'::regprocedure) into src;
  patched := replace(src, 'where s.status = ''scheduled'' and s.slot_state is not null and s.session_date >=',
                           'where s.status = ''scheduled'' and not s.fixed_roster and s.slot_state in (''open'',''closed'',''confirmed'') and s.session_date >=');
  if src = patched then raise exception 'Unexpected parent_set_mode definition'; end if;
  execute patched;
  select pg_get_functiondef('public.parent_session_change(uuid,uuid,date,text,uuid,date,text,text,text)'::regprocedure) into src;
  patched := replace(src, 'select p.kind into kind from public.programmes p where p.id = c.programme_id;',
    'select p.kind into kind from public.programmes p where p.id = c.programme_id;
     if kind = ''group'' and exists (
       select 1 from public.class_sessions xs where xs.class_id = p_class and xs.session_date = p_date and (xs.fixed_roster or xs.slot_state = ''draft'')
         and not exists (select 1 from public.attendance a0 where a0.session_id = xs.id and a0.student_id = p_student and a0.status = ''booked'')
     ) then raise exception ''Tiada tempahan aktif untuk sesi ini''; end if;');
  if src = patched then raise exception 'Unexpected parent_session_change source'; end if;
  src := patched;
  patched := replace(src, 'tsid := public.ensure_session(p_to_class, p_to_date);',
    'select xs.id into tsid from public.class_sessions xs where xs.class_id = p_to_class and xs.session_date = p_to_date
     and xs.status = ''scheduled'' and xs.slot_state = ''open'' for update;
     if not found or public._slot_close_at(tsid) <= now() then raise exception ''Slot ganti belum dibuka atau sudah ditutup''; end if;
     if public.slot_age_check(p_student, tsid) <> ''ok'' then raise exception ''Sila hubungi admin untuk semakan umur bagi slot ganti''; end if;');
  if src = patched then raise exception 'Unexpected parent_session_change target'; end if;
  src := patched;
  patched := regexp_replace(src, 'seats := tc.capacity - .*?;
', 'seats := public.session_seats(tsid);' || chr(10), 's');
  if src = patched then raise exception 'Unexpected parent_session_change capacity'; end if;
  src := patched;
  patched := replace(src, 'if p_action = ''cancel'' and a.id is not null and a.status = ''booked'' and not enrolled then',
    'if p_action = ''cancel'' and a.id is not null and a.status = ''booked''
      and (not enrolled or (a.fixed_slot_booking and a.note like ''Reschedule dari %'')) then');
  if src = patched then raise exception 'Unexpected parent_session_change undo condition'; end if;
  src := patched;
  patched := replace(src, 'if exists (select 1 from public.class_enrolments where class_id = br.from_class_id and student_id = p_student) then',
    'if exists (select 1 from public.class_enrolments where class_id = br.from_class_id and student_id = p_student)
        and not exists (select 1 from public.class_sessions xs where xs.class_id = br.from_class_id and xs.session_date = br.from_date and xs.fixed_roster) then');
  if src = patched then raise exception 'Unexpected parent_session_change restoration'; end if;
  src := patched;
  patched := replace(src, 'insert into public.attendance(session_id, student_id, status, note) values (tsid, p_student, ''booked'', ''Reschedule dari '' || to_char(p_date, ''DD/MM''));',
    'if a.fixed_slot_booking and not exists (
       select 1 from public.student_packages sp where sp.id = a.student_package_id and sp.student_id = p_student
         and sp.status = ''active'' and (sp.expires_on is null or sp.expires_on >= p_to_date)
     ) then raise exception ''Pakej asal tidak sah untuk tarikh ganti''; end if;
     insert into public.attendance(session_id, student_id, status, student_package_id, fixed_slot_booking, note)
     values (tsid, p_student, ''booked'', case when a.fixed_slot_booking then a.student_package_id end,
             coalesce(a.fixed_slot_booking,false), ''Reschedule dari '' || to_char(p_date, ''DD/MM''));');
  if src = patched then raise exception 'Unexpected parent_session_change booking'; end if;
  execute patched;

end
$migration$;

-- Attendance history remains intact; older client tabs cannot confirm it.
revoke execute on function public.confirm_attendance(uuid) from public, anon, authenticated;
revoke execute on function public.slot_book(uuid, uuid, text) from public, anon;
grant execute on function public.slot_book(uuid, uuid, text) to authenticated;

commit;
