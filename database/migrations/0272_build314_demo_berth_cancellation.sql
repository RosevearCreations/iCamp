-- Cancel only saved exercise bookings, never imported stays or live marina inventory.
create table icamp_private.rosevear_berth_cancellations314(
 booking_id uuid primary key,
 request_id uuid not null unique,
 berth_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 boat_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 arrival date not null,
 departure date not null check(departure>arrival),
 night_count integer not null check(night_count>0 and night_count=departure-arrival),
 cancelled_by uuid not null,
 cancelled_at timestamptz not null default statement_timestamp()
);
alter table icamp_private.rosevear_berth_cancellations314 enable row level security;
revoke all on icamp_private.rosevear_berth_cancellations314 from public,icamp_app;
create function icamp_private.guard_rosevear_berth_cancel314() returns trigger language plpgsql set search_path='' as $$
declare available_nights integer; distinct_berths integer; distinct_boats integer; first_night date; last_night date; existing_berth text; existing_boat text;
begin
 if tg_op<>'INSERT' then raise exception 'Berth cancellation history is append-only';end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002' and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo marina unavailable';end if;
 perform booking_id from icamp_private.rosevear_berth_nights293 where booking_id=new.booking_id order by night for update;
 if not found then raise exception 'Saved fictional booking not found';end if;
 select count(*)::int,count(distinct berth_id)::int,count(distinct boat_id)::int,min(night),max(night),min(berth_id),min(boat_id)
 into available_nights,distinct_berths,distinct_boats,first_night,last_night,existing_berth,existing_boat
 from icamp_private.rosevear_berth_nights293 where booking_id=new.booking_id;
 if distinct_berths<>1 or distinct_boats<>1 or available_nights<>last_night-first_night+1
 then raise exception 'Saved stay requires reconciliation';end if;
 new.berth_id:=existing_berth;new.boat_id:=existing_boat;new.arrival:=first_night;new.departure:=last_night+1;new.night_count:=available_nights;
 return new;
end $$;
create trigger guard_rosevear_berth_cancel314 before insert or update or delete on icamp_private.rosevear_berth_cancellations314 for each row execute function icamp_private.guard_rosevear_berth_cancel314();
create function icamp_private.release_rosevear_berth314() returns trigger language plpgsql set search_path='' as $$
declare updated integer;
begin
 delete from icamp_private.rosevear_berth_nights293 where booking_id=new.booking_id;
 get diagnostics updated=row_count;
 if updated<>new.night_count then raise exception 'Cancellation release count mismatch';end if;
 return new;
end $$;
create trigger release_rosevear_berth314 after insert on icamp_private.rosevear_berth_cancellations314 for each row execute function icamp_private.release_rosevear_berth314();
create function icamp_private.guard_rosevear_berth_nights314() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then raise exception 'Saved berth nights cannot be edited';end if;
 if tg_op='DELETE' then
  if not exists(select 1 from icamp_private.rosevear_berth_cancellations314 c where c.booking_id=old.booking_id and c.berth_id=old.berth_id and c.boat_id=old.boat_id and old.night>=c.arrival and old.night<c.departure)
  then raise exception 'Saved berth nights require audited cancellation';end if;
  return old;
 end if;
 if exists(select 1 from icamp_private.rosevear_berth_cancellations314 c where c.booking_id=new.booking_id) then raise exception 'Cancelled booking IDs cannot be reused';end if;
 return new;
end $$;
create trigger guard_rosevear_berth_nights314 before insert or update or delete on icamp_private.rosevear_berth_nights293 for each row execute function icamp_private.guard_rosevear_berth_nights314();
revoke all on function icamp_private.guard_rosevear_berth_cancel314(),icamp_private.release_rosevear_berth314(),icamp_private.guard_rosevear_berth_nights314() from public,icamp_app;
