do $$
begin
  if not (select relrowsecurity from pg_class where oid='icamp_private.rosevear_purchase_receipts306'::regclass)
    or has_table_privilege('icamp_app','icamp_private.rosevear_purchase_receipts306','select,insert,update,delete')
    or has_function_privilege('icamp_app','icamp_private.guard_rosevear_receipt306()','execute') then
    raise exception 'Demo receipts must remain server-only';
  end if;
end $$;
