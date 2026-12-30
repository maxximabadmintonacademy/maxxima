-- v169: Akaun pemain kejohanan (nama pengguna = no. telefon yang didaftar, kata laluan sendiri) + agihan jersi.
alter table public.tournament_entries add column if not exists shirt_given_at timestamptz, add column if not exists shirt_given_by uuid;

create or replace function public.tn_norm_phone(p text) returns text language sql immutable as $f$
  select case when d ~ '^60' then '0' || substr(d, 3) when d ~ '^0' then d else '0' || d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x
$f$;

create table if not exists public.tn_players (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text,
  pass_hash text not null,
  marketing_ok boolean not null default false,
  lang text,
  fails int not null default 0, locked_until timestamptz,
  created_at timestamptz not null default now(), last_login_at timestamptz);
alter table public.tn_players enable row level security;
drop policy if exists admin_all on public.tn_players;
create policy admin_all on public.tn_players for all using (public.is_admin()) with check (public.is_admin());

create table if not exists public.tn_player_sessions (
  token_hash text primary key,
  player_id uuid not null references public.tn_players(id) on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '180 days');
alter table public.tn_player_sessions enable row level security;

create index if not exists tentry_phone_norm_idx on public.tournament_entries (public.tn_norm_phone(guardian_phone));

create or replace function public.tn_pl_session(p_player uuid) returns text language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare tok text := encode(gen_random_bytes(24), 'hex');
begin
  insert into public.tn_player_sessions(token_hash, player_id) values (encode(digest(tok, 'sha256'), 'hex'), p_player);
  update public.tn_players set last_login_at = now(), fails = 0, locked_until = null where id = p_player;
  return tok;
end $f$;

create or replace function public.tn_pl_from_token(p_token text) returns uuid language sql stable security definer set search_path to 'public', 'extensions' as $f$
  select player_id from public.tn_player_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and expires_at > now()
$f$;

