-- Exercise custody and simulated deposit accounting; no real payment or physical handover.
create sequence icamp_private.rosevear_rental_seq310;
revoke all on sequence icamp_private.rosevear_rental_seq310 from public,icamp_app;
create table icamp_private.rosevear_rental_events310(
 request_id uuid primary key,
 rental_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 action text not null check(action in ('reserve','cancel','pickup','return')),
 sequence bigint not null unique,
 deposit_delta_cents bigint not null,
 physical_handover boolean not null default false check(not physical_handover),
 real_charge boolean not null default false check(not real_charge),
 recorded_by uuid not null,
 recorded_at timestamptz not null default statement_timestamp()
);
create index rosevear_rental_event310 on icamp_private.rosevear_rental_events310(rental_id,sequence desc);
alter table icamp_private.rosevear_rental_events310 enable row level security;
revoke all on icamp_private.rosevear_rental_events310 from public,icamp_app;
create function icamp_private.guard_rosevear_rental310() returns trigger language plpgsql set search_path='' as $$
declare source jsonb; asset jsonb; rate jsonb; last_action text; state text; deposit bigint; held bigint;
begin
 if tg_op<>'INSERT' then raise exception 'Rental history is append-only'; end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002'
 and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo rental unavailable'; end if;
 select payload into source from icamp_private.camp_rosevear_operations293 where fixture_id=new.rental_id and section='rental_requests' and payload @> '{"fictional":true,"simulation":true}' for share;
 if not found then raise exception 'Invalid simulated rental'; end if;
 select payload into asset from icamp_private.camp_rosevear_operations293 where fixture_id=source->>'asset_id' and section='rental_assets' and payload @> '{"fictional":true}' for update;
 if not found or asset->>'state' is distinct from 'available_demo' or asset->>'rate_id' is distinct from source->>'rate_id'
 then raise exception 'Rental asset unavailable'; end if;
 select payload into rate from icamp_private.camp_rosevear_operations293 where fixture_id=source->>'rate_id' and section='rental_rates' and payload @> '{"fictional":true,"simulation":true}' for share;
 if not found or rate->>'currency' is distinct from 'CAD' then raise exception 'Invalid simulated rental rate'; end if;
 deposit:=(rate->>'deposit_cents')::bigint;
 if deposit is null or deposit<0 then raise exception 'Invalid simulated deposit'; end if;
 select action into last_action from icamp_private.rosevear_rental_events310 where rental_id=new.rental_id order by sequence desc limit 1;
 state:=case last_action when 'reserve' then 'reserved_demo' when 'pickup' then 'picked_up_demo' when 'return' then 'returned_demo' when 'cancel' then 'cancelled_demo' else source->>'state' end;
 select coalesce(sum(deposit_delta_cents),0) into held from icamp_private.rosevear_rental_events310 where rental_id=new.rental_id;
 if new.action in ('reserve','pickup') and exists(
 select 1 from icamp_private.camp_rosevear_operations293 other
 left join lateral (select action from icamp_private.rosevear_rental_events310 where rental_id=other.fixture_id order by sequence desc limit 1) e on true
 where other.section='rental_requests' and other.fixture_id<>new.rental_id and other.payload->>'asset_id'=source->>'asset_id'
 and (e.action in ('reserve','pickup') or (e.action is null and other.payload->>'state'='reserved_demo'))
 ) then raise exception 'Another exercise rental already controls asset'; end if;
 if new.action='reserve' and state='requested_demo' and held=0 then new.deposit_delta_cents:=0;
 elsif new.action='cancel' and state in ('requested_demo','reserved_demo') and held=0 then new.deposit_delta_cents:=0;
 elsif new.action='pickup' and state='reserved_demo' and held=0 then new.deposit_delta_cents:=deposit;
 elsif new.action='return' and state='picked_up_demo' and held=deposit then new.deposit_delta_cents:=-held;
 else raise exception 'Invalid simulated rental transition'; end if;
 new.sequence:=nextval('icamp_private.rosevear_rental_seq310'::regclass);
 return new;
end $$;
create trigger guard_rosevear_rental310 before insert or update or delete on icamp_private.rosevear_rental_events310 for each row execute function icamp_private.guard_rosevear_rental310();
revoke all on function icamp_private.guard_rosevear_rental310() from public,icamp_app;
