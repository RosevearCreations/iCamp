do $$
begin
 if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_stock_transfers308'::regclass)
    or has_table_privilege('icamp_app','icamp_private.rosevear_stock_transfers308','select,insert,update,delete')
    or has_function_privilege('icamp_app','icamp_private.guard_rosevear_stock308()','execute')
 then raise exception 'Demo transfers must remain server-only'; end if;
end $$;
