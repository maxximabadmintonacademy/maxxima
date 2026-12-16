-- v136: status 'archived' untuk permintaan ibu bapa yang tarikhnya sudah lepas
alter table booking_requests drop constraint if exists booking_requests_status_check;
alter table booking_requests add constraint booking_requests_status_check
  check (status = any (array['new','accepted','rejected','cancelled','archived']));

-- pindah rekod yang diarkib tadi (ditanda 'cancelled' sementara) ke 'archived'
update booking_requests set status = 'archived'
 where status = 'cancelled' and admin_note like '%Diarkib: tarikh sudah lepas%';

-- arkib automatik: permintaan 'new' yang tarikh sesinya sudah lepas, atau tiada tarikh & > 30 hari
create or replace function archive_stale_requests() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update booking_requests set status = 'archived', handled_at = now(),
    admin_note = coalesce(admin_note || ' · ', '') || 'Diarkib automatik: tarikh sudah lepas'
   where status = 'new' and (
     coalesce(session_date, from_date) < (now() at time zone 'Asia/Kuala_Lumpur')::date
     or (coalesce(session_date, from_date) is null and created_at < now() - interval '30 days'));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function archive_stale_requests() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('archive-stale-requests') where exists (select 1 from cron.job where jobname = 'archive-stale-requests');
  perform cron.schedule('archive-stale-requests', '5 16 * * *', 'select archive_stale_requests()');   -- 00:05 MYT
end $$;
