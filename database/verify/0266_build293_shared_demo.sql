do $$
declare t regclass;
begin
 foreach t in array array['icamp_private.rosevear_appeal_reviews293'::regclass,'icamp_private.rosevear_berth_nights293'::regclass] loop
 if not (select relrowsecurity from pg_class where oid=t)
 or has_table_privilege('icamp_app',t,'select,insert,update,delete') then
 raise exception 'Shared exercises must remain private';
 end if;
 end loop;
end $$;
