-- v173: Ranking siri (mata kumulatif), penaja, galeri gambar (carian muka di peranti), permintaan buang gambar.
create table if not exists public.tn_series (
  code text primary key,
  name text not null,
  points jsonb not null default '{"1":100,"2":70,"3":50,"qf":30,"play":10}'::jsonb,
  prizes text,
  created_at timestamptz not null default now());
alter table public.tn_series enable row level security;
drop policy if exists read_all on public.tn_series; create policy read_all on public.tn_series for select using (true);
drop policy if exists admin_all on public.tn_series; create policy admin_all on public.tn_series for all using (public.is_admin()) with check (public.is_admin());
alter table public.tournaments add column if not exists series_code text references public.tn_series(code) on update cascade on delete set null;

insert into public.tn_series(code, name, prizes) values ('MBC2027', 'Maxxima Badminton Circuit 2027',
'Mata dikumpul dari setiap kejohanan bulanan (FLYTE, Golden Shuttle & seterusnya).
Juara 100 · Naib juara 70 · Separuh akhir 50 · Suku akhir 30 · Bermain 10
Hadiah akhir tahun setiap kategori: Top 1 — trofi + raket · Top 2 & 3 — medal + baucar · Top 8 — seed kejohanan seterusnya.')
on conflict (code) do nothing;
update public.tournaments set series_code = 'MBC2027' where slug in ('flyte-s1-2027', 'golden-shuttle-2027') and series_code is null;

-- Mata satu pendaftaran dalam kejohanannya
create or replace function public.tn_entry_points(p_entry uuid, p_rules jsonb) returns int language sql stable security definer set search_path to 'public' as $f$
  with e as (select id, category_id, status, pay_status from public.tournament_entries where id = p_entry),
  ko as (select m.* from public.tournament_matches m, e where m.category_id = e.category_id and coalesce(m.stage, 'ko') = 'ko'),
  mx as (select max(round_no) r from ko),
  pl as (select public.tn_place(p_entry) p)
  select case
    when (select status from e) = 'withdrawn' then 0
    when (select p from pl) = 1 then coalesce((p_rules->>'1')::int, 100)
    when (select p from pl) = 2 then coalesce((p_rules->>'2')::int, 70)
    when (select p from pl) = 3 then coalesce((p_rules->>'3')::int, 50)
    when exists (select 1 from ko, mx where ko.round_no = mx.r - 2 and mx.r > 2 and ko.status in ('done','walkover') and p_entry in (ko.entry_a, ko.entry_b) and ko.winner <> p_entry
                 and ko.entry_a is not null and ko.entry_b is not null) then coalesce((p_rules->>'qf')::int, 30)
    when exists (select 1 from ko where ko.status = 'done' and p_entry in (ko.entry_a, ko.entry_b)) then coalesce((p_rules->>'play')::int, 10)
    else 0 end
$f$;

-- Ranking awam: setiap kategori (ikut nama kategori), setiap pemain (nama dinormalkan; beregu: setiap pemain dapat mata)
create or replace function public.public_tn_ranking(p_series text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with s as (select * from public.tn_series where code = p_series),
  t as (select t.* from public.tournaments t, s where t.series_code = s.code and t.public_page),
  ep as (select c.name cat, e.id, coalesce(e.player_name, st.full_name) p1, e.partner_name p2, e.club, t.name tname, t.slug, t.start_date,
                public.tn_entry_points(e.id, (select points from s)) pts, public.tn_place(e.id) place
         from public.tournament_entries e join public.tournament_categories c on c.id = e.category_id join t on t.id = c.tournament_id
         left join public.students st on st.id = e.student_id where e.status <> 'withdrawn'),
  pp as (select cat, lower(regexp_replace(trim(nm), '\s+', ' ', 'g')) k, nm, club, pts, place, tname, slug, start_date
         from ep cross join lateral (values (p1), (p2)) v(nm) where nm is not null and trim(nm) <> '' and pts > 0),
  agg as (select cat, k, max(nm) nm, max(club) club, sum(pts) total, count(*) events, min(place) filter (where place > 0) best,
                 jsonb_agg(jsonb_build_object('t', tname, 'slug', slug, 'pts', pts, 'place', place) order by start_date) hist
          from pp group by cat, k)
  select jsonb_build_object('series', (select jsonb_build_object('code', code, 'name', name, 'points', points, 'prizes', prizes) from s),
    'events', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'date', start_date, 'status', status) order by start_date) from t), '[]'::jsonb),
    'cats', coalesce((select jsonb_object_agg(cat, rows) from (select cat, jsonb_agg(jsonb_build_object('name', nm, 'club', club, 'total', total, 'events', events, 'best', best, 'hist', hist) order by total desc, best nulls last, nm) rows from agg group by cat) z), '{}'::jsonb))
