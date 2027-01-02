do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_wifi_events316'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_wifi_events316','select,insert,update,delete')
 or has_function_privilege('icamp_app','icamp_private.guard_rosevear_wifi316()','execute')
 then raise exception 'Demo Wi-Fi events must remain server-only';end if;
end $$;
