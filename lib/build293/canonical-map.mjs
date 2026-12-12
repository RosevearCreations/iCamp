import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { mapLayerDefinitions } from "../map-layers/config.mjs";
import { mapObjectKindDefinition } from "../map-objects/config.mjs";
import { decodeBlueprint293 } from "./catalogue-import.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

export function canonicalMapPoint293(pair, width, height, normalized = false) {
  if (
    !Array.isArray(pair) ||
    pair.length !== 2 ||
    pair.some((n) => typeof n !== "number" || !Number.isFinite(n))
  )
    throw new Error("Invalid blueprint coordinate.");
  const x = normalized ? pair[0] * width : pair[0];
  const y = normalized ? pair[1] * height : pair[1];
  if (x < 0 || x > width || y < 0 || y > height)
    throw new Error("Blueprint coordinate outside extent.");
  return [x, y];
}

export function canonicalMapScene293(source, identities, permissions) {
  const { width, height } = source.map;
  if (width !== 1700 || height !== 1220 || source.roads.length !== 17)
    throw new Error("Unexpected blueprint extent or road count.");
  const points = (pairs, normalized = false) =>
    pairs.map((pair) => canonicalMapPoint293(pair, width, height, normalized));
  const identity = new Map(identities.map((r) => [r.kind + ":" + r.code, r]));
  if (identity.size !== 364 || identities.length !== 364)
    throw new Error("Incomplete gallery identities.");
  const matched = new Set();
  const entities = [];
  for (const item of [...source.sites, ...source.facilities]) {
    const code = item.site_code ?? item.id;
    const kind = item.site_code
      ? item.kind === "campsite"
        ? "site"
        : "cabin"
      : "facility";
    const key = kind + ":" + code;
    const row = identity.get(key);
    if (
      !row ||
      row.photos !== 4 ||
      !Array.isArray(row.galleryPhotos) ||
      row.galleryPhotos.length !== 4 ||
      new Set(row.galleryPhotos.map((p) => p.mediaId)).size !== 4 ||
      matched.has(key)
    )
      throw new Error("Missing or duplicate gallery identity.");
    matched.add(key);
    const layer = mapLayerDefinitions.find(
      (l) => l.key === mapObjectKindDefinition(row.objectKind).defaultLayerKey,
    );
    if (!layer || !permissions.includes(layer.visibilityPermissionKey))
      continue;
    const polygon = points(item.geometry.normalized_vertices, true);
    if (polygon.length < 4) throw new Error("Incomplete boundary.");
    entities.push({
      key,
      code,
      kind,
      name: row.name,
      photos: row.galleryPhotos,
      polygon,
      pad: item.pad ? points(item.pad) : [],
      center: canonicalMapPoint293(item.center, width, height),
      trees: (item.vegetation ?? []).map((tree) => ({
        xy: canonicalMapPoint293(tree.xy, width, height),
        radius: Math.min(6, Math.max(0.5, Number(tree.radius) || 1)),
      })),
    });
  }
  if (matched.size !== 364)
    throw new Error("Incomplete source identity match.");
  return {
    width,
    height,
    roads: source.roads.map((road) => points(road)),
    entities,
    approvedEntities: matched.size,
    hiddenEntities: matched.size - entities.length,
  };
}

export async function readCanonicalMap293(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const { campgroundId: camp, organizationId: org } = scope293;
    const auth = await getCampgroundAuthorization(session.user.id, camp);
    if (
      !auth ||
      !["campground.map", "media.read"].every((p) =>
        auth.permissions.includes(p),
      )
    )
      return null;
    const db = currentImportPool293();
    const source = await db.query(
      `select b.source_text from icamp_private.camp_rosevear_blueprint293 b
       join public.campgrounds c on c.id=b.campground_id and c.organization_id=b.organization_id
       where b.campground_id=$1 and b.organization_id=$2
         and c.slug='camp-rosevear-sample' and c.lifecycle_state='inactive'`,
      [camp, org],
    );
    if (source.rowCount !== 1)
      throw new Error("Private blueprint unavailable.");
    const identities = await db.query(
      `select g.entity_kind kind,g.entity_code code,m.display_name name,
         m.object_kind as "objectKind",count(*)::int photos,
         jsonb_agg(jsonb_build_object('perspective',g.perspective,'mediaId',g.optimized_id)
           order by g.perspective) as "galleryPhotos"
       from icamp_private.camp_rosevear_gallery293 g
       join icamp_private.campground_map_objects m on m.id=g.map_object_id
         and m.campground_id=g.campground_id
       where g.campground_id=$1 and m.organization_id=$2
         and m.lifecycle_state='active'
       group by g.entity_kind,g.entity_code,m.id,m.display_name,m.object_kind`,
      [camp, org],
    );
    return canonicalMapScene293(
      decodeBlueprint293(source.rows[0].source_text),
      identities.rows,
      auth.permissions,
    );
  });
}
