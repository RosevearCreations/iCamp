import { randomUUID } from "node:crypto";
import { appendAuditEvent } from "../audit/postgres.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { createStoredMapPoint } from "../map-coordinates/transform.mjs";
import { mapLayerDefinitions } from "../map-layers/config.mjs";
import { mapObjectKindDefinition } from "../map-objects/config.mjs";
import { createStoredMapPolygon } from "../map-polygons/geometry.mjs";
import { decodeBlueprint293 } from "./catalogue-import.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

const imageSha =
  "b801dddb1ca9c079a918e5b518fc1726eda828a7b58356486def97399df75544";
const width = 2550;
const height = 1830;

export function projectBlueprintPoint293(pair) {
  if (
    !Array.isArray(pair) ||
    pair.length !== 2 ||
    pair.some(
      (n) => typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1,
    )
  )
    throw new Error("Invalid source map point.");
  return { x: pair[0] * width, y: pair[1] * height };
}

export function projectBlueprintPolygon293(vertices) {
  return createStoredMapPolygon(
    vertices.map(projectBlueprintPoint293),
    width,
    height,
  );
}

export async function importPrivateMap293(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session)))
      throw new Error("Private campground authorization required.");
    const actor = session.user.id;
    const { campgroundId: camp, organizationId: org } = scope293;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (
      !auth ||
      !["campground.map", "campground.configuration"].every((p) =>
        auth.permissions.includes(p),
      )
    )
      throw new Error("Map and configuration permissions required.");

    const client = await currentImportPool293().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [
        camp + ":blueprint293",
      ]);
      const sourceResult = await client.query(
        `select b.source_text,b.receipt
         from icamp_private.camp_rosevear_blueprint293 b
         join public.campgrounds c on c.id=b.campground_id and c.organization_id=b.organization_id
         where b.campground_id=$1 and b.organization_id=$2
           and c.slug='camp-rosevear-sample' and c.lifecycle_state='inactive'
         for update of c`,
        [camp, org],
      );
      if (sourceResult.rowCount !== 1)
        throw new Error("Private source unavailable.");
      const source = decodeBlueprint293(sourceResult.rows[0].source_text);
      const versions = await client.query(
        `select v.id from icamp_private.campground_map_image_versions v
         join icamp_private.media_assets m on m.id=v.media_asset_id
          and m.campground_id=v.campground_id and m.organization_id=v.organization_id
         join storage.objects o on o.bucket_id=m.bucket_key and o.name=m.object_key
         where v.campground_id=$1 and v.organization_id=$2
           and v.source_checksum_sha256=$3 and m.checksum_sha256=$3
           and v.source_width=$4 and v.source_height=$5
           and v.is_active and not v.is_published
           and m.classification='internal' and m.validation_state='validated'
           and m.lifecycle_state='active'
         for update of v`,
        [camp, org, imageSha, width, height],
      );
      if (versions.rowCount !== 1)
        throw new Error(
          "Upload and activate the exact original overhead.webp; leave it unpublished.",
        );
      const version = versions.rows[0].id;
      const existing = await client.query(
        `select count(*)::int n from icamp_private.campground_map_object_bindings
         where campground_id=$1`,
        [camp],
      );
      if (existing.rows[0].n !== 0)
        throw new Error(
          "Existing map bindings require reconciliation; no overwrite.",
        );
      for (const layer of mapLayerDefinitions) {
        await client.query(
          `insert into icamp_private.campground_map_layers
            (organization_id,campground_id,layer_key,display_name,icon_key,sort_order,visibility_permission_key)
           values($1,$2,$3,$4,$5,$6,$7)
           on conflict(campground_id,layer_key) do nothing`,
          [
            org,
            camp,
            layer.key,
            layer.displayName,
            layer.iconKey,
            layer.sortOrder,
            layer.visibilityPermissionKey,
          ],
        );
      }
      const layers = await client.query(
        `select id,layer_key,visibility_permission_key from icamp_private.campground_map_layers
         where campground_id=$1 and organization_id=$2 and is_enabled`,
        [camp, org],
      );
      const layerIds = new Map(
        layers.rows
          .filter((l) => auth.permissions.includes(l.visibility_permission_key))
          .map((l) => [l.layer_key, l.id]),
      );
      const identities = await client.query(
        `select distinct g.entity_code,m.id,m.object_kind,m.display_name
         from icamp_private.camp_rosevear_gallery293 g
         join icamp_private.campground_map_objects m on m.id=g.map_object_id
          and m.campground_id=g.campground_id
         where g.campground_id=$1 and m.organization_id=$2 and m.lifecycle_state='active'`,
        [camp, org],
      );
      if (identities.rowCount !== 364)
        throw new Error("Imported map identities are incomplete.");
      const byCode = new Map(
        identities.rows.map((row) => [row.entity_code, row]),
      );
      const polygons = [...source.sites, ...source.facilities].map((entity) => {
        const code = entity.site_code ?? entity.id;
        const object = byCode.get(code);
        if (!object) throw new Error("Source map identity unavailable.");
        const definition = mapObjectKindDefinition(object.object_kind);
        const layer = layerIds.get(definition.defaultLayerKey);
        if (!layer) throw new Error("Required map layer unavailable.");
        return {
          id: randomUUID(),
          object_id: object.id,
          code,
          label: object.display_name,
          layer_id: layer,
          icon: definition.defaultIconKey,
          geometry: projectBlueprintPolygon293(
            entity.geometry.normalized_vertices,
          ),
        };
      });
      if (new Set(polygons.map((p) => p.object_id)).size !== 364)
        throw new Error("Duplicate map identity.");
      const args = [org, camp, version, actor, JSON.stringify(polygons)];
      await client.query(
        `insert into icamp_private.campground_map_polygons
          (id,organization_id,campground_id,map_image_version_id,label,geometry,layer_id,map_label,map_icon_key,created_by_user_id,updated_by_user_id)
         select id,$1,$2,$3,label,geometry,layer_id,code,icon,$4,$4
         from jsonb_to_recordset($5::jsonb) p(id uuid,label text,geometry jsonb,layer_id uuid,code text,icon text)`,
        args,
      );
      const bound = await client.query(
        `insert into icamp_private.campground_map_object_bindings
          (organization_id,campground_id,map_object_id,map_image_version_id,layer_id,geometry_kind,polygon_id,created_by_user_id,updated_by_user_id)
         select $1,$2,object_id,$3,layer_id,'polygon',id,$4,$4
         from jsonb_to_recordset($5::jsonb) p(id uuid,object_id uuid,layer_id uuid)`,
        args,
      );
      if (bound.rowCount !== 364)
        throw new Error("Incomplete polygon projection.");
      const utilityLayer = layerIds.get("utilities");
      if (!utilityLayer) throw new Error("Utility layer unavailable.");
      const utilities = source.sites.flatMap((site) =>
        site.utility_locations.map((u) => ({
          id: randomUUID(),
          code: "CR293-U-" + site.site_code + "-" + u.kind,
          label: site.site_code + " " + u.kind + " (fictional design)",
          geometry: createStoredMapPoint(
            projectBlueprintPoint293(u.normalized_xy),
            width,
            height,
          ),
        })),
      );
      if (
        utilities.length !== 664 ||
        new Set(utilities.map((u) => u.code)).size !== 664
      )
        throw new Error("Incomplete or duplicate utility points.");
      await client.query(
        `insert into icamp_private.campground_map_objects
          (id,organization_id,campground_id,object_kind,object_code,display_name,created_by_user_id,updated_by_user_id)
         select id,$1,$2,'asset',code,label,$3,$3
         from jsonb_to_recordset($4::jsonb) u(id uuid,code text,label text)`,
        [org, camp, actor, JSON.stringify(utilities)],
      );
      const points = await client.query(
        `insert into icamp_private.campground_map_object_bindings
          (organization_id,campground_id,map_object_id,map_image_version_id,layer_id,geometry_kind,point_geometry,created_by_user_id,updated_by_user_id)
         select $1,$2,id,$3,$4,'point',geometry,$5,$5
         from jsonb_to_recordset($6::jsonb) u(id uuid,geometry jsonb)`,
        [org, camp, version, utilityLayer, actor, JSON.stringify(utilities)],
      );
      if (points.rowCount !== 664)
        throw new Error("Incomplete utility projection.");
      await client.query("set constraints all immediate");
      await appendAuditEvent(client, {
        actorUserId: actor,
        organizationId: org,
        campgroundId: camp,
        actionKey: "campground.map.blueprint.import",
        permissionKey: "campground.map",
        subjectType: "campground.map.image",
        subjectId: version,
        reason: "Original fictional private blueprint projection",
        afterState: {
          polygons: 364,
          utilityPoints: 664,
          published: false,
          sourceSha256: scope293.sourceSha256,
        },
      });
      await client.query("commit");
      return { polygons: 364, utilityPoints: 664 };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
