-- Fictional procurement only. No live inventory, supplier dispatch or financial posting.
create table icamp_private.rosevear_purchase_receipts306 (
  request_id uuid primary key,
  line_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
  material_id text not null check(material_id ~ '^CR-T-MATERIALS-[0-9]+$'),
  quantity integer not null check(quantity between 1 and 1000000),
  recorded_by uuid not null,
  recorded_at timestamptz not null default statement_timestamp()
);
create index rosevear_receipt_line306 on icamp_private.rosevear_purchase_receipts306(line_id);
alter table icamp_private.rosevear_purchase_receipts306 enable row level security;
revoke all on icamp_private.rosevear_purchase_receipts306 from public,icamp_app;
create function icamp_private.guard_rosevear_receipt306() returns trigger
language plpgsql set search_path='' as $$
declare src jsonb; baseline bigint; used bigint; ordered bigint; previous bigint;
begin
  if tg_op<>'INSERT' then raise exception 'Demo receipts are append-only'; end if;
  perform id from public.campgrounds
    where id='a8500000-0000-4000-8000-000000000002'
      and organization_id='a8500000-0000-4000-8000-000000000001'
      and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
  if not found then raise exception 'Demo receiving unavailable'; end if;
  select payload into src from icamp_private.camp_rosevear_operations293
    where fixture_id=new.line_id and section='purchase_order_lines'
      and payload @> '{"fictional":true}' for update;
  if not found or src->>'material_id' is distinct from new.material_id then
    raise exception 'Invalid fictional purchase line';
  end if;
  perform fixture_id from icamp_private.camp_rosevear_operations293
    where fixture_id=src->>'purchase_order_id' and section='purchase_orders'
      and payload @> '{"fictional":true}' and payload->>'status' in ('ordered','partial') for share;
  if not found then raise exception 'Purchase order is closed or unavailable'; end if;
  ordered := (src->>'ordered_qty')::bigint;
  baseline := (src->>'received_qty')::bigint;
  select coalesce(sum((payload->>'quantity')::bigint),0) into previous
    from icamp_private.camp_rosevear_operations293
    where section='purchase_receipts' and payload->>'purchase_order_line_id'=new.line_id;
  select coalesce(sum(quantity),0) into used from icamp_private.rosevear_purchase_receipts306 where line_id=new.line_id;
  if ordered is null or baseline is null or ordered<1 or baseline<0 or baseline>ordered or previous<>baseline then
    raise exception 'Original receipt reconciliation required';
  end if;
  if baseline+used+new.quantity>ordered then raise exception 'Receipt exceeds remaining quantity'; end if;
  return new;
end $$;
create trigger guard_rosevear_receipt306 before insert or update or delete on icamp_private.rosevear_purchase_receipts306
  for each row execute function icamp_private.guard_rosevear_receipt306();
revoke all on function icamp_private.guard_rosevear_receipt306() from public,icamp_app;
