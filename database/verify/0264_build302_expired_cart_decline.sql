-- Isolated copy of a submission whose guest and stay are no longer eligible.
begin;
create temporary table expired_cart302
  (like icamp_private.guest_store_cart_drafts including defaults including constraints)
  on commit drop;
insert into expired_cart302 (organization_id,campground_id,guest_user_id,reservation_id,
  fulfillment_preference,requested_delivery_date,delivery_note,review_state,review_requested_at)
  values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),
    'campsite_delivery',current_date-1,'Original request','submitted',now()-interval '2 days');
create trigger guest_store_cart_guard before insert or update on expired_cart302
  for each row execute function icamp_private.guard_guest_store_cart();
create trigger guest_store_cart_touch before update on expired_cart302
  for each row execute function icamp_private.touch_row();
do $test$
declare
  reviewer uuid := gen_random_uuid();
begin
  begin
    update expired_cart302 set review_state='reviewed',reviewed_by_user_id=reviewer,reviewed_at=now();
    raise exception 'Ineligible cart approved';
  exception when raise_exception then
    if sqlerrm <> 'Only active guest accounts can save carts' then raise; end if;
  end;
  begin
    update expired_cart302 set review_state='declined',reviewed_by_user_id=reviewer,reviewed_at=now(),
      delivery_note='Changed';
    raise exception 'Submitted delivery note changed during decline';
  exception when raise_exception then
    if sqlerrm <> 'Only active guest accounts can save carts' then raise; end if;
  end;
  begin
    update expired_cart302 set review_state='declined',reviewed_by_user_id=reviewer,reviewed_at=now(),
      campground_id=gen_random_uuid();
    raise exception 'Cart moved to a different campground';
  exception when raise_exception then
    if sqlerrm <> 'Store cart tenant and owner cannot change' then raise; end if;
  end;
  update expired_cart302 set review_state='declined',reviewed_by_user_id=reviewer,reviewed_at=now();
  if not exists(select from expired_cart302 where review_state='declined'
     and reviewed_by_user_id=reviewer and row_version=2 and delivery_note='Original request'
     and requested_delivery_date=current_date-1) then
    raise exception 'Decline lost review evidence or original delivery details';
  end if;
end $test$;
rollback;
