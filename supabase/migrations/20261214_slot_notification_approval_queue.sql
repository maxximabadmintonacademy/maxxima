-- Owner-reviewed in-app notification queue for slot operations.
create table if not exists public.slot_notification_queue (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  title text not null,
  body text not null,
  student_ids uuid[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','sent','cancelled')),
  created_by uuid default auth.uid() references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  sent_at timestamptz,
  recipient_count integer
);
create index if not exists slot_notification_queue_status_created_idx
  on public.slot_notification_queue(status,created_at desc);
alter table public.slot_notification_queue enable row level security;
revoke all on public.slot_notification_queue from public, anon;
grant select, insert, update, delete on public.slot_notification_queue to authenticated;
drop policy if exists slot_notification_queue_admin_all on public.slot_notification_queue;
create policy slot_notification_queue_admin_all
  on public.slot_notification_queue for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create or replace function public.admin_send_slot_notification(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.slot_notification_queue;
  v_count integer;
begin
  if not public.is_admin() then raise exception 'Hanya admin boleh meluluskan notifikasi.'; end if;
  select * into v_row from public.slot_notification_queue where id=p_id for update;
  if not found or v_row.status <> 'draft' then
    raise exception 'Draf notifikasi tidak ditemui atau sudah diproses.';
  end if;
  if nullif(btrim(v_row.title),'') is null or nullif(btrim(v_row.body),'') is null or coalesce(cardinality(v_row.student_ids),0)=0 then
    raise exception 'Tajuk, mesej dan penerima wajib lengkap.';
  end if;
  v_count := public.admin_notify_parents(v_row.student_ids,v_row.title,v_row.body,'jadual');
  if v_count < 1 then raise exception 'Tiada akaun ibu bapa yang boleh menerima notifikasi.'; end if;
  update public.slot_notification_queue
     set status='sent', approved_by=auth.uid(), approved_at=now(), sent_at=now(), recipient_count=v_count
   where id=p_id;
  return v_count;
end;
$$;
revoke all on function public.admin_send_slot_notification(uuid) from public, anon;
grant execute on function public.admin_send_slot_notification(uuid) to authenticated;
