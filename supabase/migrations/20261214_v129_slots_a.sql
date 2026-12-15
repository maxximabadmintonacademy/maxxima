-- v129 A: Asas slot — kumpulan umur, had & minimum, status slot, senarai menunggu sesi, ketersediaan coach ikut tarikh,
-- laporan sesi, permintaan sambungan. (Tiada data pelajar; selamat untuk repo awam.)

-- ---------- Lajur baharu ----------
alter table public.classes
  add column if not exists age_band text,
  add column if not exists min_students int,
  add column if not exists slot_note text;
alter table public.class_sessions
  add column if not exists slot_state text,
  add column if not exists age_band text,
  add column if not exists cap int,
  add column if not exists min_students int,
  add column if not exists slot_note text,
  add column if not exists slot_kind text not null default 'group',
  add column if not exists parent_session_id uuid references public.class_sessions(id) on delete set null,
  add column if not exists opened_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists court_at timestamptz,
  add column if not exists last_call_at timestamptz;
do $$ begin
  alter table public.class_sessions add constraint class_sessions_slot_state_chk check (slot_state is null or slot_state in ('draft','open','closed','confirmed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.class_sessions add constraint class_sessions_slot_kind_chk check (slot_kind in ('group','personal_open'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.class_sessions add constraint class_sessions_age_band_chk check (age_band is null or age_band in ('5-8','9-12','13-17','adult'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.classes add constraint classes_age_band_chk check (age_band is null or age_band in ('5-8','9-12','13-17','adult'));
exception when duplicate_object then null; end $$;
create index if not exists class_sessions_slot_idx on public.class_sessions (slot_state, session_date) where slot_state is not null;

alter table public.students add column if not exists avatar_thumb text;   -- gambar kecil awam (nama rawak) untuk kad slot

-- permintaan "mohon slot" dari ibu bapa
alter table public.booking_requests drop constraint if exists booking_action_chk;
alter table public.booking_requests add constraint booking_action_chk check (action = any (array['book','reschedule','cancel','emergency','request','join']));

-- ---------- Peraturan slot (boleh diubah di Tetapan) ----------
insert into public.settings(key, value) values ('slot_rules', jsonb_build_object(
  'enabled', true,
  'programmes', jsonb_build_object(
    'Foundation', jsonb_build_object('cap', 6, 'max', 6, 'min', 4),
    'Performance', jsonb_build_object('cap', 4, 'max', 5, 'min', 4),
    'Elite', jsonb_build_object('cap', 3, 'max', 4, 'min', 3)),
  'default', jsonb_build_object('cap', 6, 'max', 6, 'min', 1),
  'close_hours', 48, 'last_call_hours', 72, 'open_weeks', 3, 'ask_hours', 12, 'auto_last_call', false, 'report_hours', 24))
on conflict (key) do nothing;
update public.settings set value = '[{"code":"U8","min":4,"max":8,"label":"5–8"},{"code":"U12","min":9,"max":12,"label":"9–12"},{"code":"U17","min":13,"max":17,"label":"13–17"},{"code":"Dewasa","min":18,"max":99,"label":"Dewasa"}]'::jsonb
 where key = 'age_groups';

-- ---------- Senarai menunggu ikut sesi ----------
create table if not exists public.slot_waitlist (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting','promoted','left','expired')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  promoted_at timestamptz,
  unique (session_id, student_id)
);
alter table public.slot_waitlist enable row level security;
drop policy if exists slot_wait_admin on public.slot_waitlist;
create policy slot_wait_admin on public.slot_waitlist for all using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists slot_wait_parent on public.slot_waitlist;
create policy slot_wait_parent on public.slot_waitlist for select using (student_id in (select public.parent_student_ids()));
drop policy if exists slot_wait_coach on public.slot_waitlist;
create policy slot_wait_coach on public.slot_waitlist for select using ((select public.my_role()) = 'coach' and session_id in (select public.coach_all_session_ids()));

-- ---------- Ketersediaan coach ikut tarikh (cuti / masa tambahan) ----------
create table if not exists public.staff_avail_dates (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  on_date date not null,
  kind text not null check (kind in ('off','extra')),
  from_time time, to_time time,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists staff_avail_dates_idx on public.staff_avail_dates (staff_id, on_date);
alter table public.staff_avail_dates enable row level security;
drop policy if exists sad_admin on public.staff_avail_dates;
create policy sad_admin on public.staff_avail_dates for all using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists sad_own on public.staff_avail_dates;
create policy sad_own on public.staff_avail_dates for all using (staff_id = (select public.my_staff_id())) with check (staff_id = (select public.my_staff_id()));

-- ---------- Permintaan sesi sambungan (tinggal 1 tempat → tanya coach) ----------
create table if not exists public.slot_asks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  coach_id uuid references public.staff(id) on delete set null,
  start_time time not null, end_time time not null,
  status text not null default 'asked' check (status in ('asked','accepted','declined','opened','dismissed')),
  note text,
  new_session_id uuid references public.class_sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (session_id)
);
alter table public.slot_asks enable row level security;
drop policy if exists slot_asks_admin on public.slot_asks;
create policy slot_asks_admin on public.slot_asks for all using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists slot_asks_coach on public.slot_asks;
create policy slot_asks_coach on public.slot_asks for select using (coach_id = (select public.my_staff_id()));

-- ---------- Laporan selepas sesi ----------
create table if not exists public.session_reports (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.class_sessions(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  focus text,
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.session_notes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  note text,
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);
alter table public.session_reports enable row level security;
alter table public.session_notes enable row level security;
drop policy if exists sr_admin on public.session_reports;
create policy sr_admin on public.session_reports for all using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists sr_coach on public.session_reports;
create policy sr_coach on public.session_reports for all using ((select public.my_role()) = 'coach' and session_id in (select public.coach_all_session_ids()))
  with check ((select public.my_role()) = 'coach' and session_id in (select public.coach_all_session_ids()));
drop policy if exists sr_parent on public.session_reports;
create policy sr_parent on public.session_reports for select using (session_id in (select a.session_id from public.attendance a where a.student_id in (select public.parent_student_ids())));
drop policy if exists sn_admin on public.session_notes;
create policy sn_admin on public.session_notes for all using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists sn_coach on public.session_notes;
create policy sn_coach on public.session_notes for all using ((select public.my_role()) = 'coach' and session_id in (select public.coach_all_session_ids()))
  with check ((select public.my_role()) = 'coach' and session_id in (select public.coach_all_session_ids()));
drop policy if exists sn_parent on public.session_notes;
create policy sn_parent on public.session_notes for select using (student_id in (select public.parent_student_ids()));

-- ---------- Fungsi bantuan ----------
create or replace function public.slot_rule(p_prog uuid, p_key text) returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    ((select value from public.settings where key = 'slot_rules') -> 'programmes' -> (select name from public.programmes where id = p_prog) ->> p_key)::int,
    ((select value from public.settings where key = 'slot_rules') -> 'default' ->> p_key)::int)
$$;
create or replace function public.slot_setting(p_key text, p_default int) returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce(((select value from public.settings where key = 'slot_rules') ->> p_key)::int, p_default)
$$;
-- Kapasiti & minimum berkesan sesi
create or replace function public.slot_cap(p_session uuid) returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce(s.cap, c.capacity) from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session
$$;
create or replace function public.slot_min(p_session uuid) returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce(s.min_students, c.min_students, public.slot_rule(c.programme_id, 'min'), 1) from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session
$$;
-- Bilangan pelajar dijangka (tetap + tempahan) — sama logik dengan expected_students
create or replace function public.slot_count(p_session uuid) returns int
language sql stable security definer set search_path to 'public' as $$
  select count(*)::int from public.expected_students((select class_id from public.class_sessions where id = p_session), p_session)
$$;
-- Tempat kosong ikut kapasiti sesi (cap) jika ditetapkan
create or replace function public.session_seats(p_session uuid) returns integer
language sql stable security definer set search_path to 'public' as $$
  select coalesce(s.cap, c.capacity)
    - (select count(*) from public.class_enrolments e join public.students st on st.id = e.student_id
        where e.class_id = c.id and st.status = 'active'
          and not exists (select 1 from public.attendance x where x.session_id = s.id and x.student_id = e.student_id
                          and x.status in ('excused','cancelled','late_cancel','absent')))
    - (select count(*) from public.attendance a where a.session_id = s.id and a.status in ('booked','present','late')
          and not exists (select 1 from public.class_enrolments e2 where e2.class_id = c.id and e2.student_id = a.student_id))
  from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session
$$;
-- Umur pada tarikh
create or replace function public.age_on(p_birth date, p_on date) returns int
language sql immutable as $$ select case when p_birth is null then null else extract(year from age(p_on, p_birth))::int end $$;
-- Semakan umur: 'ok' | 'ask' | 'no'
create or replace function public.slot_age_check(p_student uuid, p_session uuid) returns text
language plpgsql stable security definer set search_path to 'public' as $$
declare b text; a int; lo int; hi int;
begin
  select coalesce(s.age_band, c.age_band) into b from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session;
  if b is null then return 'ok'; end if;
  select public.age_on(st.birth_date, s.session_date) into a from public.students st, public.class_sessions s where st.id = p_student and s.id = p_session;
  if a is null then return 'ask'; end if;
  lo := case b when '5-8' then 5 when '9-12' then 9 when '13-17' then 13 else 18 end;
  hi := case b when '5-8' then 8 when '9-12' then 12 when '13-17' then 17 else 120 end;
  if a between lo and hi then return 'ok'; end if;
  if a >= 18 then return case when b = '13-17' then 'ask' else 'no' end; end if;      -- dewasa: tidak dalam kumpulan bawah 13
  if b = 'adult' then return case when a >= 16 then 'ask' else 'no' end; end if;
  if a between lo - 2 and hi + 2 then return 'ask'; end if;
  return 'no';
end $$;
-- Pakej aktif yang masih ada baki untuk tempahan program ini
create or replace function public.slot_pkg(p_student uuid, p_prog uuid, p_date date) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select sp.id from public.student_packages sp
   where sp.student_id = p_student and sp.status = 'active' and sp.programme_id = p_prog
     and (sp.expires_on is null or sp.expires_on >= p_date)
     and sp.sessions_total - sp.sessions_used > (select count(*) from public.attendance a where a.student_package_id = sp.id and a.status = 'booked')
   order by sp.expires_on nulls last, sp.created_at limit 1
$$;
create or replace function public.slot_label(p_session uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select public._sess_label(s.class_id, s.session_date, s.start_time) from public.class_sessions s where s.id = p_session
$$;
create or replace function public.slot_start(p_session uuid) returns timestamptz
language sql stable security definer set search_path to 'public' as $$
  select ((s.session_date + coalesce(s.start_time, c.start_time))::timestamp at time zone 'Asia/Kuala_Lumpur') from public.class_sessions s join public.classes c on c.id = s.class_id where s.id = p_session
$$;
