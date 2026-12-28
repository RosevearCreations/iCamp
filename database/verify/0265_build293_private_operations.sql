do $$
begin
  if not (select relrowsecurity from pg_class where oid='icamp_private.camp_rosevear_operations293'::regclass)
    or has_table_privilege('icamp_app','icamp_private.camp_rosevear_operations293','select,insert,update,delete')
    then raise exception 'Simulation rows must remain private'; end if;
end $$;
