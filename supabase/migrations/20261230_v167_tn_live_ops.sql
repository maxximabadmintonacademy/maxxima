-- v167: Operasi hari kejohanan — jadual court, panggilan automatik, skor umpire secara langsung, notifikasi push pemain.
alter table public.tournaments
  add column if not exists courts int default 10,
  add column if not exists rest_min int default 10,
  add column if not exists slot_min int default 20,
  add column if not exists best_of int default 1,
  add column if not exists ump_key text,
  add column if not exists call2_min int default 3,
  add column if not exists last_min int default 6,
  add column if not exists wo_min int default 10,
  add column if not exists live_ops boolean default false;
update public.tournaments set ump_key = encode(gen_random_bytes(5), 'hex') where ump_key is null;
alter table public.tournaments alter column ump_key set default encode(gen_random_bytes(5), 'hex');

alter table public.tournament_matches
  add column if not exists seq int,
  add column if not exists call_stage int not null default 0,
  add column if not exists called_at timestamptz,
  add column if not exists present_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists games jsonb not null default '[]'::jsonb,
  add column if not exists pts_a int not null default 0,
  add column if not exists pts_b int not null default 0,
  add column if not exists rally text not null default '',
  add column if not exists decided uuid,
  add column if not exists soon_at timestamptz;

create table if not exists public.tournament_calls (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id uuid references public.tournament_matches(id) on delete cascade,
  stage int not null,            -- 0 bersedia, 1 1st call, 2 2nd call, 3 last call, 4 walkover boleh diberi, 5 court kosong / keputusan
  court text, msg text,
  created_at timestamptz not null default now(),
  pushed_at timestamptz, announced_at timestamptz);
create index if not exists tcalls_t_idx on public.tournament_calls(tournament_id, created_at desc);
alter table public.tournament_calls enable row level security;
drop policy if exists admin_all on public.tournament_calls;
create policy admin_all on public.tournament_calls for all using (public.is_admin()) with check (public.is_admin());

create table if not exists public.tn_push_subs (
  endpoint text primary key,
  entry_id uuid not null references public.tournament_entries(id) on delete cascade,
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now(), last_ok_at timestamptz);
create index if not exists tnps_entry_idx on public.tn_push_subs(entry_id);
alter table public.tn_push_subs enable row level security;
drop policy if exists admin_all on public.tn_push_subs;
create policy admin_all on public.tn_push_subs for all using (public.is_admin()) with check (public.is_admin());

