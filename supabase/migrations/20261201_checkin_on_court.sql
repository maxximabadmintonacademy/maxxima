-- Check in coach: dibuka 20 minit sebelum sesi (bukan 2 jam), gambar wajib — mesti di dalam court & berkasut (arahan head coach 30/11).
update public.settings set value = value || '{"open_min":20}'::jsonb where key = 'checkin' and not (value ? 'open_min');
do $$
declare d text := pg_get_functiondef('public.coach_check_in(uuid,text,text,double precision,double precision,double precision,text)'::regprocedure);
        a text := '  if p_kind = ''in'' then late := round(';
        b text;
begin
  if position(a in d) = 0 then raise exception 'coach_check_in: corak tidak dijumpai'; end if;
  b := '  if p_kind = ''in'' and coalesce(trim(p_photo), '''') = '''' then raise exception ''Gambar di dalam court (berkasut) diperlukan untuk check in.''; end if;' || chr(10) ||
       '  if p_kind = ''in'' and now() < st - make_interval(mins => coalesce(((select value from public.settings where key = ''checkin'') ->> ''open_min'')::int, 20)) then' || chr(10) ||
       '    raise exception ''Check in dibuka % minit sebelum sesi (jam %). Masuk court & pakai kasut dahulu.'', coalesce(((select value from public.settings where key = ''checkin'') ->> ''open_min'')::int, 20),' || chr(10) ||
       '      to_char((st - make_interval(mins => coalesce(((select value from public.settings where key = ''checkin'') ->> ''open_min'')::int, 20))) at time zone ''Asia/Kuala_Lumpur'', ''HH12:MI AM'');' || chr(10) ||
       '  end if;' || chr(10) || a;
  execute replace(d, a, b);
end $$;
do $$
declare d text := pg_get_functiondef('public.run_checkin_alerts()'::regprocedure);
        a text := 'Tiba & check in sebelum ';
begin
  if position(a in d) = 0 then raise exception 'run_checkin_alerts: corak tidak dijumpai'; end if;
  execute replace(d, a, 'Masuk court, pakai kasut badminton & check in (gambar di dalam court) sebelum ');
end $$;
