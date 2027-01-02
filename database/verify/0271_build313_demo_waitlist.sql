do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_event_waitlist313'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_event_waitlist313','select,insert,update,delete')
 or has_function_privilege('icamp_app','icamp_private.guard_rosevear_waitlist313()','execute')
 then raise exception 'Demo registration history must remain server-only';end if;
end $$;
