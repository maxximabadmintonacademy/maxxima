-- v164: Agen tempahan — peringatan mingguan kepada ibu bapa yang belum tempah slot (Isnin & Rabu 9 pagi)
create or replace function public.booking_agent_targets()
returns table(student_id uuid, guardian_id uuid, student text, slots text, n_slots int, left_n numeric)
language sql stable security definer set search_path to 'public' as $$
  with kids as (
    select st.id, st.guardian_id, st.full_name,
           sum(sp.sessions_total - coalesce(sp.sessions_used,0)) left_n,
           array_agg(distinct sp.programme_id) progs
      from public.students st join public.student_packages sp on sp.student_id = st.id
     where st.status = 'active' and st.archived_at is null and st.guardian_id is not null
       and sp.status = 'active' and sp.sessions_total - coalesce(sp.sessions_used,0) > 0
       and (sp.expires_on is null or sp.expires_on >= current_date)
       and public._is_slot_prog(sp.programme_id)
       and not exists (select 1 from public.attendance a where a.student_id = st.id
                        and a.session_date between current_date and current_date + 6 and a.status in ('booked','present','late'))
     group by st.id, st.guardian_id, st.full_name),
  opts as (
    select k.id kid, cs.id sid, cs.session_date, coalesce(cs.start_time, c.start_time) t
      from kids k
      join public.class_sessions cs on cs.session_date between current_date and current_date + 6
      join public.classes c on c.id = cs.class_id
     where cs.slot_state = 'open' and cs.status = 'scheduled' and c.programme_id = any(k.progs)
       and now() < public._slot_close_at(cs.id) and public.session_seats(cs.id) > 0
       and k.id in (select public._slot_audience(c.programme_id, coalesce(cs.venue_id, c.venue_id)))
       and public.slot_age_check(k.id, cs.id) <> 'no')
  select k.id, k.guardian_id, k.full_name,
         string_agg(public.slot_label(o.sid), ' · ' order by o.session_date, o.t) filter (where o.rn <= 3),
         count(*)::int, k.left_n
    from kids k join (select *, row_number() over (partition by kid order by session_date, t) rn from opts) o on o.kid = k.id
   group by k.id, k.guardian_id, k.full_name, k.left_n
$$;

create or replace function public.run_booking_agent(p_force boolean default false)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare cfg jsonb; r record; n int := 0; loc timestamp := now() at time zone 'Asia/Kuala_Lumpur';
  tag text := to_char(loc, 'IYYY-IW') || ':' || extract(isodow from loc)::int;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Hanya admin.'; end if;
  select coalesce(value->'agent', '{}'::jsonb) into cfg from public.settings where key = 'slot_rules';
  if not p_force then
    if not coalesce((cfg->>'enabled')::boolean, false) then return 0; end if;
    if not (coalesce(cfg->'days', '[1,3]'::jsonb) @> to_jsonb(extract(isodow from loc)::int)) then return 0; end if;
    if extract(hour from loc)::int <> coalesce((cfg->>'hour')::int, 9) then return 0; end if;
  end if;
  for r in select * from public.booking_agent_targets() loop
    if public._remind_once('book-agent:' || r.student_id || ':' || tag) then
      perform public.notify(r.guardian_id, 'booking', 'Tempah slot minggu ini 🏸',
        r.student || ' belum ada tempahan minggu ini. Slot masih ada: ' || r.slots
        || case when r.n_slots > 3 then ' (+' || (r.n_slots - 3) || ' lagi)' else '' end
        || '. Baki pakej ' || trim(to_char(r.left_n, 'FM999')) || ' sesi. Tekan untuk tempah sebelum tutup.', 'tempah');
      n := n + 1;
    end if;
  end loop;
  if n > 0 then perform public.notify_admins('class', '🤖 Agen tempahan', n || ' ibu bapa diingatkan untuk tempah slot minggu ini.', 'slot'); end if;
  return n;
end $$;

create or replace function public.run_frequent_jobs()
returns integer language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Hanya admin.'; end if;
  return public.run_session_reminders() + public.run_assignment_expiry() + public.run_checkin_alerts() + public.run_attendance_nags() + public.run_slot_jobs() + public.run_booking_agent(false);
end $$;

revoke execute on function public.booking_agent_targets() from public, anon;
revoke execute on function public.run_booking_agent(boolean) from public, anon;
grant execute on function public.booking_agent_targets() to authenticated;
grant execute on function public.run_booking_agent(boolean) to authenticated;

-- Hidupkan agen (Isnin & Rabu, 9 pagi) + panggilan terakhir automatik
update public.settings set value = value || jsonb_build_object('agent', jsonb_build_object('enabled', true, 'days', '[1,3]'::jsonb, 'hour', 9), 'auto_last_call', true)
 where key = 'slot_rules';
