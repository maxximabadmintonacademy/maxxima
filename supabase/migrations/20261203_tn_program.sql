-- Program pertandingan bulanan (siri FLYTE): siri, harga berperingkat (early bird / biasa / lewat),
-- beregu dari borang awam, aliran kerja (tugasan), dokumen, bajet & kewangan acara.

-- 1) Kejohanan: siri + harga berperingkat
alter table public.tournaments
  add column if not exists series text,
  add column if not exists entry_fee_doubles numeric(10,2),
  add column if not exists early_fee numeric(10,2),
  add column if not exists early_fee_doubles numeric(10,2),
  add column if not exists late_from date,
  add column if not exists late_fee numeric(10,2),
  add column if not exists late_fee_doubles numeric(10,2),
  add column if not exists max_total integer,
  add column if not exists default_lang text;          -- bahasa asal halaman awam (en / zh / ms); tajuk & teks lain dalam i18n

-- 2) Peserta: pasangan beregu (pendaftaran awam) + peringkat harga semasa daftar
alter table public.tournament_entries
  add column if not exists partner_name text,
  add column if not exists partner_birth_year integer,
  add column if not exists partner_gender text,
  add column if not exists partner_ic_masked text,
  add column if not exists fee_tier text;

-- 3) Perbelanjaan akademi boleh ditanda untuk satu kejohanan / baris bajet
alter table public.expenses
  add column if not exists tournament_id uuid references public.tournaments(id) on delete set null;

-- 4) Aliran kerja (senarai tugasan ikut fasa)
create table if not exists public.tournament_tasks (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  phase text not null default 'persediaan',          -- persediaan | promosi | pendaftaran | hari | selepas
  title text not null,
  due_date date,
  owner text,
  done boolean not null default false,
  done_at timestamptz,
  notes text,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists tournament_tasks_t on public.tournament_tasks(tournament_id);

-- 5) Dokumen acara (pautan atau fail peribadi dalam baldi admin-docs)
create table if not exists public.tournament_docs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  kind text not null default 'lain',                  -- poster | peraturan | bajet | tempahan | penaja | permit | keputusan | lain
  title text not null,
  url text,
  file_path text,
  status text not null default 'draf',                -- draf | siap | dihantar
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists tournament_docs_t on public.tournament_docs(tournament_id);

-- 6) Bajet acara (anggaran) — perbelanjaan sebenar diambil dari jadual expenses (tournament_id)
create table if not exists public.tournament_budget (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  item text not null,
  basis text,                                         -- cth. "10 gelanggang × 10 jam × RM20"
  planned numeric(10,2) not null default 0,
  actual numeric(10,2),                               -- hasil lain (penaja, gerai, jersi) diisi manual
  exp_category text,                                  -- padanan kategori expenses untuk kira sebenar
  sort integer not null default 0,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists tournament_budget_t on public.tournament_budget(tournament_id);

alter table public.tournament_tasks enable row level security;
alter table public.tournament_docs enable row level security;
alter table public.tournament_budget enable row level security;
drop policy if exists admin_all_ttasks on public.tournament_tasks;
create policy admin_all_ttasks on public.tournament_tasks for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists admin_all_tdocs on public.tournament_docs;
create policy admin_all_tdocs on public.tournament_docs for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists admin_all_tbudget on public.tournament_budget;
create policy admin_all_tbudget on public.tournament_budget for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- 7) Baldi peribadi untuk dokumen admin
insert into storage.buckets (id, name, public) values ('admin-docs', 'admin-docs', false) on conflict (id) do nothing;
drop policy if exists admin_docs_all on storage.objects;
create policy admin_docs_all on storage.objects for all to authenticated
  using (bucket_id = 'admin-docs' and (select public.is_admin())) with check (bucket_id = 'admin-docs' and (select public.is_admin()));