-- Cipta akaun: disahkan dengan no. rujukan + no. telefon pendaftaran
create or replace function public.public_pl_signup(p_ref text, p_phone text, p_pass text, p_name text default null, p_optin boolean default false, p_lang text default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare e public.tournament_entries; ph text := public.tn_norm_phone(p_phone); pid uuid;
begin
  select * into e from public.tournament_entries where ref_code = upper(trim(p_ref));
  if e.id is null then raise exception 'No. rujukan tidak dijumpai.'; end if;
  if length(ph) < 9 or public.tn_norm_phone(coalesce(e.guardian_phone, (select guardian_phone from public.students where id = e.student_id))) <> ph then
    raise exception 'No. telefon tidak sepadan dengan pendaftaran.'; end if;
  if length(coalesce(p_pass, '')) < 6 then raise exception 'Kata laluan mesti sekurang-kurangnya 6 aksara.'; end if;
  if exists (select 1 from public.tn_players where phone = ph) then raise exception 'ACCOUNT_EXISTS'; end if;
  insert into public.tn_players(phone, name, pass_hash, marketing_ok, lang)
  values (ph, left(nullif(trim(coalesce(p_name, e.guardian_name, e.player_name)), ''), 120), crypt(p_pass, gen_salt('bf')), coalesce(p_optin, false), left(p_lang, 5))
  returning id into pid;
  return jsonb_build_object('token', public.tn_pl_session(pid), 'phone', ph);
end $f$;

create or replace function public.public_pl_login(p_phone text, p_pass text) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare p public.tn_players; ph text := public.tn_norm_phone(p_phone);
begin
  select * into p from public.tn_players where phone = ph;
  if p.id is null then raise exception 'No. telefon atau kata laluan salah.'; end if;
  if p.locked_until > now() then raise exception 'Terlalu banyak cubaan. Cuba lagi selepas 15 minit.'; end if;
  if p.pass_hash <> crypt(coalesce(p_pass, ''), p.pass_hash) then
    update public.tn_players set fails = fails + 1, locked_until = case when fails + 1 >= 8 then now() + interval '15 min' end where id = p.id;
    raise exception 'No. telefon atau kata laluan salah.';
  end if;
  return jsonb_build_object('token', public.tn_pl_session(p.id), 'phone', ph);
end $f$;

-- Lupa kata laluan: tetapkan semula dengan no. rujukan mana-mana pendaftaran + no. telefon
create or replace function public.public_pl_reset(p_ref text, p_phone text, p_pass text) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare e public.tournament_entries; ph text := public.tn_norm_phone(p_phone); pid uuid;
begin
  select * into e from public.tournament_entries where ref_code = upper(trim(p_ref));
  if e.id is null or public.tn_norm_phone(e.guardian_phone) <> ph then raise exception 'No. rujukan dan no. telefon tidak sepadan.'; end if;
  if length(coalesce(p_pass, '')) < 6 then raise exception 'Kata laluan mesti sekurang-kurangnya 6 aksara.'; end if;
  select id into pid from public.tn_players where phone = ph;
  if pid is null then raise exception 'Akaun belum dicipta untuk no. ini.'; end if;
  update public.tn_players set pass_hash = crypt(p_pass, gen_salt('bf')), fails = 0, locked_until = null where id = pid;
  delete from public.tn_player_sessions where player_id = pid;
  return jsonb_build_object('token', public.tn_pl_session(pid), 'phone', ph);
end $f$;

create or replace function public.public_pl_logout(p_token text) returns void language sql security definer set search_path to 'public', 'extensions' as $f$
  delete from public.tn_player_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
$f$;

create or replace function public.public_pl_pref(p_token text, p_optin boolean, p_lang text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare pid uuid := public.tn_pl_from_token(p_token);
begin
  if pid is null then raise exception 'SESSION_EXPIRED'; end if;
  update public.tn_players set marketing_ok = coalesce(p_optin, marketing_ok), lang = coalesce(left(p_lang, 5), lang) where id = pid;
end $f$;

-- Kedudukan akhir dalam kalah mati: 1 juara, 2 naib juara, 3 separuh akhir
create or replace function public.tn_place(p_entry uuid) returns int language sql stable security definer set search_path to 'public' as $f$
  with e as (select category_id from public.tournament_entries where id = p_entry),
  mx as (select max(round_no) r from public.tournament_matches where category_id = (select category_id from e) and stage is null)
  select case
    when exists (select 1 from public.tournament_matches m, mx where m.category_id = (select category_id from e) and m.round_no = mx.r and m.status in ('done','walkover') and m.winner = p_entry) then 1
    when exists (select 1 from public.tournament_matches m, mx where m.category_id = (select category_id from e) and m.round_no = mx.r and m.status in ('done','walkover') and p_entry in (m.entry_a, m.entry_b)) then 2
    when exists (select 1 from public.tournament_matches m, mx where m.category_id = (select category_id from e) and m.round_no = mx.r - 1 and mx.r > 1 and m.status in ('done','walkover') and p_entry in (m.entry_a, m.entry_b) and m.winner <> p_entry) then 3
    else 0 end
$f$;

create or replace function public.public_pl_me(p_token text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare pid uuid := public.tn_pl_from_token(p_token); p public.tn_players;
begin
  if pid is null then raise exception 'SESSION_EXPIRED'; end if;
  select * into p from public.tn_players where id = pid;
  return jsonb_build_object(
    'player', jsonb_build_object('name', p.name, 'phone', p.phone, 'marketing_ok', p.marketing_ok, 'lang', p.lang),
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'ref', e.ref_code, 'player', coalesce(e.player_name, s.full_name), 'partner', e.partner_name, 'club', e.club,
        'category', c.name, 'kind', c.kind, 'status', e.status, 'pay_status', e.pay_status, 'amount', e.amount, 'paid_at', e.paid_at, 'created_at', e.created_at,
        'guardian', e.guardian_name, 'shirt', e.shirt_size, 'partner_shirt', e.partner_shirt_size, 'jersey', e.jersey_eligible, 'shirt_given_at', e.shirt_given_at,
        'proof', e.proof_path is not null, 'place', public.tn_place(e.id),
        't', jsonb_build_object('name', t.name, 'slug', t.slug, 'start_date', t.start_date, 'start_time', t.start_time, 'status', t.status, 'shirt_free', t.shirt_free,
              'early_deadline', t.early_deadline, 'cert_ready', t.cert_ready or t.status = 'completed', 'brand_name', t.brand_name, 'brand_logo_path', t.brand_logo_path, 'i18n', t.i18n,
              'venue', coalesce((select name from public.venues where id = t.venue_id), t.venue_note), 'group_link', t.group_link, 'contact_phone', t.contact_phone))
        order by t.start_date desc nulls last, e.created_at desc)
      from public.tournament_entries e join public.tournament_categories c on c.id = e.category_id join public.tournaments t on t.id = c.tournament_id
      left join public.students s on s.id = e.student_id
      where public.tn_norm_phone(e.guardian_phone) = p.phone), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'slug', t.slug, 'start_date', t.start_date, 'status', t.status, 'poster', t.poster_path, 'i18n', t.i18n,
        'venue', coalesce((select name from public.venues where id = t.venue_id), t.venue_note)) order by t.start_date)
      from public.tournaments t where t.public_page and t.archived_at is null and t.status in ('draft', 'open') and (t.start_date is null or t.start_date >= current_date)), '[]'::jsonb));
end $f$;

-- Urus setia tandakan jersi sudah diberi
create or replace function public.tn_shirt_give(p_entry uuid, p_on boolean) returns timestamptz language plpgsql security definer set search_path to 'public' as $f$
declare r timestamptz;
begin
  if not (public.is_admin() or public.is_official()) then raise exception 'Admin / urus setia sahaja.'; end if;
  update public.tournament_entries set shirt_given_at = case when p_on then now() end, shirt_given_by = case when p_on then auth.uid() end where id = p_entry returning shirt_given_at into r;
  return r;
end $f$;

grant execute on function public.public_pl_signup(text, text, text, text, boolean, text), public.public_pl_login(text, text), public.public_pl_reset(text, text, text),
  public.public_pl_logout(text), public.public_pl_pref(text, boolean, text), public.public_pl_me(text) to anon, authenticated;
grant execute on function public.tn_shirt_give(uuid, boolean) to authenticated;
revoke execute on function public.tn_pl_session(uuid) from anon, authenticated, public;
