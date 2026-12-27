-- Fictional cabin. All rows are rolled back in the isolated migration suite.
begin;
do $check$
declare
  org uuid;
  camp uuid;
  section uuid;
  map_id uuid;
  cabin uuid;
  stay uuid;
  first_day date := current_date + 90;
  denied_constraint text;
begin
  insert into public.organizations(name,slug) values('Fictional cottage tests','ci301-org') returning id into org;
  insert into public.campgrounds(organization_id,name,slug,timezone)
    values(org,'Fictional cottage camp','ci301-camp','America/Toronto') returning id into camp;
  insert into public.campground_sections(organization_id,campground_id,name,code,sort_order)
    values(org,camp,'Cottage row','COTT',10) returning id into section;
  insert into icamp_private.campground_map_objects(organization_id,campground_id,object_kind,object_code,display_name,section_id)
    values(org,camp,'cottage','CAB301','Synthetic cabin',section) returning id into map_id;
  insert into public.accommodations(organization_id,campground_id,section_id,map_object_id,accommodation_kind,code,display_name)
    values(org,camp,section,map_id,'rental_cottage','CAB301','Synthetic cabin') returning id into cabin;
  insert into public.rental_cottages(accommodation_id,organization_id,campground_id,stay_limit_nights)
    values(cabin,org,camp,14);
  if (select restriction_blocked from icamp_private.live_accommodation_availability(camp,first_day,first_day+14)
      where accommodation_id=cabin) is distinct from false or
     (select restriction_blocked from icamp_private.live_accommodation_availability(camp,first_day,first_day+15)
      where accommodation_id=cabin) is distinct from true then
    raise exception 'Availability boundary does not match cabin limit';
  end if;
  begin
    insert into public.reservation_holds(organization_id,campground_id,accommodation_id,arrival_date,departure_date,expires_at,hold_key)
      values(org,camp,cabin,first_day,first_day+15,now()+interval '5 minutes','synthetic-301-hold');
    raise exception 'Oversized hold was accepted';
  exception when check_violation then
    get stacked diagnostics denied_constraint = constraint_name;
    if denied_constraint is distinct from 'cottage_stay_limit301' then raise; end if;
  end;
  insert into public.reservations(organization_id,campground_id,accommodation_id,arrival_date,departure_date,status)
    values(org,camp,cabin,first_day,first_day+14,'confirmed') returning id into stay;
  begin
    update public.reservations set departure_date=first_day+15 where id=stay;
    raise exception 'Oversized extension was accepted';
  exception when check_violation then
    get stacked diagnostics denied_constraint = constraint_name;
    if denied_constraint is distinct from 'cottage_stay_limit301' then raise; end if;
  end;
  update public.rental_cottages set stay_limit_nights=7 where accommodation_id=cabin;
  update public.reservations set departure_date=first_day+12 where id=stay;
  update public.reservations set status='cancelled' where id=stay;
  update public.rental_cottages set stay_limit_nights=null where accommodation_id=cabin;
  if (select restriction_blocked from icamp_private.live_accommodation_availability(camp,first_day,first_day+15)
      where accommodation_id=cabin) is distinct from false then
    raise exception 'Removing the cabin limit did not restore normal rules';
  end if;
end $check$;
set constraints all immediate;
rollback;