-- 8) Yuran ikut tarikh (waktu Malaysia): early bird → biasa → lewat
create or replace function public.tn_fee(p_t public.tournaments, p_c public.tournament_categories, p_d date default (now() at time zone 'Asia/Kuala_Lumpur')::date)
returns jsonb language plpgsql stable set search_path to 'public' as $$
declare dbl boolean := coalesce(p_c.kind, 'singles') = 'doubles'; base numeric; e numeric; l numeric;
begin
  base := coalesce(p_c.fee, case when dbl then p_t.entry_fee_doubles end, p_t.entry_fee, 0);
  e := case when dbl then p_t.early_fee_doubles else p_t.early_fee end;
  l := case when dbl then p_t.late_fee_doubles else p_t.late_fee end;
  if e is not null and p_t.early_deadline is not null and p_d <= p_t.early_deadline then return jsonb_build_object('fee', e, 'tier', 'early', 'base', base, 'early', e, 'late', l); end if;
  if l is not null and p_t.late_from is not null and p_d >= p_t.late_from then return jsonb_build_object('fee', l, 'tier', 'late', 'base', base, 'early', e, 'late', l); end if;
  return jsonb_build_object('fee', base, 'tier', 'normal', 'base', base, 'early', e, 'late', l);
end $$;

-- 9) Info awam: yuran semasa + jenis kategori
create or replace function public.public_tn_info(p_slug text)
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select case when t.id is null then jsonb_build_object('ok', false) else jsonb_build_object('ok', true,
    't', to_jsonb(t) - 'created_at' || jsonb_build_object('venue', coalesce(v.name, t.venue_note), 'venue_area', v.area,
          'pay', (select value from public.settings where key = 'payment'), 'academy', (select value->>'name' from public.settings where key = 'academy')),
    'cats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'gender', c.gender, 'birth_from', c.birth_from, 'birth_to', c.birth_to, 'girls_from', c.girls_from,
          'max', c.max_entries, 'fee', (public.tn_fee(t, c)->>'fee')::numeric, 'fee_tier', public.tn_fee(t, c)->>'tier',
          'fee_base', (public.tn_fee(t, c)->>'base')::numeric, 'fee_early', (public.tn_fee(t, c)->>'early')::numeric, 'fee_late', (public.tn_fee(t, c)->>'late')::numeric,
          'taken', (select count(*) from public.tournament_entries e where e.category_id = c.id and e.status <> 'withdrawn')) order by c.sort, c.name)
        from public.tournament_categories c where c.tournament_id = t.id), '[]'::jsonb)) end
  from (select 1) x left join public.tournaments t on t.slug = p_slug and t.public_page
  left join public.venues v on v.id = t.venue_id
$function$;

