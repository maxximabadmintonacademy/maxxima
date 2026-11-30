-- public_trial_submit menolak tarikh > 30 hari ('Slot trial tidak sah'), menyebabkan tempahan Januari gagal. Selaraskan dengan tetingkap borang (120 + 21 hari).
do $$
declare d text := pg_get_functiondef('public.public_trial_submit(text,text,date,text,text,uuid,date,text,text)'::regprocedure);
begin
  if position('p_date > today + 30' in d) = 0 then raise exception 'public_trial_submit: corak tidak dijumpai'; end if;
  execute replace(d, 'p_date > today + 30', 'p_date > today + 141');
end $$;
