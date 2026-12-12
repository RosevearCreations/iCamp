do $verify$
begin
  if not exists(select 1 from pg_constraint where conrelid='icamp_private.campground_recreation_events'::regclass
    and conname='recreation_event_facility_scope305_fk' and convalidated) then
    raise exception 'Missing scoped event facility foreign key';
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='icamp_private.campground_recreation_events'::regclass
    and tgname='recreation_event_facility305_guard' and tgenabled='O') or
    not exists(select 1 from pg_trigger where tgrelid='icamp_private.recreation_registration_requests'::regclass
    and tgname='recreation_requests_facility305_guard' and tgenabled='O') then
    raise exception 'Missing facility availability guard';
  end if;
end $verify$;
