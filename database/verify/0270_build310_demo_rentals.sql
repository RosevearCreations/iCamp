do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_rental_events310'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_rental_events310','select,insert,update,delete')
 or has_function_privilege('icamp_app','icamp_private.guard_rosevear_rental310()','execute')
 then raise exception 'Demo rental events must remain server-only'; end if;
end $$;
