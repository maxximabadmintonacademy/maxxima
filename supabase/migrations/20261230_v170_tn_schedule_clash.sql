-- v170: Jadual tanpa clash (pemain dalam 2–3 kategori), sebab menunggu dalam giliran, butang Mula umpire, no. telefon pemain sendiri.
alter table public.tournament_entries add column if not exists player_phone text;
create index if not exists tentry_pphone_norm_idx on public.tournament_entries (public.tn_norm_phone(player_phone));

-- Jadual: setiap perlawanan diberi slot masa. Pemain yang sama (juga merentas kategori) tidak dijadualkan dalam slot yang sama
-- atau terlalu rapat (ikut rest_min), dan pusingan seterusnya selepas perlawanan penyuapnya.
create or replace function public.tn_schedule(p_t uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; r record; nc int; gap int; vs int; cnt int; nm text[]; fs int; k int := 0;
begin
  if not (public.is_admin() or public.is_official()) then raise exception 'Admin sahaja.'; end if;
  select * into t from public.tournaments where id = p_t;
  nc := greatest(coalesce(t.courts, 10), 1);
  gap := ceil(coalesce(t.rest_min, 10)::numeric / greatest(coalesce(t.slot_min, 20), 1))::int;
  create temp table if not exists _tslot(id uuid, cat uuid, rnd int, mno int, s int, ord int, names text[]) on commit drop;
  truncate _tslot;
  for r in select m.id, m.category_id, m.round_no, m.match_no,
                  (select max(x.round_no) from public.tournament_matches x where x.category_id = m.category_id) tot, c.birth_from, c.name
           from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
           where c.tournament_id = p_t and m.status = 'pending' and m.call_stage = 0 and coalesce(m.stage, 'ko') = 'ko'
           order by (m.round_no - (select max(x.round_no) from public.tournament_matches x where x.category_id = m.category_id)), c.birth_from desc nulls last, c.name, m.match_no loop
    k := k + 1;
    -- Semua pemain yang mungkin bermain dalam perlawanan ini (pemain pusingan 1 dalam cabang ini)
    select coalesce(array_agg(distinct z), '{}') into nm from (
      select unnest(public.tn_mnames(x)) z from public.tournament_matches x
      where x.category_id = r.category_id and x.round_no = 1 and coalesce(x.stage, 'ko') = 'ko'
        and x.match_no between (r.match_no - 1) * power(2, r.round_no - 1)::int + 1 and r.match_no * power(2, r.round_no - 1)::int) q;
    select coalesce(max(sl.s) + 1 + gap, 0) into fs from _tslot sl where sl.cat = r.category_id and sl.rnd = r.round_no - 1 and sl.mno in (r.match_no * 2 - 1, r.match_no * 2);
    vs := fs;
    loop
      select count(*) into cnt from _tslot x where x.s = vs;
      exit when cnt < nc and not exists (select 1 from _tslot x where x.names && nm and abs(x.s - vs) <= gap);
      vs := vs + 1; exit when vs > 5000;
    end loop;
    insert into _tslot values (r.id, r.category_id, r.round_no, r.match_no, vs, k, nm);
  end loop;
  update public.tournament_matches m set seq = q.rn, play_date = coalesce(m.play_date, t.start_date),
         play_time = (coalesce(t.start_time, '09:00')::time + make_interval(mins => q.sv * coalesce(t.slot_min, 20)))
  from (select x.id, x.s as sv, row_number() over (order by x.s, x.ord) rn from _tslot x) q where m.id = q.id;
  return k;
end $f$;

-- Sebab perlawanan dalam giliran belum dipanggil
create or replace function public.tn_wait(p_m uuid) returns text language plpgsql stable security definer set search_path to 'public' as $f$
declare m public.tournament_matches; t public.tournaments; ct text; nm text[];
begin
  select * into m from public.tournament_matches where id = p_m;
  select tt.* into t from public.tournaments tt join public.tournament_categories c on c.tournament_id = tt.id where c.id = m.category_id;
  nm := public.tn_mnames(m);
  select string_agg(distinct x.court, ', ') into ct from public.tournament_matches x join public.tournament_categories c on c.id = x.category_id
   where c.tournament_id = t.id and x.status = 'pending' and x.call_stage > 0 and x.id <> m.id and public.tn_mnames(x) && nm;
  if ct is not null then return 'Pemain sedang bermain di Court ' || ct; end if;
  if exists (select 1 from public.tournament_matches x join public.tournament_categories c on c.id = x.category_id
             where c.tournament_id = t.id and x.status = 'done' and x.ended_at > now() - make_interval(mins => coalesce(t.rest_min, 10)) and public.tn_mnames(x) && nm) then
    return 'Pemain berehat (minimum ' || coalesce(t.rest_min, 10) || ' minit)'; end if;
  return null;
end $f$;

-- Umpire tekan "Mula" bila kedua-dua pemain sudah di court
create or replace function public.tn_ump_start(p_m uuid, p_key text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
begin
  perform public.tn_ump_ok(p_m, p_key);
  update public.tournament_matches set present_at = coalesce(present_at, now()), started_at = coalesce(started_at, now()) where id = p_m and status = 'pending' and call_stage > 0;
  return public.tn_match_json(p_m);
end $f$;
grant execute on function public.tn_ump_start(uuid, text) to anon, authenticated;

do $do$
declare d text;
begin
  -- Giliran: sertakan sebab menunggu
  d := pg_get_functiondef('public.public_tn_live(text)'::regprocedure);
  d := replace(d, 'select public.tn_match_json(m.id) j, row_number()', 'select public.tn_match_json(m.id) || jsonb_build_object(''wait'', public.tn_wait(m.id)) j, row_number()');
  execute d;
  -- Simpan no. telefon pemain sendiri (pendaftaran oleh jurulatih / penjaga)
  d := pg_get_functiondef('public.public_tn_register(text,jsonb)'::regprocedure);
  if position('player_phone' in d) = 0 then
    d := replace(d, E'  if coalesce(current_setting(''tn.bulk'', true), '''') <> ''1'' then',
      E'  if length(regexp_replace(coalesce(p->>''player_phone'', ''''), ''\\D'', '''', ''g'')) >= 9 then update public.tournament_entries set player_phone = left(regexp_replace(p->>''player_phone'', ''[^0-9+]'', '''', ''g''), 20) where ref_code = ref; end if;\n  if coalesce(current_setting(''tn.bulk'', true), '''') <> ''1'' then');
    if position('player_phone' in d) = 0 then raise exception 'patch register gagal'; end if;
    execute d;
  end if;
  -- Akaun pemain: padankan juga no. telefon pemain sendiri
  d := pg_get_functiondef('public.public_pl_me(text)'::regprocedure);
  d := replace(d, 'where public.tn_norm_phone(e.guardian_phone) = p.phone', 'where (public.tn_norm_phone(e.guardian_phone) = p.phone or public.tn_norm_phone(e.player_phone) = p.phone)');
  execute d;
  d := pg_get_functiondef('public.public_pl_signup(text,text,text,text,boolean,text)'::regprocedure);
  d := replace(d, 'public.tn_norm_phone(coalesce(e.guardian_phone, (select guardian_phone from public.students where id = e.student_id))) <> ph',
                  '(public.tn_norm_phone(coalesce(e.guardian_phone, (select guardian_phone from public.students where id = e.student_id))) <> ph and public.tn_norm_phone(e.player_phone) <> ph)');
  execute d;
  d := pg_get_functiondef('public.public_pl_reset(text,text,text)'::regprocedure);
  d := replace(d, 'public.tn_norm_phone(e.guardian_phone) <> ph', '(public.tn_norm_phone(e.guardian_phone) <> ph and public.tn_norm_phone(e.player_phone) <> ph)');
  execute d;
end $do$;

-- tn_place: perlawanan kalah mati menggunakan stage 'ko'
-- (dibetulkan terus dalam pangkalan data: coalesce(stage, 'ko') = 'ko')
