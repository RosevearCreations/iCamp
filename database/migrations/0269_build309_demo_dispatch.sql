-- Fictional equipment dispatch and failure/recovery; no live job dispatch.
create sequence icamp_private.rosevear_equipment_seq309;
revoke all on sequence icamp_private.rosevear_equipment_seq309 from public,icamp_app;
create table icamp_private.rosevear_equipment_events309 (
 request_id uuid primary key,
 equipment_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 work_order_id text references icamp_private.camp_rosevear_operations293(fixture_id),
 action text not null check(action in ('dispatch','return','breakdown','recover')),
 sequence bigint not null unique,
 recorded_by uuid not null,
 recorded_at timestamptz not null default statement_timestamp(),
 check((action='dispatch')=(work_order_id is not null))
);
alter table icamp_private.rosevear_equipment_events309 enable row level security;
revoke all on icamp_private.rosevear_equipment_events309 from public,icamp_app;
create index rosevear_equipment_event309 on icamp_private.rosevear_equipment_events309(equipment_id,sequence desc);
create function icamp_private.guard_rosevear_equipment309() returns trigger language plpgsql set search_path='' as $$
declare src jsonb; recent text; current_state text; job jsonb;
begin
 if tg_op<>'INSERT' then raise exception 'Equipment event history is append-only'; end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002'
 and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample'
 and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo equipment unavailable'; end if;
 select payload into src from icamp_private.camp_rosevear_operations293
 where fixture_id=new.equipment_id and section='equipment' and payload @> '{"fictional":true}' for update;
 if not found then raise exception 'Invalid fictional equipment'; end if;
 if src->>'state' is distinct from 'available' or exists(select 1 from icamp_private.camp_rosevear_operations293
 where section='breakdowns' and payload->>'equipment_id'=new.equipment_id and payload->>'status'='open')
 then raise exception 'Imported unavailable equipment cannot be dispatched or recovered here'; end if;
 select action into recent from icamp_private.rosevear_equipment_events309 where equipment_id=new.equipment_id order by sequence desc limit 1;
 current_state:=case recent when 'dispatch' then 'dispatched' when 'breakdown' then 'out_of_service' else 'available' end;
 if new.action='dispatch' and current_state='available' then
  select payload into job from icamp_private.camp_rosevear_operations293 where fixture_id=new.work_order_id and section='work_orders'
  and payload @> '{"fictional":true}' for share;
  if not found or job->>'equipment_id' is distinct from new.equipment_id or coalesce(job->>'status','') not in ('assigned','in_progress')
  or not exists(select 1 from icamp_private.camp_rosevear_operations293 where fixture_id=job->>'crew_id' and section='crews' and payload->>'status'='active_demo')
  then raise exception 'Work order or crew not eligible for dispatch'; end if;
 elsif (new.action='return' and current_state='dispatched') or (new.action='breakdown' and current_state in ('available','dispatched'))
 or (new.action='recover' and current_state='out_of_service') then null;
 else raise exception 'Invalid equipment state transition';
 end if;
 new.sequence:=nextval('icamp_private.rosevear_equipment_seq309'::regclass);
 return new;
end $$;
create trigger guard_rosevear_equipment309 before insert or update or delete on icamp_private.rosevear_equipment_events309
 for each row execute function icamp_private.guard_rosevear_equipment309();
revoke all on function icamp_private.guard_rosevear_equipment309() from public,icamp_app;
