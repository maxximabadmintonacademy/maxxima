-- v174: pemain yang kalah walkover (tidak hadir) tidak dapat mata kedudukan; dapat mata 'bermain' hanya jika sudah bermain perlawanan lain.
create or replace function public.tn_entry_points(p_entry uuid, p_rules jsonb) returns int language sql stable security definer set search_path to 'public' as $f$
  with e as (select id, category_id, status, pay_status from public.tournament_entries where id = p_entry),
  ko as (select m.* from public.tournament_matches m, e where m.category_id = e.category_id and coalesce(m.stage, 'ko') = 'ko'),
  mx as (select max(round_no) r from ko),
  pl as (select public.tn_place(p_entry) p),
  played as (select exists (select 1 from ko where ko.status = 'done' and p_entry in (ko.entry_a, ko.entry_b)) v),
  wolost as (select exists (select 1 from ko where ko.status = 'walkover' and p_entry in (ko.entry_a, ko.entry_b) and ko.winner is distinct from p_entry) v)
  select case
    when (select status from e) = 'withdrawn' then 0
    when (select v from wolost) then case when (select v from played) then coalesce((p_rules->>'play')::int, 10) else 0 end
    when (select p from pl) = 1 then coalesce((p_rules->>'1')::int, 100)
    when (select p from pl) = 2 then coalesce((p_rules->>'2')::int, 70)
    when (select p from pl) = 3 then coalesce((p_rules->>'3')::int, 50)
    when exists (select 1 from ko, mx where ko.round_no = mx.r - 2 and mx.r > 2 and ko.status in ('done','walkover') and p_entry in (ko.entry_a, ko.entry_b) and ko.winner <> p_entry
                 and ko.entry_a is not null and ko.entry_b is not null) then coalesce((p_rules->>'qf')::int, 30)
    when (select v from played) then coalesce((p_rules->>'play')::int, 10)
    else 0 end
$f$;
