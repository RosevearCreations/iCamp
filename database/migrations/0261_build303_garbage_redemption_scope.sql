-- Build 303A: retain immutable issuance and enforce exact single-use pickup scope.
create or replace function icamp_private.guard_garbage_tag_update() returns trigger
 language plpgsql set search_path = '' as $$
begin
 if old.redeemed_at is not null then raise exception 'Redeemed tag is immutable'; end if;
 if (new.id,new.organization_id,new.campground_id,new.sale_id,new.tag_code,
  new.stream,new.price_cents,new.currency_code,new.receipt_reference,
  new.accommodation_id,new.reservation_id,new.issued_by_user_id,new.issued_at)
  is distinct from
  (old.id,old.organization_id,old.campground_id,old.sale_id,old.tag_code,
  old.stream,old.price_cents,old.currency_code,old.receipt_reference,
  old.accommodation_id,old.reservation_id,old.issued_by_user_id,old.issued_at)
 then raise exception 'Issued sale evidence is immutable'; end if;
 if new.redeemed_at is null then raise exception 'Only redemption may update a tag'; end if;
 -- Recheck the exact pickup under a row lock, including when a caller uses
 -- a permitted SQL mutation rather than the application redemption service.
 perform 1 from public.garbage_pickup_requests p
 where p.id=new.redeemed_pickup_id
   and p.organization_id=new.organization_id
   and p.campground_id=new.campground_id
   and p.accommodation_id=new.accommodation_id
   and p.reservation_id is not distinct from new.reservation_id
   and p.stream=new.stream
   and p.service_mode='paid_on_demand'
   and p.state not in ('completed','cancelled')
 for update;
 if not found then
  raise exception 'Tag and open paid pickup must match stream, site and reservation';
 end if;
 return new;
end $$;
