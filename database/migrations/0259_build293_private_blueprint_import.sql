-- Private, exact source custody for the fictional Camp Rosevear catalogue.
-- No seed or activation is performed by this schema migration.
create table icamp_private.camp_rosevear_blueprint293 (
  campground_id uuid primary key references public.campgrounds(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  source_sha256 text not null check (source_sha256 = '37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb'),
  source_text text not null,
  receipt jsonb not null,
  actor_user_id uuid not null references icamp_private.user_accounts(id) on delete restrict,
  imported_at timestamptz not null default statement_timestamp(),
  check (campground_id = 'a8500000-0000-4000-8000-000000000002'::uuid),
  check (organization_id = 'a8500000-0000-4000-8000-000000000001'::uuid)
);
alter table icamp_private.camp_rosevear_blueprint293 enable row level security;
alter table icamp_private.camp_rosevear_blueprint293 force row level security;
revoke all on icamp_private.camp_rosevear_blueprint293 from public, icamp_app;
create policy camp_rosevear_blueprint293_deny_direct
  on icamp_private.camp_rosevear_blueprint293
  for all to icamp_app using (false) with check (false);
