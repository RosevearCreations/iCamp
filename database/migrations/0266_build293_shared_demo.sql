-- Isolated Camp Rosevear exercises. No provider, gate or public inventory links.
create table icamp_private.rosevear_appeal_reviews293 (
  appeal_id text primary key references icamp_private.camp_rosevear_operations293(fixture_id),
  violation_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
  reviewer uuid not null,
  reviewed_at timestamptz not null default statement_timestamp(),
  decision text not null check(decision in ('upheld','overturned')),
  audit jsonb not null check(jsonb_typeof(audit)='array' and jsonb_array_length(audit)=3
    and audit->0->>'violation' is not distinct from violation_id
    and length(coalesce(audit->0->>'evidence',''))>0
    and audit->1->>'appeal' is not distinct from appeal_id
    and audit->2->>'decision' is not distinct from decision
    and audit->2->>'reviewer' is not distinct from reviewer::text),
  gate_ban boolean not null default false check(not gate_ban)
);
create table icamp_private.rosevear_berth_nights293 (
  berth_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
  boat_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
  night date not null,
  booking_id uuid not null,
  recorded_by uuid not null,
  recorded_at timestamptz not null default statement_timestamp(),
  primary key(berth_id,night),
  unique(boat_id,night)
);
create function icamp_private.keep_rosevear_review293() returns trigger
language plpgsql set search_path='' as $$
begin
  raise exception 'Demo appeal history is append-only';
end $$;
create trigger keep_rosevear_review293 before update or delete on icamp_private.rosevear_appeal_reviews293
  for each row execute function icamp_private.keep_rosevear_review293();
alter table icamp_private.rosevear_appeal_reviews293 enable row level security;
alter table icamp_private.rosevear_berth_nights293 enable row level security;
revoke all on icamp_private.rosevear_appeal_reviews293,icamp_private.rosevear_berth_nights293 from public,icamp_app;
revoke all on function icamp_private.keep_rosevear_review293() from public,icamp_app;
