CREATE OR REPLACE FUNCTION public.public_tn_register(p_slug text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                                        partner_name, partner_birth_year, partner_gender, partner_ic_masked, fee_tier,
                                        state_player, bam_id, partner_state_player, partner_bam_id, achievements, partner_shirt_size)
  values (c.id, left(trim(p->>'player_name'), 120), v_by, g, left(nullif(trim(coalesce(p->>'club', '')), ''), 120), left(nullif(trim(coalesce(p->>'guardian_name', '')), ''), 120),
          left(regexp_replace(p->>'guardian_phone', '[^0-9+]', '', 'g'), 20), left(nullif(lower(trim(coalesce(p->>'guardian_email', ''))), ''), 160),
          left(nullif(p->>'shirt_size', ''), 10), ref, fee, case when fee > 0 then 'unpaid' else 'waived' end, 'registered', 'public',
          case when ic <> '' then '******-**-' || right(ic, 4) end,
          case when dbl then left(trim(p->>'partner_name'), 120) end, case when dbl then p_by end, case when dbl then pg end,
          case when dbl and pic <> '' then '******-**-' || right(pic, 4) end, fj->>'tier',
          case p->>'state_player' when 'yes' then true when 'no' then false end, left(nullif(trim(coalesce(p->>'bam_id', '')), ''), 40),
          case when dbl then case p->>'partner_state_player' when 'yes' then true when 'no' then false end end,
          case when dbl then left(nullif(trim(coalesce(p->>'partner_bam_id', '')), ''), 40) end,
          left(nullif(trim(coalesce(p->>'achievements', '')), ''), 800), case when dbl then left(nullif(p->>'partner_shirt_size', ''), 10) end);
  if coalesce(current_setting('tn.bulk', true), '') <> '1' then
  perform public.public_tn_track(p_slug, 'submit');
  perform public.notify_admins('tournament', 'Pendaftaran kejohanan baharu', left(trim(p->>'player_name'), 120) || case when dbl then ' / ' || left(trim(p->>'partner_name'), 120) else '' end || ' · ' || c.name, 'kejohanan/' || t.id);
  end if;
  return jsonb_build_object('ref', ref, 'fee', fee, 'tier', fj->>'tier', 'category', c.name, 'group_link', t.group_link);
end $function$
;
create table if not exists public.tournament_groups (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  group_ref text unique not null,
  team_name text not null, rep_name text not null, rep_phone text not null, rep_email text,
  total numeric not null default 0, proof_path text,
  created_at timestamptz not null default now());
alter table public.tournament_groups enable row level security;
drop policy if exists admin_all on public.tournament_groups;
create policy admin_all on public.tournament_groups for all using (public.is_admin()) with check (public.is_admin());
alter table public.tournament_entries add column if not exists group_id uuid references public.tournament_groups(id) on delete set null;
create index if not exists tentry_group_idx on public.tournament_entries(group_id);

