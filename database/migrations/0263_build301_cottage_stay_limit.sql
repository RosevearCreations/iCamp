-- Optional per-cottage stay ceiling. No existing property is opted in.
alter table public.rental_cottages
  add column stay_limit_nights smallint
  constraint cottage_stay_limit301 check (stay_limit_nights between 1 and 365);

-- An app-role insert may lack permission to read the management form.
-- Only these two triggers can execute this scoped check.
create function icamp_private.guard_cottage_stay301()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ceiling_nights integer;
  already_active boolean := false;
begin
  if tg_table_name = 'reservation_holds' then
    if new.hold_state <> 'active' then return new; end if;
    if tg_op = 'UPDATE' then already_active := old.hold_state = 'active'; end if;
  elsif tg_table_name = 'reservations' then
    if new.status in ('completed','cancelled') then return new; end if;
    if tg_op = 'UPDATE' then already_active := old.status in ('pending','confirmed','checked_in'); end if;
  else
    raise exception 'Unexpected cottage stay source';
  end if;

  -- Existing stays may check in, shorten or leave after a policy change.
  if already_active and old.accommodation_id = new.accommodation_id
    and old.campground_id = new.campground_id and old.organization_id = new.organization_id
    and new.arrival_date >= old.arrival_date and new.departure_date <= old.departure_date
  then return new; end if;

  select rc.stay_limit_nights into ceiling_nights
    from public.rental_cottages rc
    where rc.organization_id = new.organization_id
      and rc.campground_id = new.campground_id
      and rc.accommodation_id = new.accommodation_id
    for share of rc;
  if new.departure_date - new.arrival_date > ceiling_nights then
    raise exception 'Stay exceeds the cottage maximum' using errcode='23514', constraint='cottage_stay_limit301';
  end if;
  return new;
end $$;
revoke all on function icamp_private.guard_cottage_stay301() from public;

create trigger cottage_hold_limit301 before insert or update of
  organization_id,campground_id,accommodation_id,arrival_date,departure_date,hold_state
  on public.reservation_holds for each row execute function icamp_private.guard_cottage_stay301();
create trigger cottage_reservation_limit301 before insert or update of
  organization_id,campground_id,accommodation_id,arrival_date,departure_date,status
  on public.reservations for each row execute function icamp_private.guard_cottage_stay301();

-- The existing availability API already exposes the restriction flag.
create or replace function icamp_private.live_accommodation_availability(
  p_campground_id uuid,
  p_arrival_date date,
  p_departure_date date
)
returns table (
  accommodation_id uuid,
  availability_revision bigint,
  reservation_blocked boolean,
  hold_blocked boolean,
  restriction_blocked boolean,
  turnover_blocked boolean,
  seasonal_blocked boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    a.id,
    a.availability_revision,
    exists (
      select 1 from public.reservations r
      where r.accommodation_id = a.id
        and r.status in ('pending','confirmed','checked_in')
        and daterange(r.arrival_date, r.departure_date, '[)') && daterange(p_arrival_date, p_departure_date, '[)')
    ),
    exists (
      select 1 from public.reservation_holds h
      where h.accommodation_id = a.id and h.hold_state = 'active'
        and h.expires_at > statement_timestamp()
        and daterange(h.arrival_date, h.departure_date, '[)') && daterange(p_arrival_date, p_departure_date, '[)')
    ),
    exists (
      select 1 from public.rental_cottages rc
      where rc.organization_id = a.organization_id and rc.campground_id = a.campground_id
        and rc.accommodation_id = a.id
        and p_departure_date - p_arrival_date > rc.stay_limit_nights
    ) or exists (
      select 1 from public.management_restrictions m
      where m.campground_id = a.campground_id and m.cancelled_at is null
        and (m.accommodation_id = a.id or (m.target_kind = 'section' and m.section_id = a.section_id))
        and daterange(m.starts_on, m.ends_on + 1, '[)') && daterange(p_arrival_date, p_departure_date, '[)')
    ),
    exists (
      select 1 from public.cottage_turnovers t
      where t.accommodation_id = a.id
        and t.status in ('scheduled','in_progress','inspection','blocked')
        and t.scheduled_for::date >= p_arrival_date
        and t.scheduled_for::date < p_departure_date
    ),
    exists (
      select 1 from public.seasonal_assignments s
      where s.accommodation_id = a.id and s.assignment_state = 'active'
        and daterange(s.starts_on, s.ends_on + 1, '[)') && daterange(p_arrival_date, p_departure_date, '[)')
    )
  from public.accommodations a
  where a.campground_id = p_campground_id
    and a.lifecycle_state = 'active';
$$;
