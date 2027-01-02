do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_equipment_events309'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_equipment_events309','select,insert,update,delete')
 or has_function_privilege('icamp_app','icamp_private.guard_rosevear_equipment309()','execute')
 then raise exception 'Demo equipment events must remain server-only'; end if;
end $$;
