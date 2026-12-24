-- v163: maklumkan ibu bapa bila pelajar slot tetap ditempah automatik semasa slot dibuka
create or replace function public._notify_fixed_booked(p_student uuid, p_session uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(current_setting('mx.fix_quiet', true), '') = '1' then return; end if;
  if not public._remind_once('fix-booked:' || p_session || ':' || p_student) then return; end if;
  perform public._notify_guardian(p_student, 'Slot tetap ditempah ✅',
    coalesce((select full_name from public.students where id = p_student), '') || ' sudah ditempah automatik: ' || public.slot_label(p_session)
    || '. Tidak dapat hadir? Batal sekurang-kurangnya 48 jam sebelum di Jadual supaya sesi tidak ditolak.', 'jadual');
end $$;

do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.reserve_fixed_slot_on_open()'::regprocedure);
  if position('_notify_fixed_booked' in d) = 0 then
    d := replace(d, 'get diagnostics inserted = row_count;',
      'get diagnostics inserted = row_count;
        if inserted > 0 then perform public._notify_fixed_booked(student_rec.id, new.id); end if;');
    execute d;
  end if;

  d := pg_get_functiondef('public.smart_reserve_fixed(uuid)'::regprocedure);
  if position('_notify_fixed_booked' in d) = 0 then
    d := replace(d, 'values (s.id, st.id, ''booked'', pkg, true, ''Jadual tetap → slot (smart scheduling)'');',
      'values (s.id, st.id, ''booked'', pkg, true, ''Jadual tetap → slot (smart scheduling)'');
    perform public._notify_fixed_booked(st.id, s.id);');
    execute d;
  end if;

  d := pg_get_functiondef('public.reserve_fixed_for_student(uuid, uuid)'::regprocedure);
  if position('mx.fix_quiet' in d) = 0 then
    d := replace(d, E'begin\n  for s in select cs.id, cs.session_date', E'begin\n  perform set_config(''mx.fix_quiet'', ''1'', true);\n  for s in select cs.id, cs.session_date');
    d := replace(d, E'  return n;\nend', E'  perform set_config(''mx.fix_quiet'', '''', true);\n  return n;\nend');
    execute d;
  end if;
end $mig$;
