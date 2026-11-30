-- Borang trial: benarkan pilih slot sekitar tarikh pilihan ibu bapa (bukan hanya 3 minggu dari hari ini).
-- Tetingkap 21 hari bermula 7 hari sebelum tarikh pilihan, maksimum 120 hari ke hadapan.
drop function if exists public.shared_trial_slots(uuid, date, text);
create or replace function public.shared_trial_slots(p_venue uuid, p_birth date, p_level text, p_from date default null)
 returns jsonb language sql stable security definer set search_path to '' as $function$
  with clock as (select timezone('Asia/Kuala_Lumpur', now()) as local_now),
  days as (
    select (st.start_d + i)::date as d, local_now
    from clock
    cross join lateral (select greatest(local_now::date + 1, least(coalesce(p_from - 7, local_now::date + 1), local_now::date + 120)) as start_d) st
    cross join generate_series(0,20) i
  ),
  groups as (
    select coalesce(
      (select value::jsonb from public.settings where key='age_groups' and jsonb_typeof(value::jsonb)='array'
        and value::jsonb <> '[]'::jsonb),
      '[{"code":"U8","min":0,"max":8},{"code":"U12","min":9,"max":12},{"code":"U17","min":13,"max":17},{"code":"Dewasa","min":18,"max":99}]'::jsonb
    ) as arr
  ),
  eligible as (
    select c.id as class_id, d.d as date, p.name as programme, p.id as programme_id, v.name as venue,
      coalesce(s.start_time,c.start_time) as start_at, coalesce(s.end_time,c.end_time) as end_at
    from public.classes c
    join public.programmes p on p.id=c.programme_id and p.active and p.kind='group'
    cross join days d cross join groups g
    left join public.class_sessions s on s.class_id=c.id and s.session_date=d.d
    join public.venues v on v.id=coalesce(s.venue_id,c.venue_id) and v.active and v.id=p_venue
    cross join lateral (select extract(year from age(d.d,p_birth))::int as years) a
    where c.active and (c.weekday=extract(dow from d.d) or s.status='scheduled')
      and (s.id is null or s.status='scheduled')
      and d.d + coalesce(s.start_time,c.start_time) > d.local_now
      and p_birth <= d.local_now::date and a.years between 3 and 99
      and p_level in ('new','rally','match','unsure')
      and (
        (a.years >= 18 and lower(trim(p.name)) ~ '^adult( |$)') or
        (a.years < 18 and case p_level
          when 'new' then lower(trim(p.name)) ~ '^(foundation|beginner)( |$)'
          when 'unsure' then lower(trim(p.name)) ~ '^(foundation|beginner)( |$)'
          when 'rally' then lower(trim(p.name)) ~ '^(foundation|beginner|performance|intermediate|competitive)( |$)'
          when 'match' then lower(trim(p.name)) ~ '^(performance|intermediate|elite|competitive)( |$)'
          else false end)
      )
      and (coalesce(cardinality(c.categories),0)=0 or exists (
        select 1 from jsonb_array_elements(g.arr) ag
        where ag->>'code'=any(c.categories) and a.years between (ag->>'min')::int and (ag->>'max')::int
      ))
      and c.capacity > (
        select count(distinct learner_id) from (
          select e.student_id as learner_id from public.class_enrolments e
          join public.students st on st.id=e.student_id
          where e.class_id=c.id and st.status='active'
          union
          select att.student_id from public.attendance att where att.session_id=s.id
        ) learners
      ) + (
        select count(*) from public.trials tr where tr.class_id=c.id and tr.trial_date=d.d and tr.status in ('requested','scheduled')
      )
  )
  select coalesce(jsonb_agg(jsonb_build_object('class_id', class_id, 'date', date, 'start', to_char(start_at,'HH24:MI'),
    'end', to_char(end_at,'HH24:MI'), 'programme', programme, 'programme_id', programme_id, 'venue', venue)
    order by date, start_at, programme, class_id), '[]'::jsonb) from eligible;
$function$;
grant execute on function public.shared_trial_slots(uuid, date, text, date) to anon, authenticated, service_role;

-- Tempahan: sahkan slot dalam tetingkap sekitar tarikh slot yang dipilih
do $$
declare d text := pg_get_functiondef('public.shared_trial_book(jsonb)'::regprocedure);
begin
  if position('public.shared_trial_slots(venue,birth,level)' in d) = 0 then raise exception 'shared_trial_book: corak tidak dijumpai'; end if;
  execute replace(d, 'public.shared_trial_slots(venue,birth,level)', 'public.shared_trial_slots(venue,birth,level,day)');
end $$;