-- 10) Daftar awam: yuran ikut peringkat + pasangan beregu
create or replace function public.public_tn_register(p_slug text, p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare t public.tournaments; c public.tournament_categories; v_by int; p_by int; taken int; ref text; fj jsonb; fee numeric; g text; pg text; ic text; pic text; lo int; dbl boolean;
begin
  select * into t from public.tournaments where slug = p_slug and public_page;
  if t.id is null then raise exception 'Kejohanan tidak dijumpai.'; end if;
  if t.status <> 'open' or (t.registration_deadline is not null and (now() at time zone 'Asia/Kuala_Lumpur')::date > t.registration_deadline) then raise exception 'Pendaftaran sudah ditutup.'; end if;
  select * into c from public.tournament_categories where id = (p->>'category_id')::uuid and tournament_id = t.id;
  if c.id is null then raise exception 'Pilih kategori.'; end if;
  dbl := coalesce(c.kind, 'singles') = 'doubles';
  v_by := nullif(p->>'birth_year', '')::int; g := p->>'gender';
  if coalesce(trim(p->>'player_name'), '') = '' or v_by is null then raise exception 'Isi nama dan tahun lahir pemain.'; end if;
  ic := regexp_replace(coalesce(p->>'ic', ''), '\D', '', 'g');
  if ic <> '' then
    if length(ic) <> 12 then raise exception 'No. IC / MyKid mesti 12 digit.'; end if;
    if substr(ic, 1, 2)::int <> v_by % 100 then raise exception 'Tahun lahir tidak sepadan dengan No. IC / MyKid.'; end if;
  end if;
  lo := case when g = 'girl' and c.girls_from is not null then c.girls_from else c.birth_from end;
  if (lo is not null and v_by < lo) or (c.birth_to is not null and v_by > c.birth_to) then raise exception 'Tahun lahir % tidak layak untuk kategori %.', v_by, c.name; end if;
  if c.gender = 'boys' and g <> 'boy' then raise exception 'Kategori % untuk lelaki sahaja.', c.name; end if;
  if c.gender = 'girls' and g <> 'girl' then raise exception 'Kategori % untuk perempuan sahaja.', c.name; end if;
  if dbl then
    p_by := nullif(p->>'partner_birth_year', '')::int; pg := p->>'partner_gender';
    if coalesce(trim(p->>'partner_name'), '') = '' or p_by is null then raise exception 'Kategori beregu: isi nama dan tahun lahir pasangan.'; end if;
    pic := regexp_replace(coalesce(p->>'partner_ic', ''), '\D', '', 'g');
    if pic <> '' and (length(pic) <> 12 or substr(pic, 1, 2)::int <> p_by % 100) then raise exception 'No. IC pasangan tidak sah / tidak sepadan dengan tahun lahir.'; end if;
    lo := case when pg = 'girl' and c.girls_from is not null then c.girls_from else c.birth_from end;
    if (lo is not null and p_by < lo) or (c.birth_to is not null and p_by > c.birth_to) then raise exception 'Tahun lahir pasangan % tidak layak untuk kategori %.', p_by, c.name; end if;
    if c.gender = 'boys' and coalesce(pg, 'boy') <> 'boy' then raise exception 'Kategori % untuk lelaki sahaja.', c.name; end if;
    if c.gender = 'girls' and coalesce(pg, 'girl') <> 'girl' then raise exception 'Kategori % untuk perempuan sahaja.', c.name; end if;
    if c.gender = 'mixed' and (pg is null or pg = g) then raise exception 'Beregu campuran: seorang lelaki dan seorang perempuan.'; end if;
  end if;
  if coalesce(trim(p->>'guardian_phone'), '') = '' then raise exception 'Isi no. WhatsApp.'; end if;
  perform 1 from public.tournament_categories where id = c.id for update;
  select count(*) into taken from public.tournament_entries where category_id = c.id and status <> 'withdrawn';
  if c.max_entries is not null and taken >= c.max_entries then raise exception 'Kategori % sudah penuh.', c.name; end if;
  if t.max_total is not null and (select count(*) from public.tournament_entries e join public.tournament_categories cc on cc.id = e.category_id where cc.tournament_id = t.id and e.status <> 'withdrawn') >= t.max_total then
    raise exception 'Kejohanan sudah penuh.'; end if;
  if exists (select 1 from public.tournament_entries where category_id = c.id and status <> 'withdrawn'
              and lower(trim(player_name)) = lower(trim(p->>'player_name')) and birth_year = v_by) then raise exception 'Pemain ini sudah berdaftar dalam kategori ini.'; end if;
  if ic <> '' and exists (select 1 from public.tournament_entries e join public.tournament_categories cc on cc.id = e.category_id
              where cc.tournament_id = t.id and coalesce(cc.kind, 'singles') = coalesce(c.kind, 'singles') and e.status <> 'withdrawn' and e.ic_masked = '******-**-' || right(ic, 4) and lower(trim(e.player_name)) = lower(trim(p->>'player_name'))) then
    raise exception 'Pemain ini sudah berdaftar (satu kategori perseorangan dan satu kategori beregu setiap pemain).';
  end if;
  ref := upper(left(regexp_replace(coalesce(t.slug, 'TN'), '[^a-zA-Z0-9]', '', 'g'), 4)) || '-' ||
         (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
  fj := public.tn_fee(t, c); fee := (fj->>'fee')::numeric;
  insert into public.tournament_entries(category_id, player_name, birth_year, gender, club, guardian_name, guardian_phone, guardian_email, shirt_size, ref_code, amount, pay_status, status, source, ic_masked,
                                        partner_name, partner_birth_year, partner_gender, partner_ic_masked, fee_tier)
  values (c.id, left(trim(p->>'player_name'), 120), v_by, g, left(nullif(trim(coalesce(p->>'club', '')), ''), 120), left(nullif(trim(coalesce(p->>'guardian_name', '')), ''), 120),
          left(regexp_replace(p->>'guardian_phone', '[^0-9+]', '', 'g'), 20), left(nullif(lower(trim(coalesce(p->>'guardian_email', ''))), ''), 160),
          left(nullif(p->>'shirt_size', ''), 10), ref, fee, case when fee > 0 then 'unpaid' else 'waived' end, 'registered', 'public',
          case when ic <> '' then '******-**-' || right(ic, 4) end,
          case when dbl then left(trim(p->>'partner_name'), 120) end, case when dbl then p_by end, case when dbl then pg end,
          case when dbl and pic <> '' then '******-**-' || right(pic, 4) end, fj->>'tier');   -- No. IC penuh TIDAK disimpan
  perform public.public_tn_track(p_slug, 'submit');
  perform public.notify_admins('tournament', 'Pendaftaran kejohanan baharu', left(trim(p->>'player_name'), 120) || case when dbl then ' / ' || left(trim(p->>'partner_name'), 120) else '' end || ' · ' || c.name, 'kejohanan/' || t.id);
  return jsonb_build_object('ref', ref, 'fee', fee, 'tier', fj->>'tier', 'category', c.name, 'group_link', t.group_link);
end $function$;

-- 11) Nama beregu dalam keputusan & portal peserta
create or replace function public.public_tn_results(p_slug text)
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'cat', e.category_id, 'name', coalesce(e.player_name, s.full_name) || coalesce(' / ' || coalesce(e.partner_name, ps.full_name), ''), 'club', e.club, 'group', e.group_no))
       from public.tournament_entries e join public.tournament_categories c on c.id = e.category_id left join public.students s on s.id = e.student_id left join public.students ps on ps.id = e.partner_id
       where c.tournament_id = t.id and e.status <> 'withdrawn' and (t.draw_public or t.status in ('ongoing','completed','closed'))), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(to_jsonb(m))
       from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
       where c.tournament_id = t.id and (t.draw_public or t.status in ('ongoing','completed','closed'))), '[]'::jsonb))
  from public.tournaments t where t.slug = p_slug and t.public_page
$function$;

-- 12) Perbelanjaan sebenar dipadankan dengan baris bajet
alter table public.expenses add column if not exists tournament_budget_id uuid references public.tournament_budget(id) on delete set null;

-- 13) Jenama acara sendiri (cth. FLYTE) untuk halaman awam & sijil — tanpa nama akademi
alter table public.tournaments add column if not exists brand_name text, add column if not exists brand_logo_path text;

-- 14) Ambang hadiah ikut bilangan penyertaan setiap kategori
alter table public.tournaments add column if not exists prize_rules jsonb;   -- {"full":16,"half":8,"medal":5}

-- 15) Maklumat tahap pemain untuk seeding (borang awam)
alter table public.tournament_entries
  add column if not exists state_player boolean, add column if not exists bam_id text,
  add column if not exists partner_state_player boolean, add column if not exists partner_bam_id text,
  add column if not exists achievements text;
-- public_tn_register dikemas kini di pangkalan data untuk menyimpan medan di atas (migrasi tn_register_seeding_info)
