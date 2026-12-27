create or replace function icamp_private.guard_guest_store_cart()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if row(new.organization_id,new.campground_id,new.guest_user_id)
       is distinct from row(old.organization_id,old.campground_id,old.guest_user_id) then
      raise exception 'Store cart tenant and owner cannot change';
    end if;
    -- Closing a pending request does not authorize fulfillment. Preserve
    -- the submitted details even after checkout or account deactivation.
    if old.review_state='submitted' and new.review_state='declined'
       and new.reviewed_by_user_id is not null and new.reviewed_at is not null
       and (to_jsonb(old) - array['review_state','reviewed_by_user_id','reviewed_at'])
         = (to_jsonb(new) - array['review_state','reviewed_by_user_id','reviewed_at'])
    then
      return new;
    end if;
  end if;
  if not exists (select 1 from icamp_private.user_accounts u
    where u.id=new.guest_user_id and u.account_type='guest' and u.account_state='active') then
    raise exception 'Only active guest accounts can save carts';
  end if;
  if new.reservation_id is not null and not exists (
    select 1 from public.reservations r where r.id=new.reservation_id
      and r.organization_id=new.organization_id and r.campground_id=new.campground_id
      and r.guest_user_id=new.guest_user_id and r.status in ('confirmed','checked_in')
  ) then
    raise exception 'Cart reservation ownership or state is not eligible';
  end if;
  if new.fulfillment_preference='campsite_delivery' and not exists (
    select 1 from public.reservations r
    join public.campgrounds c on c.id=r.campground_id
    where r.id=new.reservation_id and r.guest_user_id=new.guest_user_id
      and r.organization_id=new.organization_id and r.campground_id=new.campground_id
      and new.requested_delivery_date>=r.arrival_date
      and new.requested_delivery_date<r.departure_date
      and new.requested_delivery_date>=(statement_timestamp() at time zone c.timezone)::date
  ) then
    raise exception 'Campsite delivery preference must cover an eligible stay date';
  end if;
  if new.review_state='submitted' and not exists (
    select 1 from icamp_private.guest_store_cart_lines where cart_id=new.id
  ) then
    raise exception 'Cannot request staff review for an empty cart';
  end if;
  return new;
end $$;
