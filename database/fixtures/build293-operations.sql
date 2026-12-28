-- Build with scripts/build293-operations.mjs. Never run against an active tenant.
do $operations293$
declare
  camp constant uuid := 'a8500000-0000-4000-8000-000000000002';
  org constant uuid := 'a8500000-0000-4000-8000-000000000001';
  src constant jsonb := @@SETS@@;
  keys293 constant jsonb := @@KEYS@@;
  equipment293 constant jsonb := @@EQUIPMENT@@;
  digest293 constant text := '7a6b80ef89fc214fa4cd558376cc9f5e6a8ce94107b8c5fd91dfb4ee88b423b1';
  rec record;
  v jsonb;
  uid uuid;
  target uuid;
  added int;
begin
  perform pg_advisory_xact_lock(hashtext(camp::text||':operational-equipment293'));
  perform 1 from public.campgrounds c join icamp_private.camp_rosevear_blueprint293 b
    on b.campground_id=c.id and b.organization_id=c.organization_id
    where c.id=camp and c.organization_id=org and c.slug='camp-rosevear-sample'
      and c.lifecycle_state='inactive' and c.archived_at is null
      and b.source_sha256='37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb'
    for update of c,b;
  if not found then raise exception 'Inactive private sample required'; end if;

  insert into icamp_private.camp_rosevear_operations293
    (organization_id,campground_id,fixture_id,section,source_name,payload)
  select org,camp,item->>'id',s.key,d.key,item from jsonb_each(src) d
    cross join lateral jsonb_each(d.value) s cross join lateral jsonb_array_elements(s.value) item
  on conflict(fixture_id) do nothing;
  get diagnostics added = row_count;
  if (select count(*) from icamp_private.camp_rosevear_operations293)<>3808 or
    (select count(*) from jsonb_each(src) d cross join lateral jsonb_each(d.value) s
     cross join lateral jsonb_array_elements(s.value) item
     join icamp_private.camp_rosevear_operations293 x on x.fixture_id=item->>'id'
       and x.section=s.key and x.source_name=d.key and x.payload=item and x.campground_id=camp and x.organization_id=org)<>3808
    then raise exception 'Simulation changed or incomplete'; end if;

  for rec in select * from icamp_private.camp_rosevear_operations293 where campground_id=camp and organization_id=org
    and section in ('site_reference','facility_reference','guests','guest_vehicle_profiles','suppliers','bookings','recurring_stays','recreation_events','store_stock_examples')
  loop
    v:=rec.payload;
    uid:=(keys293->>rec.fixture_id)::uuid;
    case rec.section
      when 'site_reference' then
        perform 1 from public.accommodations where campground_id=camp and organization_id=org and code=v->>'site_code' and archived_at is null;
      when 'facility_reference' then
        perform 1 from public.operational_assets where campground_id=camp and organization_id=org and code=v->>'facility_code' and asset_class='facility';
      when 'guests' then
        perform 1 from public.guest_profiles where campground_id=camp and organization_id=org and id=uid and user_account_id is null;
      when 'guest_vehicle_profiles' then
        perform 1 from public.guest_vehicle_profiles where campground_id=camp and organization_id=org and id=uid and guest_profile_id=(keys293->>(v->>'guest_id'))::uuid;
      when 'suppliers' then
        perform 1 from icamp_private.vendor_profiles where campground_id=camp and organization_id=org and id=uid;
      when 'bookings','recurring_stays' then
        select id into strict target from public.accommodations where campground_id=camp and organization_id=org and code=v->>'site_code' and archived_at is null;
        if exists(select 1 from public.reservations where campground_id=camp and external_reference=rec.fixture_id and id<>uid)
          then raise exception 'Booking reference conflict'; end if;
        insert into public.reservations(id,organization_id,campground_id,accommodation_id,arrival_date,departure_date,status,source_channel,external_reference,guest_profile_id)
          select uid,org,camp,target,(v->>'arrival')::date,(v->>'departure_exclusive')::date,v->>'status','import',rec.fixture_id,(keys293->>(v->>'guest_id'))::uuid
          where not exists(select 1 from public.reservations where id=uid);
        perform 1 from public.reservations where id=uid and organization_id=org and campground_id=camp
          and accommodation_id=target and arrival_date=(v->>'arrival')::date and departure_date=(v->>'departure_exclusive')::date
          and status=v->>'status' and source_channel='import' and external_reference=rec.fixture_id
          and guest_profile_id=(keys293->>(v->>'guest_id'))::uuid and guest_user_id is null;
      when 'recreation_events' then
        -- Scenario venues may be closed. Verify identity without scheduling or opening them.
        perform 1 from public.operational_assets where campground_id=camp and organization_id=org and code=v->>'facility_code' and asset_class='facility';
      when 'store_stock_examples' then
        insert into icamp_private.store_catalog_products(id,organization_id,campground_id,sku,name,description,category,staff_reported_stock,stock_verified_at)
          select uid,org,camp,v->>'sku','Demo - '||(v->>'sku'),'Fictional opening stock, no live sale','other',(v->>'on_hand')::int,statement_timestamp()
          where not exists(select 1 from icamp_private.store_catalog_products where id=uid);
        perform 1 from icamp_private.store_catalog_products where id=uid and organization_id=org and campground_id=camp
          and not is_published and sku=v->>'sku' and name='Demo - '||(v->>'sku') and staff_reported_stock=(v->>'on_hand')::int;
    end case;
    if not found then raise exception 'Native readback mismatch %',rec.fixture_id; end if;
  end loop;

  for v in select value from jsonb_array_elements(equipment293) loop
    uid:=(v->>'id')::uuid;
    if exists(select 1 from public.operational_assets a left join public.operational_equipment e on a.id=e.asset_id
      where a.campground_id=camp and a.id<>uid and (lower(a.code)=lower(v->>'code') or lower(e.serial_number)=lower(v->>'serialNumber')))
      then raise exception 'Equipment conflict'; end if;
    if not exists(select 1 from public.operational_assets where id=uid) then
      insert into public.operational_assets(id,organization_id,campground_id,asset_class,code,display_name,operating_state,notes)
        values(uid,org,camp,'equipment',v->>'code',v->>'displayName',v->>'operatingState',v->>'notes');
      insert into public.operational_equipment(asset_id,organization_id,campground_id,equipment_type,make,serial_number,ownership_type,meter_kind,meter_value)
        values(uid,org,camp,v->>'equipmentType',v->>'make',v->>'serialNumber','other','hours',(v->>'meterValue')::numeric);
      insert into icamp_private.audit_events(organization_id,campground_id,action_key,risk_level,outcome,subject_type,subject_id,metadata)
        values(org,camp,'equipment.create','standard','succeeded','operational_asset',uid::text,
          jsonb_build_object('sourceSha256',digest293,'fixtureId',v->>'fixtureId','fictional',true,'method','private_database_seed293'));
    end if;
    perform 1 from public.operational_assets a join public.operational_equipment e on a.id=e.asset_id
      where a.id=uid and a.campground_id=camp and a.organization_id=org and e.campground_id=camp and e.organization_id=org
      and a.asset_class='equipment' and a.lifecycle_state='active' and a.code=v->>'code' and a.display_name=v->>'displayName'
      and a.operating_state=v->>'operatingState' and a.notes=v->>'notes' and a.section_id is null and a.map_object_id is null
      and e.equipment_type=v->>'equipmentType' and e.make=v->>'make' and e.serial_number=v->>'serialNumber'
      and e.ownership_type='other' and e.meter_kind='hours' and e.meter_value=(v->>'meterValue')::numeric and e.model is null and e.storage_location is null;
    if not found or (select count(*) from icamp_private.audit_events where organization_id=org and campground_id=camp and action_key='equipment.create'
      and subject_type='operational_asset' and subject_id=uid::text and outcome='succeeded' and metadata->>'fixtureId'=v->>'fixtureId'
      and metadata->>'sourceSha256'=digest293 and metadata->'fictional'='true'::jsonb)<>1
      then raise exception 'Equipment readback mismatch %',uid; end if;
  end loop;
  set constraints all immediate;
  if added>0 then
    insert into icamp_private.audit_events(organization_id,campground_id,action_key,risk_level,outcome,metadata)
      values(org,camp,'campground.synthetic.operations','standard','succeeded',jsonb_build_object('sourceSha256',digest293,'fictional',true,'added',added,'method','private_database_seed293'));
  end if;
end $operations293$;
select section,count(*) as records from icamp_private.camp_rosevear_operations293 group by section order by section;
