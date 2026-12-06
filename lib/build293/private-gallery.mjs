import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";
import { hasCampgroundPermission } from "../authz/postgres.mjs";

export function validGallerySelection293(kind, code) {
  return (
    ["site", "cabin", "facility"].includes(kind) &&
    typeof code === "string" &&
    /^[A-Z0-9-]{1,12}$/u.test(code)
  );
}

async function allowed(session) {
  return (
    (await authorizeFolder293(session)) &&
    (await hasCampgroundPermission(
      session.user.id,
      scope293.campgroundId,
      "media.read",
    ))
  );
}

export async function listPrivateGallery293(session, kind, code) {
  return withImportPool293(async () => {
    if (!(await allowed(session))) return null;
    const db = currentImportPool293();
    const entities = await db.query(
      `select distinct g.entity_kind as kind,g.entity_code as code,
              m.display_name as name
       from icamp_private.camp_rosevear_gallery293 g
       join icamp_private.campground_map_objects m
         on m.id=g.map_object_id and m.campground_id=g.campground_id
       where g.campground_id=$1 and m.organization_id=$2
       order by kind,code`,
      [scope293.campgroundId, scope293.organizationId],
    );
    if (!validGallerySelection293(kind, code))
      return { entities: entities.rows, photos: [] };
    const photos = await db.query(
      `select perspective,optimized_id as "mediaId"
       from icamp_private.camp_rosevear_gallery293
       where campground_id=$1 and entity_kind=$2 and entity_code=$3
       order by perspective`,
      [scope293.campgroundId, kind, code],
    );
    return { entities: entities.rows, photos: photos.rows };
  });
}

export async function privateGalleryMedia293(session, mediaId) {
  return withImportPool293(async () => {
    if (!(await allowed(session))) return null;
    if (
      typeof mediaId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu.test(
        mediaId,
      )
    )
      return null;
    const result = await currentImportPool293().query(
      `select m.bucket_key as "bucketKey",m.object_key as "objectKey"
       from icamp_private.camp_rosevear_gallery293 g
       join icamp_private.media_assets m
         on m.id=g.optimized_id and m.campground_id=g.campground_id
       where g.campground_id=$1 and m.organization_id=$2 and m.id=$3
         and m.classification='internal' and m.validation_state='validated'
         and m.lifecycle_state in ('pending','active')
         and m.storage_provider='supabase' and m.bucket_key='icamp-internal-media'
         and m.content_type='image/webp'`,
      [scope293.campgroundId, scope293.organizationId, mediaId],
    );
    return result.rowCount === 1 ? result.rows[0] : null;
  });
}
