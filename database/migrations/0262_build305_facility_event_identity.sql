-- Build 305B: optional canonical venue identity for the existing event workflow.
alter table icamp_private.campground_recreation_events
  add column facility_asset_id uuid,
  add constraint recreation_event_facility_scope305_fk
    foreign key (organization_id,campground_id,facility_asset_id)
    references public.operational_assets(organization_id,campground_id,id)
    on delete restrict;
create index recreation_event_facility305_idx
  on icamp_private.campground_recreation_events
  (organization_id,campground_id,facility_asset_id,event_date,start_time,end_time)
  where status='scheduled' and facility_asset_id is not null;

create function icamp_private.guard_event_facility305()
returns trigger language plpgsql security invoker set search_path='' as $$
declare venue record;
begin
  if new.facility_asset_id is null then return new; end if;
  select a.lifecycle_state,a.operating_state into venue
    from public.operational_assets a
    join public.operational_facilities f on f.asset_id=a.id
    where a.id=new.facility_asset_id and a.organization_id=new.organization_id
      and a.campground_id=new.campground_id and a.asset_class='facility'
    for share of a;
  if not found then raise exception 'Event requires an original scoped facility'; end if;
  if new.status='scheduled' and
    (venue.lifecycle_state<>'active' or venue.operating_state<>'operational')
  then raise exception 'Event facility is unavailable for scheduling'; end if;
  return new;
end $$;
create trigger recreation_event_facility305_guard
  before insert or update on icamp_private.campground_recreation_events
  for each row execute function icamp_private.guard_event_facility305();
revoke all on function icamp_private.guard_event_facility305() from public;

create function icamp_private.guard_request_facility305()
returns trigger language plpgsql security invoker set search_path='' as $$
declare venue_id uuid;
begin
  select e.facility_asset_id into venue_id
    from icamp_private.campground_recreation_events e
    where e.id=new.event_id and e.organization_id=new.organization_id
      and e.campground_id=new.campground_id
    for update;
  if venue_id is not null then
    perform 1 from public.operational_assets a
      where a.id=venue_id and a.organization_id=new.organization_id
        and a.campground_id=new.campground_id and a.asset_class='facility'
        and a.lifecycle_state='active' and a.operating_state='operational'
      for share;
    if not found then raise exception 'Event facility is no longer available'; end if;
  end if;
  return new;
end $$;
create trigger recreation_requests_facility305_guard
  before insert on icamp_private.recreation_registration_requests
  for each row execute function icamp_private.guard_request_facility305();
revoke all on function icamp_private.guard_request_facility305() from public;
