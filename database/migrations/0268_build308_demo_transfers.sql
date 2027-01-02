-- Fictional stock allocation only; source receipts remain immutable.
create table icamp_private.rosevear_stock_transfers308 (
 request_id uuid primary key,
 material_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 from_bin text not null check(from_bin in ('central','maintenance','camp_store')),
 to_bin text not null check(to_bin in ('central','maintenance','camp_store')),
 quantity integer not null check(quantity between 1 and 1000000),
 recorded_by uuid not null,
 recorded_at timestamptz not null default statement_timestamp(),
 check(from_bin<>to_bin)
);
alter table icamp_private.rosevear_stock_transfers308 enable row level security;
revoke all on icamp_private.rosevear_stock_transfers308 from public,icamp_app;
create index rosevear_stock_transfer_material308 on icamp_private.rosevear_stock_transfers308(material_id);
create function icamp_private.guard_rosevear_stock308() returns trigger language plpgsql set search_path='' as $$
declare src jsonb; opening bigint; baseline bigint; additions bigint; allocated bigint; balance bigint;
begin
 if tg_op<>'INSERT' then raise exception 'Stock transfers are append-only'; end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002'
  and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample'
  and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo inventory unavailable'; end if;
 select payload into src from icamp_private.camp_rosevear_operations293
  where fixture_id=new.material_id and section='materials' and payload @> '{"fictional":true}' for update;
 if not found then raise exception 'Invalid fictional material'; end if;
 select coalesce(sum((payload->>'quantity_delta')::bigint) filter(where payload->>'kind'='opening'),0),
  coalesce(sum((payload->>'quantity_delta')::bigint),0) into opening,baseline
  from icamp_private.camp_rosevear_operations293 where section='stock_movements' and payload->>'material_id'=new.material_id;
 if (src->>'opening_qty')::bigint is distinct from opening or (src->>'closing_qty')::bigint is distinct from baseline or baseline<0
 then raise exception 'Imported stock reconciliation required'; end if;
 select coalesce(sum(quantity),0) into additions from icamp_private.rosevear_purchase_receipts306 where material_id=new.material_id;
 select coalesce(sum(case when to_bin=new.from_bin then quantity else 0 end
  -case when from_bin=new.from_bin then quantity else 0 end),0) into allocated
  from icamp_private.rosevear_stock_transfers308 where material_id=new.material_id;
 balance:=allocated+case when new.from_bin='central' then baseline+additions else 0 end;
 if balance<new.quantity then raise exception 'Transfer exceeds available stock'; end if;
 return new;
end $$;
create trigger guard_rosevear_stock308 before insert or update or delete on icamp_private.rosevear_stock_transfers308
 for each row execute function icamp_private.guard_rosevear_stock308();
revoke all on function icamp_private.guard_rosevear_stock308() from public,icamp_app;
