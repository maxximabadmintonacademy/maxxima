-- v135: Polisi "bayar dulu" untuk jadual tetap.
-- Slot dibuka → anak tetap ditempah hanya jika pakej aktif & berbaki (reserve_fixed_slot_on_open).
-- Anak yang belum bayar: ibu bapa dimaklumkan; bila bayaran disahkan (pakej jadi aktif) → ditempah automatik ke slot yang masih dibuka & ada tempat.

-- Tempah slot tetap yang masih dibuka untuk seorang pelajar (dipanggil bila pakej jadi aktif)
create or replace function public.reserve_fixed_for_student(p_student uuid, p_prog uuid) returns int
language plpgsql security definer set search_path to 'public' as $$
declare s record; pk uuid; n int := 0; lbl text := '';
begin
  for s in select cs.id, cs.session_date from public.class_sessions cs join public.classes c on c.id = cs.class_id
            join public.class_enrolments e on e.class_id = c.id and e.student_id = p_student
           where c.programme_id = p_prog and cs.fixed_roster and cs.slot_state = 'open' and cs.status = 'scheduled'
             and now() < public._slot_close_at(cs.id)
             and not exists (select 1 from public.attendance a where a.session_id = cs.id and a.student_id = p_student)
           order by cs.session_date loop
    continue when public.session_seats(s.id) <= 0;
    pk := public.slot_pkg(p_student, p_prog, s.session_date);
    exit when pk is null;
    insert into public.attendance (session_id, student_id, status, student_package_id, fixed_slot_booking, note)
    values (s.id, p_student, 'booked', pk, true, 'Slot tetap — selepas bayaran')
    on conflict (session_id, student_id) do nothing;
    if found then n := n + 1; lbl := lbl || case when lbl = '' then '' else ', ' end || to_char(s.session_date, 'DD/MM'); end if;
  end loop;
  if n > 0 then
    perform public._notify_guardian(p_student, 'Slot tetap ditempah ✅',
      coalesce((select full_name from public.students where id = p_student), '') || ' sudah ditempah untuk slot tetap: ' || lbl || '. Terima kasih atas bayaran.', 'jadual');
  end if;
  return n;
end $$;
revoke execute on function public.reserve_fixed_for_student(uuid, uuid) from public, anon, authenticated;

create or replace function public.trg_pkg_paid_reserve() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'active' and new.schedule_mode is distinct from 'flexible'
     and (tg_op = 'INSERT' or old.status is distinct from 'active' or new.sessions_total > old.sessions_total) then
    perform public.reserve_fixed_for_student(new.student_id, new.programme_id);
  end if;
  return null;
end $$;
drop trigger if exists trg_pkg_paid_reserve on public.student_packages;
create trigger trg_pkg_paid_reserve after insert or update of status, sessions_total on public.student_packages
  for each row execute function public.trg_pkg_paid_reserve();

-- Slot dibuka: anak tetap yang TIDAK ditempah (belum bayar / baki habis) → ibu bapa & admin dimaklumkan
create or replace function public.trg_fixed_unpaid_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare r record; k int := 0; lbl text;
begin
  if not (new.fixed_roster and new.slot_state = 'open' and old.slot_state is distinct from 'open') then return null; end if;
  lbl := public.slot_label(new.id);
  for r in select st.id, st.full_name from public.class_enrolments e join public.students st on st.id = e.student_id
            where e.class_id = new.class_id and st.status = 'active' and st.archived_at is null
              and not exists (select 1 from public.attendance a where a.session_id = new.id and a.student_id = st.id) loop
    if public._remind_once('unpaid:' || new.id || ':' || r.id) then
      perform public._notify_guardian(r.id, 'Slot tetap belum ditempah — bayar dahulu',
        r.full_name || ' · ' || lbl || '. Pakej belum dibayar atau baki sudah habis. Buat bayaran di Yuran — anak akan ditempah automatik jika tempat masih ada.', 'yuran');
      k := k + 1;
    end if;
  end loop;
  if k > 0 then
    perform public.notify_admins('payment', k || ' pelajar tetap tidak ditempah (belum bayar)', lbl || ' · Ibu bapa sudah dimaklumkan.', 'slot');
  end if;
  return null;
end $$;
drop trigger if exists trg_fixed_unpaid_notify on public.class_sessions;
create trigger trg_fixed_unpaid_notify after update of slot_state on public.class_sessions
  for each row execute function public.trg_fixed_unpaid_notify();

-- Kad slot ibu bapa: status 'unpaid' untuk anak tetap yang belum ditempah
do $$ declare d text; begin
  select pg_get_functiondef('public.parent_slots(date,date)'::regprocedure) into d;
  if position('''unpaid''' in d) = 0 then
    d := replace(d, '(select ''enrolled'' from public.class_enrolments ce where not s.fixed_roster and ce.class_id = s.class_id and ce.student_id = m limit 1),',
      '(select ''enrolled'' from public.class_enrolments ce where not s.fixed_roster and ce.class_id = s.class_id and ce.student_id = m limit 1),
                    (select ''unpaid'' from public.class_enrolments ce where s.fixed_roster and ce.class_id = s.class_id and ce.student_id = m limit 1),');
    execute d;
  end if;
end $$;

-- Senarai slot admin: pelajar tetap yang belum ditempah kerana belum bayar
do $$ declare d text; begin
  select pg_get_functiondef('public.admin_slot_list(date,date)'::regprocedure) into d;
  if position('''unpaid''' in d) = 0 then
    d := replace(d, '''ask'', (select to_jsonb(a) from public.slot_asks a where a.session_id = s.id),',
      '''unpaid'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', k.id, ''name'', k.full_name) order by k.full_name), ''[]'') from public.class_enrolments e join public.students k on k.id = e.student_id
                     where s.fixed_roster and e.class_id = s.class_id and k.status = ''active'' and k.archived_at is null
                       and not exists (select 1 from public.attendance a where a.session_id = s.id and a.student_id = k.id)),
      ''ask'', (select to_jsonb(a) from public.slot_asks a where a.session_id = s.id),');
    execute d;
  end if;
end $$;
