-- Server-only simulation. No credentials, dispatch, billing or public inventory.
create table icamp_private.camp_rosevear_operations293 (
  organization_id uuid not null check (organization_id='a8500000-0000-4000-8000-000000000001'),
  campground_id uuid not null check (campground_id='a8500000-0000-4000-8000-000000000002'),
  foreign key (organization_id,campground_id) references public.campgrounds(organization_id,id),
  fixture_id text primary key check (fixture_id ~ '^CR-T-[A-Z0-9-]+$'),
  section text not null check (section ~ '^[a-z_]+$'),
  source_name text not null check (source_name in ('CR-OPS-300-V1','CR-OPS-304-305-V1','CR-OPS-293-EXTRA-V1')),
  payload jsonb not null check (payload @> '{"fictional":true}'::jsonb and payload ? 'id' and payload->>'id' is not distinct from fixture_id),
  imported_at timestamptz not null default statement_timestamp()
);
alter table icamp_private.camp_rosevear_operations293 enable row level security;
revoke all on icamp_private.camp_rosevear_operations293 from public, icamp_app;
create index operations293_sections on icamp_private.camp_rosevear_operations293(section,fixture_id);
