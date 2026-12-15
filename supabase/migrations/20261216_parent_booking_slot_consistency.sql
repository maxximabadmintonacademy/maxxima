-- Staging first. Same RPC interface as the portal already calls; no data rewrite.
-- Return Admin's dated overrides and use the same occupancy as the booking RPC.
create or replace function public.parent_open_sessions(
  p_from date default current_date, p_days integer default 21
)
returns table (
  class_id uuid, session_date date, start_time time without time zone,
  end_time time without time zone, programme text, programme_id uuid,
  venue text, venue_id uuid, categories text[], capacity integer, booked integer
)
language sql stable security definer
set search_path = public
as $function$
  select c.id, d.day, coalesce(s.start_time,c.start_time), coalesce(s.end_time,c.end_time),
         p.name, p.id, v.name, v.id, c.categories, coalesce(s.cap,c.capacity),
         case when s.id is not null
              then greatest(coalesce(s.cap,c.capacity) - public.session_seats(s.id), 0)
              else (select count(*)::integer
                    from public.class_enrolments e
                    join public.students st on st.id=e.student_id
                    where e.class_id=c.id and st.status='active')
         end
  from public.classes c
  join public.programmes p on p.id=c.programme_id
  cross join lateral (
    select p_from + i as day
    from generate_series(0,greatest(1,least(p_days,60))) i
  ) d
  left join public.class_sessions s on s.class_id=c.id and s.session_date=d.day
  join public.venues v on v.id=coalesce(s.venue_id,c.venue_id)
  where public.my_role() is not null
    and c.active and p.kind='group' and extract(dow from d.day)::integer=c.weekday
    and (s.id is null or s.status='scheduled')
  order by 2,3;
$function$;
