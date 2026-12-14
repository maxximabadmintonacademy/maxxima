-- Coach replies to slot availability requests through their own authenticated portal.
-- The coach can only respond to a request assigned to their linked staff record.
create or replace function public.coach_respond_slot_ask(p_ask uuid, p_status text)
returns public.slot_asks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid;
  v_row public.slot_asks;
begin
  if p_status not in ('accepted','declined') then
    raise exception 'Invalid coach response';
  end if;
  v_staff := public.my_staff_id();
  if v_staff is null then
    raise exception 'Coach account is not linked to an active staff record';
  end if;
  update public.slot_asks
     set status = p_status, responded_at = now()
   where id = p_ask
     and coach_id = v_staff
     and status = 'asked'
  returning * into v_row;
  if not found then
    raise exception 'Request not found, not assigned to this coach, or already answered';
  end if;
  return v_row;
end;
$$;
revoke all on function public.coach_respond_slot_ask(uuid,text) from public;
grant execute on function public.coach_respond_slot_ask(uuid,text) to authenticated;
