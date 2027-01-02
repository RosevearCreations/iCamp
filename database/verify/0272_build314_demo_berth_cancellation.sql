do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_berth_cancellations314'::regclass)
 or has_table_privilege('icamp_app','icamp_private.rosevear_berth_cancellations314','select,insert,update,delete')
 then raise exception 'Demo berth cancellation history must remain server-only';end if;
end $$;
