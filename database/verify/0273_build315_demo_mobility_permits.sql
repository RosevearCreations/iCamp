do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_mobility_reviews315'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_mobility_reviews315','select,insert,update,delete')
 or has_function_privilege('icamp_app','icamp_private.guard_rosevear_mobility315()','execute')
 then raise exception 'Demo mobility reviews must remain server-only';end if;
end $$;
