-- v171: hadiah diserah, imbasan resit, bantahan, gabung kategori kecil
alter table public.tournament_entries
  add column if not exists prize_paid_at timestamptz,
  add column if not exists prize_amount numeric,
  add column if not exists prize_by uuid,
  add column if not exists proof_check jsonb;

create or replace function public.tn_prize_give(p_entry uuid, p_on boolean, p_amount numeric default null) returns timestamptz language plpgsql security definer set search_path to 'public' as $f$
declare r timestamptz;
begin
  if not (public.is_admin() or public.is_official()) then raise exception 'Admin / urus setia sahaja.'; end if;
  update public.tournament_entries set prize_paid_at = case when p_on then now() end, prize_amount = case when p_on then p_amount end, prize_by = case when p_on then auth.uid() end
   where id = p_entry returning prize_paid_at into r;
  return r;
end $f$;

create or replace function public.tn_proof_check_save(p_entry uuid, p_check jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not (public.is_admin() or public.is_official()) then raise exception 'Admin / urus setia sahaja.'; end if;
  update public.tournament_entries set proof_check = p_check where id = p_entry;
end $f$;

create table if not exists public.tournament_protests (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  entry_id uuid references public.tournament_entries(id) on delete set null,
  by_name text, by_phone text, against text, reason text not null,
  status text not null default 'baru', decision text,
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid);
alter table public.tournament_protests enable row level security;
drop policy if exists staff_all on public.tournament_protests;
create policy staff_all on public.tournament_protests for all using (public.is_admin() or public.is_official()) with check (public.is_admin() or public.is_official());

create or replace function public.public_tn_protest(p_ref text, p_phone text, p_against text, p_reason text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare e public.tournament_entries; tid uuid; pid uuid;
begin
  select * into e from public.tournament_entries where ref_code = upper(trim(p_ref));
  if e.id is null or (public.tn_norm_phone(e.guardian_phone) <> public.tn_norm_phone(p_phone) and public.tn_norm_phone(e.player_phone) <> public.tn_norm_phone(p_phone)) then
    raise exception 'No. rujukan dan no. telefon tidak sepadan.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'Nyatakan sebab bantahan (sekurang-kurangnya 10 aksara).'; end if;
  if (select count(*) from public.tournament_protests where entry_id = e.id and created_at > now() - interval '1 day') >= 3 then raise exception 'Had 3 bantahan sehari bagi setiap pendaftaran.'; end if;
  select c.tournament_id into tid from public.tournament_categories c where c.id = e.category_id;
  insert into public.tournament_protests(tournament_id, entry_id, by_name, by_phone, against, reason)
  values (tid, e.id, coalesce(e.guardian_name, e.player_name), left(p_phone, 20), left(trim(coalesce(p_against, '')), 200), left(trim(p_reason), 1500)) returning id into pid;
  perform public.notify_admins('tournament', 'Bantahan baharu', left(coalesce(p_against, ''), 80) || ' — ' || left(p_reason, 80), 'kejohanan/' || tid);
  return jsonb_build_object('ok', true, 'id', pid);
end $f$;

create or replace function public.tn_protest_decide(p_id uuid, p_status text, p_decision text) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not (public.is_admin() or public.is_official()) then raise exception 'Admin / urus setia sahaja.'; end if;
  if p_status not in ('baru', 'disiasat', 'diterima', 'ditolak') then raise exception 'Status tidak sah.'; end if;
  update public.tournament_protests set status = p_status, decision = nullif(trim(coalesce(p_decision, '')), ''),
    decided_at = case when p_status in ('diterima', 'ditolak') then now() end, decided_by = auth.uid() where id = p_id;
end $f$;

create or replace function public.tn_protests(p_t uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when public.is_admin() or public.is_official() then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'by', p.by_name, 'phone', p.by_phone, 'against', p.against, 'reason', p.reason,
    'status', p.status, 'decision', p.decision, 'at', p.created_at, 'ref', e.ref_code, 'player', e.player_name, 'cat', c.name) order by p.created_at desc)
    from public.tournament_protests p left join public.tournament_entries e on e.id = p.entry_id left join public.tournament_categories c on c.id = e.category_id where p.tournament_id = p_t), '[]'::jsonb) end
$f$;

create or replace function public.tn_merge_cat(p_from uuid, p_into uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare a public.tournament_categories; b public.tournament_categories; n int;
begin
  if not public.is_admin() then raise exception 'Admin sahaja.'; end if;
  select * into a from public.tournament_categories where id = p_from;
  select * into b from public.tournament_categories where id = p_into;
  if a.id is null or b.id is null or a.tournament_id <> b.tournament_id or a.id = b.id then raise exception 'Kategori tidak sah.'; end if;
  if coalesce(a.kind, 'singles') <> coalesce(b.kind, 'singles') then raise exception 'Hanya boleh gabung perseorangan dengan perseorangan, beregu dengan beregu.'; end if;
  if exists (select 1 from public.tournament_matches where category_id in (a.id, b.id)) then raise exception 'Cabutan sudah dijana — reset cabutan kedua-dua kategori dahulu.'; end if;
  update public.tournament_entries set category_id = b.id, notes = trim(coalesce(notes, '') || ' [Digabung dari ' || a.name || ']') where category_id = a.id;
  get diagnostics n = row_count;
  delete from public.tournament_categories where id = a.id;
  return n;
end $f$;

grant execute on function public.public_tn_protest(text, text, text, text) to anon, authenticated;
grant execute on function public.tn_prize_give(uuid, boolean, numeric), public.tn_proof_check_save(uuid, jsonb), public.tn_protest_decide(uuid, text, text), public.tn_protests(uuid), public.tn_merge_cat(uuid, uuid) to authenticated;