$f$;

-- Penaja (tournament_id null = papar di semua kejohanan)
create table if not exists public.tournament_sponsors (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid references public.tournaments(id) on delete cascade,
  name text not null, tier text not null default 'community', logo_path text, url text, sort int not null default 0,
  created_at timestamptz not null default now());
alter table public.tournament_sponsors enable row level security;
drop policy if exists read_all on public.tournament_sponsors; create policy read_all on public.tournament_sponsors for select using (true);
drop policy if exists admin_all on public.tournament_sponsors; create policy admin_all on public.tournament_sponsors for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.public_tn_sponsors(p_slug text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'tier', s.tier, 'logo', s.logo_path, 'url', s.url)
    order by array_position(array['title','gold','equipment','silver','sleeve','community','voucher'], s.tier), s.sort, s.name), '[]'::jsonb)
  from public.tournament_sponsors s left join public.tournaments t on t.id = s.tournament_id
  where s.tournament_id is null or t.slug = p_slug
$f$;

-- Galeri gambar
create table if not exists public.tournament_photos (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  path text not null, w int, h int, caption text,
  faces jsonb not null default '[]'::jsonb,   -- [[128 nombor], …] deskriptor muka, dikira di pelayar admin
  hidden boolean not null default false,
  created_at timestamptz not null default now());
create index if not exists tphotos_t_idx on public.tournament_photos(tournament_id, created_at desc);
alter table public.tournament_photos enable row level security;
drop policy if exists read_visible on public.tournament_photos; create policy read_visible on public.tournament_photos for select using (not hidden or public.is_admin());
drop policy if exists admin_all on public.tournament_photos; create policy admin_all on public.tournament_photos for all using (public.is_admin() or public.is_official()) with check (public.is_admin() or public.is_official());

create or replace function public.public_tn_photos(p_slug text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('t', (select jsonb_build_object('name', name, 'slug', slug, 'date', start_date) from public.tournaments where slug = p_slug and public_page),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'w', p.w, 'h', p.h, 'caption', p.caption, 'faces', p.faces) order by p.created_at desc)
      from public.tournament_photos p join public.tournaments t on t.id = p.tournament_id where t.slug = p_slug and t.public_page and not p.hidden), '[]'::jsonb))
$f$;

create or replace function public.public_photo_remove(p_photo uuid, p_name text, p_phone text, p_reason text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare tid uuid;
begin
  select tournament_id into tid from public.tournament_photos where id = p_photo;
  if tid is null then raise exception 'Gambar tidak dijumpai.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 9 then raise exception 'Isi no. telefon untuk dihubungi.'; end if;
  -- Disembunyikan serta-merta sementara urus setia menyemak
  update public.tournament_photos set hidden = true where id = p_photo;
  perform public.notify_admins('tournament', 'Permintaan buang gambar', left(coalesce(p_name, ''), 60) || ' · ' || left(p_phone, 20) || ' — ' || left(coalesce(p_reason, ''), 120), 'kejohanan/' || tid);
end $f$;

grant execute on function public.public_tn_ranking(text), public.public_tn_sponsors(text), public.public_tn_photos(text), public.public_photo_remove(uuid, text, text, text) to anon, authenticated;
