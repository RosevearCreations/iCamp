-- Bind the exact imported blueprint receipt to its approved private files.
-- Fresh installations have no imported receipt and therefore no seed rows.
create table icamp_private.camp_rosevear_gallery293 (
  campground_id uuid not null references icamp_private.camp_rosevear_blueprint293(campground_id) on delete restrict,
  map_object_id uuid not null references icamp_private.campground_map_objects(id) on delete restrict,
  entity_kind text not null check (entity_kind in ('site','cabin','facility')),
  entity_code text not null,
  perspective text not null,
  source_id uuid not null unique references icamp_private.media_assets(id) on delete restrict,
  thumbnail_id uuid not null unique references icamp_private.media_assets(id) on delete restrict,
  optimized_id uuid not null unique references icamp_private.media_assets(id) on delete restrict,
  primary key (campground_id,entity_kind,entity_code,perspective),
  check (source_id <> thumbnail_id and source_id <> optimized_id and thumbnail_id <> optimized_id),
  check (campground_id='a8500000-0000-4000-8000-000000000002'::uuid),
  check ((entity_kind='facility' and perspective in ('overview','approach','feature','alternate'))
    or (entity_kind in ('site','cabin') and perspective in ('entrance','rear','left','right')))
);
alter table icamp_private.camp_rosevear_gallery293 enable row level security;
alter table icamp_private.camp_rosevear_gallery293 force row level security;
revoke all on icamp_private.camp_rosevear_gallery293 from public, icamp_app;

do $bind$
declare
  n integer;
begin
  if not exists(select 1 from icamp_private.camp_rosevear_blueprint293) then return; end if;
  if not exists(select 1 from icamp_private.camp_rosevear_blueprint293 b join public.campgrounds c on c.id=b.campground_id and c.organization_id=b.organization_id
    where c.slug='camp-rosevear-sample' and c.lifecycle_state='inactive'
      and b.source_sha256='37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb'
      and jsonb_array_length(b.receipt->'accommodationIds')=340 and jsonb_array_length(b.receipt->'facilityIds')=24)
  then raise exception 'Private blueprint scope or receipt mismatch'; end if;

  with b as (select * from icamp_private.camp_rosevear_blueprint293),
  entities as (
    select b.campground_id,b.organization_id,a.map_object_id,a.code,
      case when a.accommodation_kind='campsite' then 'site' else 'cabin' end kind
    from b join public.accommodations a on a.campground_id=b.campground_id and a.organization_id=b.organization_id
    where a.accommodation_kind in ('campsite','rental_cottage') and a.id::text in (select jsonb_array_elements_text(b.receipt->'accommodationIds'))
    union all
    select b.campground_id,b.organization_id,a.map_object_id,a.code,'facility'
    from b join public.operational_assets a on a.campground_id=b.campground_id and a.organization_id=b.organization_id
    where a.asset_class='facility' and a.id::text in (select jsonb_array_elements_text(b.receipt->'facilityIds'))
  ), slots as (
    select e.*,v.perspective,'cr293-'||e.kind||'-'||e.code||'-'||v.perspective as stem
    from entities e cross join lateral unnest(case when e.kind='facility' then array['overview','approach','feature','alternate'] else array['entrance','rear','left','right'] end) v(perspective)
  ), eligible as (
    select m.* from icamp_private.media_assets m join b on m.campground_id=b.campground_id and m.organization_id=b.organization_id
    where m.classification='internal' and m.validation_state='validated'
      and m.lifecycle_state in ('pending','active') and m.content_type='image/webp'
      and m.storage_provider='supabase' and m.bucket_key='icamp-internal-media'
      and m.checksum_sha256 ~ '^[a-f0-9]{64}$'
  )
  insert into icamp_private.camp_rosevear_gallery293(campground_id,map_object_id,entity_kind,entity_code,perspective,source_id,thumbnail_id,optimized_id)
  select s.campground_id,s.map_object_id,s.kind,s.code,s.perspective,a.id,t.id,o.id
  from slots s
  join eligible a on a.original_filename=s.stem||'-source.webp'
  join eligible t on t.original_filename=s.stem||'-thumbnail.webp'
  join eligible o on o.original_filename=s.stem||'-optimized.webp';
  get diagnostics n=row_count;
  if n<>1456 or (select count(distinct map_object_id) from icamp_private.camp_rosevear_gallery293)<>364
    or (select count(distinct id) from icamp_private.camp_rosevear_gallery293 g cross join lateral unnest(array[g.source_id,g.thumbnail_id,g.optimized_id]) u(id))<>4368
  then raise exception 'Incomplete or duplicate gallery binding'; end if;
end
$bind$;
