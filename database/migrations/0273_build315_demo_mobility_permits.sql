-- Fictional mobility permit reviews; never activate a gate or certify equipment.
create sequence icamp_private.rosevear_mobility_seq315;
revoke all on sequence icamp_private.rosevear_mobility_seq315 from public,icamp_app;
create table icamp_private.rosevear_mobility_reviews315(
 request_id uuid primary key,
 permit_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 decision text not null check(decision in ('approved_demo','denied','revoked')),
 reviewer_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 review_date date not null,
 reason text not null check(length(trim(reason)) between 1 and 240),
 recorded_by uuid not null,
 sequence bigint not null unique,
 recorded_at timestamptz not null default statement_timestamp(),
 gate_access boolean not null default false check(not gate_access)
);
alter table icamp_private.rosevear_mobility_reviews315 enable row level security;
revoke all on icamp_private.rosevear_mobility_reviews315 from public,icamp_app;
create index rosevear_mobility_permit315 on icamp_private.rosevear_mobility_reviews315(permit_id,sequence desc);
create function icamp_private.guard_rosevear_mobility315() returns trigger language plpgsql set search_path='' as $$
declare source jsonb; reviewer jsonb; previous text; prior_date date; current_state text;
begin
 if tg_op<>'INSERT' then raise exception 'Mobility review history is append-only';end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002' and organization_id='a8500000-0000-4000-8000-000000000001'
 and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo mobility permits unavailable';end if;
 select payload into source from icamp_private.camp_rosevear_operations293 where fixture_id=new.permit_id and section='mobility_permits' and payload @> '{"fictional":true,"gate_access":false}' for update;
 if not found then raise exception 'Invalid fictional permit';end if;
 select payload into reviewer from icamp_private.camp_rosevear_operations293 where fixture_id=new.reviewer_id and section='employees' and payload @> '{"fictional":true,"status":"active_demo"}' for share;
 if not found or coalesce(reviewer->>'role','') not in ('manager','security_attendant') then raise exception 'Ineligible fictional reviewer';end if;
 select decision,review_date into previous,prior_date from icamp_private.rosevear_mobility_reviews315 where permit_id=new.permit_id order by sequence desc limit 1;
 current_state:=coalesce(previous,source->>'review_status');
 if new.review_date<(source->>'application_on')::date or (prior_date is not null and new.review_date<prior_date) then raise exception 'Review date precedes application or prior decision';end if;
 if new.decision='approved_demo' and current_state='pending_review' then
  if new.review_date>(source->>'valid_until')::date or coalesce(length(trim(source->>'inspection_evidence')),0)=0
   or (select count(*) from icamp_private.camp_rosevear_operations293 q where q.section='qualifications' and q.payload->>'employee_id'=new.reviewer_id
       and q.payload->>'status'='simulated_approved' and (q.payload->>'expires_on')::date>=new.review_date)<>1
  then raise exception 'Fictional reviewer qualification or permit evidence unavailable';end if;
 elsif (new.decision='denied' and current_state='pending_review') or (new.decision='revoked' and current_state='approved_demo') then null;
 else raise exception 'Invalid mobility permit transition';end if;
 new.sequence:=nextval('icamp_private.rosevear_mobility_seq315'::regclass);
 return new;
end $$;
create trigger guard_rosevear_mobility315 before insert or update or delete on icamp_private.rosevear_mobility_reviews315 for each row execute function icamp_private.guard_rosevear_mobility315();
revoke all on function icamp_private.guard_rosevear_mobility315() from public,icamp_app;