create or replace function public.public_tn_register_group(p_slug text, p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; gid uuid; gref text; e jsonb; i int := 0; r jsonb; tot numeric := 0; outs jsonb := '[]'::jsonb; n int; msg text; ph text;
begin
  select * into t from public.tournaments where slug = p_slug and public_page;
  if t.id is null then raise exception 'Kejohanan tidak dijumpai.'; end if;
  if coalesce(trim(p->>'team_name'), '') = '' or coalesce(trim(p->>'rep_name'), '') = '' then raise exception 'Isi nama pasukan dan nama wakil.'; end if;
  ph := regexp_replace(coalesce(p->>'rep_phone', ''), '[^0-9+]', '', 'g');
  if length(ph) < 9 then raise exception 'Isi no. WhatsApp wakil.'; end if;
  n := coalesce(jsonb_array_length(p->'entries'), 0);
  if n < 1 or n > 60 then raise exception 'Daftar 1 hingga 60 penyertaan dalam satu borang pasukan.'; end if;
  gref := upper(left(regexp_replace(coalesce(t.slug, 'TN'), '[^a-zA-Z0-9]', '', 'g'), 4)) || '-G' ||
          (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 5));
  insert into public.tournament_groups(tournament_id, group_ref, team_name, rep_name, rep_phone, rep_email)
  values (t.id, gref, left(trim(p->>'team_name'), 120), left(trim(p->>'rep_name'), 120), left(ph, 20), left(nullif(lower(trim(coalesce(p->>'rep_email', ''))), ''), 160))
  returning id into gid;
  perform set_config('tn.bulk', '1', true);
  for e in select * from jsonb_array_elements(p->'entries') loop
    i := i + 1;
    begin
      r := public.public_tn_register(p_slug, e || jsonb_build_object('club', p->>'team_name', 'guardian_name', p->>'rep_name', 'guardian_phone', ph, 'guardian_email', p->>'rep_email'));
    exception when others then
      get stacked diagnostics msg = message_text;
      raise exception 'Penyertaan % (%): %', i, coalesce(e->>'player_name', '?'), msg;
    end;
    update public.tournament_entries set group_id = gid where ref_code = r->>'ref';
    tot := tot + coalesce((r->>'fee')::numeric, 0);
    outs := outs || jsonb_build_object('ref', r->>'ref', 'player', e->>'player_name', 'partner', nullif(e->>'partner_name', ''), 'category', r->>'category', 'fee', (r->>'fee')::numeric);
  end loop;
  perform set_config('tn.bulk', '', true);
  update public.tournament_groups set total = tot where id = gid;
  perform public.public_tn_track(p_slug, 'submit');
  perform public.notify_admins('tournament', 'Pendaftaran pasukan baharu', left(trim(p->>'team_name'), 120) || ' · ' || n || ' penyertaan · RM' || tot, 'kejohanan/' || t.id);
  return jsonb_build_object('group_ref', gref, 'total', tot, 'count', n, 'entries', outs, 'group_link', t.group_link);
end $f$;

create or replace function public.public_tn_group(p_ref text)
returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when g.id is null then jsonb_build_object('ok', false) else jsonb_build_object('ok', true, 'ref', g.group_ref, 'team', g.team_name, 'total', g.total,
    'due', (select coalesce(sum(e.amount), 0) from public.tournament_entries e where e.group_id = g.id and e.pay_status = 'unpaid' and e.status <> 'withdrawn'),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('ref', e.ref_code, 'player', regexp_replace(e.player_name, '(\S{2})\S*', '\1*', 'g'), 'category', c.name, 'amount', e.amount, 'pay_status', e.pay_status) order by e.created_at), '[]'::jsonb)
                from public.tournament_entries e join public.tournament_categories c on c.id = e.category_id where e.group_id = g.id)) end
  from (select 1) x left join public.tournament_groups g on g.group_ref = upper(trim(p_ref))
$f$;

create or replace function public.public_tn_group_proof(p_ref text, p_path text)
returns void language plpgsql security definer set search_path to 'public' as $f$
declare gid uuid;
begin
  if p_path !~ ('^tournament/' || upper(trim(p_ref)) || '/') then raise exception 'Laluan fail tidak sah.'; end if;
  select id into gid from public.tournament_groups where group_ref = upper(trim(p_ref));
  if gid is null then raise exception 'No. rujukan tidak dijumpai.'; end if;
  update public.tournament_groups set proof_path = p_path where id = gid;
  update public.tournament_entries set proof_path = p_path, pay_status = case when pay_status = 'unpaid' then 'pending' else pay_status end where group_id = gid;
  perform public.notify_admins('payment', 'Bukti bayaran pasukan', upper(trim(p_ref)), 'kejohanan');
end $f$;

grant execute on function public.public_tn_register_group(text, jsonb), public.public_tn_group(text), public.public_tn_group_proof(text, text) to anon, authenticated;