-- ===== Pembantu =====
create or replace function public.tn_entry_label(p uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce(x.player_name, s.full_name) || coalesce(' / ' || coalesce(x.partner_name, ps.full_name), '')
  from public.tournament_entries x left join public.students s on s.id = x.student_id left join public.students ps on ps.id = x.partner_id where x.id = p
$f$;
create or replace function public.tn_names(p uuid) returns text[] language sql stable security definer set search_path to 'public' as $f$
  select coalesce(array_remove(array[lower(trim(coalesce(x.player_name, s.full_name))), lower(trim(coalesce(x.partner_name, ps.full_name)))], null), '{}')
  from public.tournament_entries x left join public.students s on s.id = x.student_id left join public.students ps on ps.id = x.partner_id where x.id = p
$f$;
create or replace function public.tn_mnames(m public.tournament_matches) returns text[] language sql stable as $f$
  select coalesce(public.tn_names(m.entry_a), '{}') || coalesce(public.tn_names(m.entry_b), '{}')
$f$;

-- Rekod panggilan (pencetus menghantar push kepada pemain)
create or replace function public.tn_call(p_m uuid, p_stage int) returns void language plpgsql security definer set search_path to 'public' as $f$
declare m public.tournament_matches; c public.tournament_categories;
begin
  select * into m from public.tournament_matches where id = p_m;
  select * into c from public.tournament_categories where id = m.category_id;
  insert into public.tournament_calls(tournament_id, match_id, stage, court, msg)
  values (c.tournament_id, m.id, p_stage, m.court, public.tn_entry_label(m.entry_a) || '  vs  ' || public.tn_entry_label(m.entry_b) || ' · ' || c.name || ' · ' || coalesce(m.round_label, ''));
  if p_stage between 1 and 3 then
    update public.tournament_matches set call_stage = p_stage, called_at = case when p_stage = 1 then now() else called_at end where id = p_m;
  end if;
end $f$;

create or replace function public.trg_tcall_push() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.stage between 0 and 3 then
    begin
      perform net.http_post(url := 'https://zcvsvjfmfeakgjbqbthg.supabase.co/functions/v1/push',
        body := jsonb_build_object('action', 'tn', 'call_id', new.id), headers := jsonb_build_object('Content-Type', 'application/json'));
    exception when others then null; end;
  end if;
  return new;
end $f$;
drop trigger if exists tcall_push on public.tournament_calls;
create trigger tcall_push after insert on public.tournament_calls for each row execute function public.trg_tcall_push();

-- Susunan perlawanan (order of play) + anggaran masa
create or replace function public.tn_schedule(p_t uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; n int;
begin
  if not public.is_admin() then raise exception 'Admin sahaja.'; end if;
  select * into t from public.tournaments where id = p_t;
  with r as (
    select m.id, m.round_no, m.match_no, c.name, c.birth_from,
           (select max(x.round_no) from public.tournament_matches x where x.category_id = m.category_id) tot
    from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
    where c.tournament_id = p_t and m.status = 'pending' and m.call_stage = 0),
  o as (select id, row_number() over (order by (round_no - tot), birth_from desc nulls last, name, match_no) rn from r)
  update public.tournament_matches m set seq = o.rn, play_date = coalesce(m.play_date, t.start_date),
         play_time = (coalesce(t.start_time, '09:00')::time + make_interval(mins => ((o.rn - 1) / greatest(coalesce(t.courts, 10), 1))::int * coalesce(t.slot_min, 20)))
  from o where m.id = o.id;
  get diagnostics n = row_count;
  return n;
end $f$;

-- Isi court kosong dengan perlawanan seterusnya yang sedia (pemain cukup rehat & tidak sedang bermain)
create or replace function public.tn_assign(p_t uuid) returns int language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; ct int; m public.tournament_matches; busy text[]; n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('tn_assign' || p_t::text));
  select * into t from public.tournaments where id = p_t;
  if not coalesce(t.live_ops, false) then return 0; end if;
  for ct in 1..coalesce(t.courts, 10) loop
    if exists (select 1 from public.tournament_matches mm join public.tournament_categories cc on cc.id = mm.category_id
               where cc.tournament_id = p_t and mm.status = 'pending' and mm.call_stage > 0 and mm.court = ct::text) then continue; end if;
    select coalesce(array_agg(distinct z), '{}') into busy from (
      select unnest(public.tn_mnames(mm)) z from public.tournament_matches mm join public.tournament_categories cc on cc.id = mm.category_id
      where cc.tournament_id = p_t and mm.status = 'pending' and mm.call_stage > 0) q;
    select mm.* into m from public.tournament_matches mm join public.tournament_categories cc on cc.id = mm.category_id
     where cc.tournament_id = p_t and mm.status = 'pending' and mm.call_stage = 0 and mm.entry_a is not null and mm.entry_b is not null
       and not (public.tn_mnames(mm) && busy)
       and not exists (select 1 from public.tournament_matches pm join public.tournament_categories pc on pc.id = pm.category_id
                       where pc.tournament_id = p_t and pm.status = 'done' and pm.ended_at > now() - make_interval(mins => coalesce(t.rest_min, 10))
                         and public.tn_mnames(pm) && public.tn_mnames(mm))
     order by mm.seq nulls last, mm.round_no, mm.match_no limit 1;
    if not found then exit; end if;
    update public.tournament_matches set court = ct::text, present_at = null where id = m.id;
    perform public.tn_call(m.id, 1);
    n := n + 1;
  end loop;
  -- Notis "bersedia" kepada pemain yang berada dalam giliran seterusnya
  for m in select mm.* from public.tournament_matches mm join public.tournament_categories cc on cc.id = mm.category_id
           where cc.tournament_id = p_t and mm.status = 'pending' and mm.call_stage = 0 and mm.entry_a is not null and mm.entry_b is not null
           order by mm.seq nulls last, mm.round_no, mm.match_no limit coalesce(t.courts, 10) loop
    if m.soon_at is null then update public.tournament_matches set soon_at = now() where id = m.id; perform public.tn_call(m.id, 0); end if;
  end loop;
  return n;
end $f$;

-- Setiap minit: 2nd call, last call, notis walkover, isi court kosong
create or replace function public.tn_tick() returns void language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; m public.tournament_matches;
begin
  for t in select * from public.tournaments where live_ops loop
    for m in select mm.* from public.tournament_matches mm join public.tournament_categories cc on cc.id = mm.category_id
             where cc.tournament_id = t.id and mm.status = 'pending' and mm.call_stage between 1 and 3 and mm.present_at is null and mm.started_at is null loop
      if m.call_stage = 1 and m.called_at < now() - make_interval(mins => coalesce(t.call2_min, 3)) then perform public.tn_call(m.id, 2);
      elsif m.call_stage = 2 and m.called_at < now() - make_interval(mins => coalesce(t.last_min, 6)) then perform public.tn_call(m.id, 3);
      elsif m.call_stage = 3 and m.called_at < now() - make_interval(mins => coalesce(t.wo_min, 10))
            and not exists (select 1 from public.tournament_calls k where k.match_id = m.id and k.stage = 4) then perform public.tn_call(m.id, 4);
      end if;
    end loop;
    perform public.tn_assign(t.id);
  end loop;
end $f$;

-- Kira semula skor dari jujukan rally ('a'/'b'): satu set ke points_to, tiada setting (mata ke-points_to menang)
create or replace function public.tn_replay(p_rally text, p_to int, p_best int, out games jsonb, out pa int, out pb int, out wa int, out wb int) language plpgsql immutable as $f$
declare ch text; need int := (coalesce(p_best, 1) / 2) + 1;
begin
  games := '[]'::jsonb; pa := 0; pb := 0; wa := 0; wb := 0;
  foreach ch in array regexp_split_to_array(coalesce(p_rally, ''), '') loop
    if ch = '' or wa >= need or wb >= need then continue; end if;
    if ch = 'a' then pa := pa + 1; elsif ch = 'b' then pb := pb + 1; end if;
    if pa >= p_to or pb >= p_to then
      games := games || jsonb_build_array(jsonb_build_array(pa, pb));
      if pa > pb then wa := wa + 1; else wb := wb + 1; end if;
      pa := 0; pb := 0;
    end if;
  end loop;
end $f$;

-- Tamatkan perlawanan, naikkan pemenang, isi court
create or replace function public.tn_finalize(p_m uuid, p_winner uuid, p_status text, p_score text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare m public.tournament_matches; nx public.tournament_matches; tid uuid;
begin
  select * into m from public.tournament_matches where id = p_m for update;
  if m.status <> 'pending' then raise exception 'Perlawanan sudah tamat.'; end if;
  update public.tournament_matches set status = p_status, winner = p_winner, score_text = p_score, ended_at = now(), decided = null, call_stage = 0 where id = p_m;
  select * into nx from public.tournament_matches where category_id = m.category_id and round_no = m.round_no + 1 and match_no = ceil(m.match_no / 2.0)::int and stage is not distinct from m.stage;
  if found then
    if m.match_no % 2 = 1 then update public.tournament_matches set entry_a = p_winner where id = nx.id;
    else update public.tournament_matches set entry_b = p_winner where id = nx.id; end if;
  end if;
  select c.tournament_id into tid from public.tournament_categories c where c.id = m.category_id;
  insert into public.tournament_calls(tournament_id, match_id, stage, court, msg)
  values (tid, m.id, 5, m.court, 'Keputusan: ' || public.tn_entry_label(p_winner) || ' menang ' || coalesce(p_score, '') || ' — Court ' || coalesce(m.court, '?') || ' kini kosong');
  perform public.tn_assign(tid);
end $f$;

-- ===== Umpire (pautan dengan kunci) =====
create or replace function public.tn_ump_ok(p_m uuid, p_key text) returns public.tournaments language plpgsql stable security definer set search_path to 'public' as $f$
declare t public.tournaments;
begin
  select tt.* into t from public.tournaments tt join public.tournament_categories c on c.tournament_id = tt.id join public.tournament_matches m on m.category_id = c.id where m.id = p_m;
  if t.id is null or (t.ump_key is distinct from p_key and not public.is_admin()) then raise exception 'Pautan umpire tidak sah.'; end if;
  return t;
end $f$;

create or replace function public.tn_match_json(p_m uuid) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object('id', m.id, 'cat', c.name, 'round', m.round_label, 'no', m.match_no, 'court', m.court, 'seq', m.seq,
    'a', public.tn_entry_label(m.entry_a), 'b', public.tn_entry_label(m.entry_b), 'entry_a', m.entry_a, 'entry_b', m.entry_b,
    'club_a', (select club from public.tournament_entries where id = m.entry_a), 'club_b', (select club from public.tournament_entries where id = m.entry_b),
    'pts_a', m.pts_a, 'pts_b', m.pts_b, 'games', m.games, 'rally', m.rally, 'status', m.status, 'winner', m.winner, 'decided', m.decided, 'score', m.score_text,
    'call_stage', m.call_stage, 'called_at', m.called_at, 'present_at', m.present_at, 'started_at', m.started_at, 'ended_at', m.ended_at,
    'play_time', m.play_time)
  from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id where m.id = p_m
$f$;

create or replace function public.tn_ump_state(p_slug text, p_key text, p_court text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare t public.tournaments; cur uuid; nxt uuid;
begin
  select * into t from public.tournaments where slug = p_slug;
  if t.id is null or (t.ump_key is distinct from p_key and not public.is_admin()) then raise exception 'Pautan umpire tidak sah.'; end if;
  select m.id into cur from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
   where c.tournament_id = t.id and m.status = 'pending' and m.call_stage > 0 and m.court = p_court order by m.called_at limit 1;
  return jsonb_build_object('t', jsonb_build_object('name', t.name, 'points_to', coalesce(t.points_to, 21), 'best_of', coalesce(t.best_of, 1), 'courts', t.courts, 'live_ops', t.live_ops,
           'interval', case when coalesce(t.points_to, 21) >= 30 then 15 else 11 end),
    'match', case when cur is null then null else public.tn_match_json(cur) end, 'now', now());
end $f$;

create or replace function public.tn_ump_point(p_m uuid, p_key text, p_side text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare t public.tournaments; m public.tournament_matches; r text; g record; need int;
begin
  t := public.tn_ump_ok(p_m, p_key);
  select * into m from public.tournament_matches where id = p_m for update;
  if m.status <> 'pending' then raise exception 'Perlawanan sudah tamat.'; end if;
  if m.call_stage = 0 then raise exception 'Perlawanan ini belum dipanggil ke court.'; end if;
  need := (coalesce(t.best_of, 1) / 2) + 1;
  r := m.rally;
  if p_side = 'undo' then r := left(r, greatest(length(r) - 1, 0));
  elsif p_side in ('a', 'b') then
    if m.decided is not null then raise exception 'Perlawanan sudah selesai — sahkan keputusan atau tekan Undo.'; end if;
    r := r || p_side;
  else raise exception 'Tindakan tidak sah.'; end if;
  select * into g from public.tn_replay(r, coalesce(t.points_to, 21), t.best_of);
  update public.tournament_matches set rally = r, games = g.games, pts_a = g.pa, pts_b = g.pb,
    started_at = coalesce(started_at, now()), present_at = coalesce(present_at, now()),
    decided = case when g.wa >= need then entry_a when g.wb >= need then entry_b else null end
  where id = p_m;
  return public.tn_match_json(p_m);
end $f$;

create or replace function public.tn_ump_present(p_m uuid, p_key text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
begin
  perform public.tn_ump_ok(p_m, p_key);
  update public.tournament_matches set present_at = coalesce(present_at, now()) where id = p_m and status = 'pending';
  return public.tn_match_json(p_m);
end $f$;

create or replace function public.tn_ump_finish(p_m uuid, p_key text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare m public.tournament_matches; sc text;
begin
  perform public.tn_ump_ok(p_m, p_key);
  select * into m from public.tournament_matches where id = p_m;
  if m.decided is null then raise exception 'Perlawanan belum selesai.'; end if;
  select string_agg((x->>0) || '-' || (x->>1), ', ') into sc from jsonb_array_elements(m.games) x;
  perform public.tn_finalize(p_m, m.decided, 'done', sc);
  return public.tn_match_json(p_m);
end $f$;

create or replace function public.tn_ump_walkover(p_m uuid, p_key text, p_winner text) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare m public.tournament_matches;
begin
  perform public.tn_ump_ok(p_m, p_key);
  select * into m from public.tournament_matches where id = p_m;
  perform public.tn_finalize(p_m, case p_winner when 'a' then m.entry_a when 'b' then m.entry_b end, 'walkover', 'W/O');
  return public.tn_match_json(p_m);
end $f$;

-- ===== Meja kawalan (admin) =====
create or replace function public.tn_live(p_t uuid, p_on boolean) returns int language plpgsql security definer set search_path to 'public' as $f$
begin
  if not public.is_admin() then raise exception 'Admin sahaja.'; end if;
  update public.tournaments set live_ops = p_on where id = p_t;
  if p_on then
    if not exists (select 1 from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id where c.tournament_id = p_t and m.seq is not null) then
      perform public.tn_schedule(p_t);
    end if;
    return public.tn_assign(p_t);
  end if;
  return 0;
end $f$;

create or replace function public.tn_desk_act(p_m uuid, p_act text, p_val text default null) returns void language plpgsql security definer set search_path to 'public' as $f$
declare m public.tournament_matches; tid uuid;
begin
  if not public.is_admin() then raise exception 'Admin sahaja.'; end if;
  select * into m from public.tournament_matches where id = p_m;
  select tournament_id into tid from public.tournament_categories where id = m.category_id;
  if p_act = 'recall' then perform public.tn_call(p_m, least(greatest(m.call_stage, 0) + 1, 3));
  elsif p_act = 'present' then update public.tournament_matches set present_at = coalesce(present_at, now()) where id = p_m;
  elsif p_act = 'unassign' then update public.tournament_matches set call_stage = 0, court = null, called_at = null, present_at = null,
      seq = (select coalesce(max(x.seq), 0) + 1 from public.tournament_matches x join public.tournament_categories c on c.id = x.category_id where c.tournament_id = tid) where id = p_m and status = 'pending' and started_at is null;
  elsif p_act = 'court' then update public.tournament_matches set court = p_val where id = p_m;
  elsif p_act = 'first' then update public.tournament_matches set seq = (select coalesce(min(seq), 1) - 1 from public.tournament_matches x join public.tournament_categories c on c.id = x.category_id where c.tournament_id = tid) where id = p_m;
  elsif p_act = 'wo_a' then perform public.tn_finalize(p_m, m.entry_a, 'walkover', 'W/O');
  elsif p_act = 'wo_b' then perform public.tn_finalize(p_m, m.entry_b, 'walkover', 'W/O');
  else raise exception 'Tindakan tidak sah.'; end if;
  if p_act in ('unassign', 'first') then perform public.tn_assign(tid); end if;
end $f$;

create or replace function public.tn_announce(p_call uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not public.is_admin() then raise exception 'Admin sahaja.'; end if;
  if p_call is null then update public.tournament_calls set announced_at = now() where announced_at is null;
  else update public.tournament_calls set announced_at = now() where id = p_call; end if;
end $f$;

-- ===== Awam: papan langsung (court, giliran, panggilan, keputusan) =====
create or replace function public.public_tn_live(p_slug text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare t public.tournaments; adm boolean := public.is_admin();
begin
  select * into t from public.tournaments where slug = p_slug and (public_page or adm);
  if t.id is null then return null; end if;
  if not (t.draw_public or t.live_ops or t.status in ('ongoing', 'completed', 'closed') or adm) then return jsonb_build_object('t', jsonb_build_object('name', t.name), 'hidden', true); end if;
  return jsonb_build_object(
    't', jsonb_build_object('id', t.id, 'name', t.name, 'courts', coalesce(t.courts, 10), 'live_ops', t.live_ops, 'points_to', t.points_to, 'status', t.status,
          'call2_min', t.call2_min, 'last_min', t.last_min, 'wo_min', t.wo_min, 'ump_key', case when adm then t.ump_key end),
    'active', coalesce((select jsonb_agg(public.tn_match_json(m.id) order by m.court::int) from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
                        where c.tournament_id = t.id and m.status = 'pending' and m.call_stage > 0 and m.court ~ '^\d+$'), '[]'::jsonb),
    'queue', coalesce((select jsonb_agg(q.j order by q.rn) from (select public.tn_match_json(m.id) j, row_number() over (order by m.seq nulls last, m.round_no, m.match_no) rn from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
                        where c.tournament_id = t.id and m.status = 'pending' and m.call_stage = 0 and m.entry_a is not null and m.entry_b is not null order by m.seq nulls last, m.round_no, m.match_no limit 40) q), '[]'::jsonb),
    'done', coalesce((select jsonb_agg(d.j order by d.e desc) from (select public.tn_match_json(m.id) j, m.ended_at e from public.tournament_matches m join public.tournament_categories c on c.id = m.category_id
                        where c.tournament_id = t.id and m.status = 'done' and m.ended_at is not null order by m.ended_at desc limit 15) d), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'stage', k.stage, 'court', k.court, 'msg', k.msg, 'at', k.created_at, 'announced', k.announced_at, 'match_id', k.match_id) order by k.created_at desc)
                        from (select * from public.tournament_calls where tournament_id = t.id and (adm or stage between 1 and 3) order by created_at desc limit case when adm then 60 else 12 end) k), '[]'::jsonb),
    'now', now());
end $f$;

-- Pemain melanggan notifikasi push (disahkan dengan no. rujukan + no. WhatsApp)
create or replace function public.public_tn_push_sub(p_ref text, p_phone text, p_sub jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare e public.tournament_entries; ph text;
begin
  select * into e from public.tournament_entries where ref_code = upper(trim(p_ref));
  if e.id is null then raise exception 'No. rujukan tidak dijumpai.'; end if;
  ph := coalesce(e.guardian_phone, (select guardian_phone from public.students where id = e.student_id), '');
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 8 or right(regexp_replace(ph, '\D', '', 'g'), 8) <> right(regexp_replace(p_phone, '\D', '', 'g'), 8) then
    raise exception 'No. WhatsApp tidak sepadan dengan pendaftaran.'; end if;
  if coalesce(p_sub->>'endpoint', '') !~ '^https://' or coalesce(p_sub#>>'{keys,p256dh}', '') = '' or coalesce(p_sub#>>'{keys,auth}', '') = '' then raise exception 'Langganan tidak sah.'; end if;
  insert into public.tn_push_subs(endpoint, entry_id, p256dh, auth) values (p_sub->>'endpoint', e.id, p_sub#>>'{keys,p256dh}', p_sub#>>'{keys,auth}')
  on conflict (endpoint) do update set entry_id = excluded.entry_id, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true, 'count', (select count(*) from public.tn_push_subs where entry_id = e.id));
end $f$;

grant execute on function public.tn_ump_state(text, text, text), public.tn_ump_point(uuid, text, text), public.tn_ump_present(uuid, text),
  public.tn_ump_finish(uuid, text), public.tn_ump_walkover(uuid, text, text), public.public_tn_live(text), public.public_tn_push_sub(text, text, jsonb) to anon, authenticated;
grant execute on function public.tn_schedule(uuid), public.tn_assign(uuid), public.tn_live(uuid, boolean), public.tn_desk_act(uuid, text, text), public.tn_announce(uuid) to authenticated;
revoke execute on function public.tn_call(uuid, int), public.tn_finalize(uuid, uuid, text, text), public.tn_tick() from anon, authenticated, public;

do $c$ begin
  perform cron.unschedule('tn-tick') where exists (select 1 from cron.job where jobname = 'tn-tick');
  perform cron.schedule('tn-tick', '* * * * *', 'select public.tn_tick()');
exception when others then raise notice 'cron: %', sqlerrm; end $c$;

-- Urus setia (official) juga boleh guna meja kawalan; keputusan walkover dipapar dalam senarai keputusan.
do $do$
declare f text; d text;
begin
  foreach f in array array['public.tn_schedule(uuid)','public.tn_live(uuid,boolean)','public.tn_desk_act(uuid,text,text)','public.tn_announce(uuid)','public.tn_ump_ok(uuid,text)','public.tn_ump_state(text,text,text)','public.public_tn_live(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := replace(d, 'public.is_admin()', '(public.is_admin() or public.is_official())');
    d := replace(d, $$m.status = 'done' and m.ended_at is not null$$, $$m.status in ('done', 'walkover') and m.ended_at is not null$$);
    execute d;
  end loop;
end $do$;
