-- v134: Pakej baharu / pembaharuan mewarisi cara latihan (tetap/fleksibel) yang disahkan pada pakej sebelum program yang sama.
create or replace function public.trg_pkg_mode_inherit() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare pol text; prev record;
begin
  if new.mode_set_at is not null then return new; end if;
  select mode_policy into pol from public.packages where id = new.package_id;
  if pol in ('fixed', 'flexible') then new.schedule_mode := pol; return new; end if;
  select schedule_mode, mode_set_at into prev from public.student_packages
   where student_id = new.student_id and programme_id = new.programme_id and mode_set_at is not null
   order by created_at desc limit 1;
  if found then new.schedule_mode := prev.schedule_mode; new.mode_set_at := now(); end if;
  return new;
end $$;
drop trigger if exists trg_pkg_mode_inherit on public.student_packages;
create trigger trg_pkg_mode_inherit before insert on public.student_packages for each row execute function public.trg_pkg_mode_inherit();
