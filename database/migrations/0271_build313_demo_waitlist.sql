-- Fictional registration capacity and waitlist transitions. Never sends notifications.
create sequence icamp_private.rosevear_event_waitlist_seq313;
revoke all on sequence icamp_private.rosevear_event_waitlist_seq313 from public,icamp_app;
create table icamp_private.rosevear_event_waitlist313 (
 request_id uuid primary key,
 registration_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 action text not null check(action in ('promote','cancel')),
 sequence bigint not null unique,
 recorded_by uuid not null,
 recorded_at timestamptz not null default statement_timestamp(),
 real_notification boolean not null default false check(not real_notification)
);
alter table icamp_private.rosevear_event_waitlist313 enable row level security;
revoke all on icamp_private.rosevear_event_waitlist313 from public,icamp_app;
create index rosevear_event_waitlist_reg313 on icamp_private.rosevear_event_waitlist313(registration_id,sequence desc);
create function icamp_private.guard_rosevear_waitlist313() returns trigger language plpgsql set search_path='' as $$
declare src jsonb; event jsonb; latest text; state text; seats bigint; used bigint; party bigint; first_waiting text; valid_qualifications integer;
begin
 if tg_op<>'INSERT' then raise exception 'Registration history is append-only';end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002'
 and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo event unavailable';end if;
 select payload into src from icamp_private.camp_rosevear_operations293 where fixture_id=new.registration_id and section='event_registrations' and payload @> '{"fictional":true,"real_notification":false}' for share;
 if not found then raise exception 'Invalid fictional registration';end if;
 select payload into event from icamp_private.camp_rosevear_operations293 where fixture_id=src->>'event_id' and section='recreation_events' and payload @> '{"fictional":true}' for update;
 if not found then raise exception 'Invalid fictional event';end if;
 select action into latest from icamp_private.rosevear_event_waitlist313 where registration_id=new.registration_id order by sequence desc limit 1;
 state:=case latest when 'promote' then 'confirmed_demo' when 'cancel' then 'cancelled_demo' else src->>'state' end;
 if new.action='cancel' and state in ('confirmed_demo','waitlist_demo') then null;
 elsif new.action='promote' and state='waitlist_demo' and event->>'state'='scheduled_demo' then
  select count(*) into valid_qualifications from icamp_private.camp_rosevear_operations293 q where q.section='qualifications'
   and q.payload->>'employee_id'=event->>'staff_id' and q.payload->>'status'='simulated_approved'
   and (q.payload->>'expires_on')::date>=substring(event->>'start_at',1,10)::date;
  if valid_qualifications<>1 or not exists(select 1 from icamp_private.camp_rosevear_operations293 e where e.section='employees' and e.fixture_id=event->>'staff_id' and e.payload->>'status'='active_demo')
  then raise exception 'Staff qualification is not ready for event';end if;
  if exists(select 1 from icamp_private.camp_rosevear_operations293 c where c.section='facility_closures' and c.payload->>'facility_code'=event->>'facility_code' and c.payload->>'status' is distinct from 'cancelled_demo'
   and (c.payload->>'start')::timestamptz<(event->>'end_at')::timestamptz and (event->>'start_at')::timestamptz<(c.payload->>'end')::timestamptz)
  then raise exception 'Facility closure overlaps event';end if;
  with current_reg as(
   select r.fixture_id id,(r.payload->>'party_size')::bigint party,
    case e.action when 'promote' then 'confirmed_demo' when 'cancel' then 'cancelled_demo' else r.payload->>'state' end state
   from icamp_private.camp_rosevear_operations293 r left join lateral(select action from icamp_private.rosevear_event_waitlist313 where registration_id=r.fixture_id order by sequence desc limit 1)e on true
   where r.section='event_registrations' and r.payload->>'event_id'=src->>'event_id'
  )
  select coalesce(sum(cr.party) filter(where cr.state='confirmed_demo'),0),min(cr.id) filter(where cr.state='waitlist_demo') into used,first_waiting from current_reg cr;
  seats:=(event->>'capacity')::bigint;party:=(src->>'party_size')::bigint;
  if first_waiting is distinct from new.registration_id then raise exception 'Earlier fictional waitlist registration must be processed first';end if;
  if seats is null or party is null or party<1 or used<0 or used+party>seats then raise exception 'Event capacity unavailable';end if;
 else raise exception 'Invalid event registration transition';end if;
 new.sequence:=nextval('icamp_private.rosevear_event_waitlist_seq313'::regclass);
 return new;
end $$;
create trigger guard_rosevear_waitlist313 before insert or update or delete on icamp_private.rosevear_event_waitlist313 for each row execute function icamp_private.guard_rosevear_waitlist313();
revoke all on function icamp_private.guard_rosevear_waitlist313() from public,icamp_app;
