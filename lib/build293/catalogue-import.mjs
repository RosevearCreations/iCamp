import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { appendAuditEvent } from "../audit/postgres.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293 } from "./request-pool.mjs";

const hash = (raw) => createHash("sha256").update(raw).digest("hex");
const facilityTypes = {
  swim_zone: "beach",
  dock: "dock",
  boat_launch: "launch",
  boat_parking: "parking",
  gate: "gate",
  washroom: "washroom",
  pool: "pool",
  playground: "playground",
  adult_recreation: "other",
  splash_playground: "water_park",
  arcade: "hall",
  sports_field: "sports_field",
  amphitheatre_outdoor: "other",
  amphitheatre_indoor: "hall",
  office: "building",
  store: "building",
  maintenance: "building",
  waste: "garbage_area",
  rental: "building",
};
const mapKinds = new Set(["pool", "washroom", "gate", "dock", "building"]);

export function facilityMapKind293(type) {
  if (type === "hall") return "building";
  return mapKinds.has(type) ? type : "asset";
}
let pool;

export function decodeBlueprint293(raw) {
  if (typeof raw !== "string" || hash(raw) !== scope293.sourceSha256)
    throw new Error("Use the original Camp Rosevear blueprint unchanged.");
  const source = JSON.parse(raw);
  if (
    !source.is_fictional ||
    source.publication !== scope293.publication ||
    source.tenant_key !== "demo-camp-rosevear-lakeside" ||
    source.sites.length !== 340 ||
    source.facilities.length !== 24 ||
    source.sections.length !== 3
  )
    throw new Error("Blueprint scope or totals differ.");
  return source;
}

export async function importBlueprint293(session, raw) {
  if (!(await authorizeFolder293(session)))
    throw new Error("Authorized Camp Rosevear staff session required.");
  const auth = await getCampgroundAuthorization(
    session.user.id,
    scope293.campgroundId,
  );
  if (
    !auth?.permissions.includes("campground.configuration") ||
    !auth.permissions.includes("asset.manage")
  )
    throw new Error("Campground configuration and asset permissions required.");
  const source = decodeBlueprint293(raw);
  const org = scope293.organizationId;
  const camp = scope293.campgroundId;
  const actor = session.user.id;
  if (!process.env.DATABASE_URL) throw new Error("Database unavailable.");
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 5000,
  });
  const client = await (currentImportPool293() ?? pool).connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [
      camp + ":blueprint293",
    ]);
    const target = await client.query(
      `select id from public.campgrounds where id=$1 and organization_id=$2
        and slug='camp-rosevear-sample' and lifecycle_state='inactive' for update`,
      [camp, org],
    );
    if (target.rowCount !== 1)
      throw new Error("Private campground scope unavailable.");
    const prior = await client.query(
      `select receipt from icamp_private.camp_rosevear_blueprint293
       where campground_id=$1 and organization_id=$2 and source_sha256=$3`,
      [camp, org, scope293.sourceSha256],
    );
    if (prior.rowCount === 1) {
      const r = prior.rows[0].receipt;
      const check = await client.query(
        `select
         (select count(*)::int from public.accommodations where campground_id=$1 and id=any($2::uuid[])) accommodations,
         (select count(*)::int from public.operational_assets where campground_id=$1 and id=any($3::uuid[])) facilities`,
        [camp, r.accommodationIds, r.facilityIds],
      );
      if (
        check.rows[0].accommodations !== 340 ||
        check.rows[0].facilities !== 24
      )
        throw new Error("Existing import needs reconciliation.");
      await client.query("commit");
      return {
        state: "CATALOGUE_IMPORTED",
        accommodations: 340,
        facilities: 24,
        reused: true,
      };
    }
    const sections = source.sections.map((section, i) => ({
      id: randomUUID(),
      code: "CR293-" + section.id,
      name: section.name,
      order: 100 + i,
    }));
    const sectionIds = new Map(
      source.sections.map((section, i) => [section.id, sections[i].id]),
    );
    const sites = source.sites.map((site) => ({
      id: randomUUID(),
      map_id: randomUUID(),
      section_id: sectionIds.get(site.section),
      code: site.site_code,
      name: site.name,
      kind: site.kind,
      type:
        site.allowed_equipment.length === 1
          ? "tent"
          : site.allowed_equipment.includes("tent")
            ? "mixed"
            : "rv",
      service:
        site.water && site.electrical_amps && site.sewer
          ? "serviced"
          : site.water || site.electrical_amps || site.sewer
            ? "partial"
            : "unserviced",
      amps: site.electrical_amps ?? 0,
      water: site.water ? "site" : "none",
      sewer: site.sewer ? "sewer" : "none",
      length: site.dimension_m.length,
      width: site.dimension_m.width,
      surface: site.surface,
      shade: site.shade === "high" ? "full" : "partial",
      pull_through: site.pull_through,
      fire_ring: site.features.fire_ring,
      picnic_table: site.features.picnic_table,
      occupancy: site.occupancy_limit,
    }));
    const facilities = source.facilities.map((facility) => ({
      id: randomUUID(),
      map_id: randomUUID(),
      code: facility.id,
      name: facility.name,
      type: facilityTypes[facility.kind],
      map_kind: facilityMapKind293(facilityTypes[facility.kind]),
      notes:
        "Fictional demonstration; not physically inspected. " +
        (facility.notes ?? ""),
    }));
    const siteJson = JSON.stringify(sites);
    const facilityJson = JSON.stringify(facilities);
    // No replacement of unrelated existing fixture records or owner edits.
    const conflicts = await client.query(
      `select count(*)::int as n from icamp_private.campground_map_objects
       where campground_id=$1 and object_code=any($2::text[])`,
      [camp, [...sites, ...facilities].map((row) => row.code)],
    );
    if (conflicts.rows[0].n !== 0)
      throw new Error("Existing map codes need reconciliation.");
    await client.query("set local role icamp_app");
    await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
    await client.query(
      `insert into public.campground_sections(id,organization_id,campground_id,code,name,sort_order)
       select id,$1,$2,code,name,"order"
       from jsonb_to_recordset($3::jsonb) as s(id uuid,code text,name text,"order" int)`,
      [org, camp, JSON.stringify(sections)],
    );
    await client.query("reset role");
    await client.query(
      `insert into icamp_private.campground_map_objects
       (id,organization_id,campground_id,section_id,object_kind,object_code,display_name,created_by_user_id,updated_by_user_id)
       select map_id,$1,$2,section_id,case when kind='campsite' then 'site' else 'cottage' end,code,name,$3,$3
       from jsonb_to_recordset($4::jsonb) as s(map_id uuid,section_id uuid,kind text,code text,name text)`,
      [org, camp, actor, siteJson],
    );
    await client.query(
      `insert into icamp_private.campground_map_objects
       (id,organization_id,campground_id,object_kind,object_code,display_name,created_by_user_id,updated_by_user_id)
       select map_id,$1,$2,map_kind,code,name,$3,$3
       from jsonb_to_recordset($4::jsonb) as f(map_id uuid,map_kind text,code text,name text)`,
      [org, camp, actor, facilityJson],
    );
    await client.query("set local role icamp_app");
    await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
    await client.query(
      `insert into public.accommodations
       (id,organization_id,campground_id,section_id,map_object_id,accommodation_kind,code,display_name,lifecycle_state,status_state,created_by_user_id,updated_by_user_id)
       select id,$1,$2,section_id,map_id,kind,code,name,'inactive','closed',$3,$3
       from jsonb_to_recordset($4::jsonb) as s(id uuid,section_id uuid,map_id uuid,kind text,code text,name text)`,
      [org, camp, actor, siteJson],
    );
    await client.query(
      `insert into public.campsites
       (accommodation_id,organization_id,campground_id,campsite_type,service_level,electrical_amperage,
        water_service,wastewater_service,site_length_meters,site_width_meters,surface_type,shade_level,
        pull_through,has_fire_ring,has_picnic_table,updated_by_user_id)
       select id,$1,$2,type,service,amps,water,sewer,length,width,surface,shade,pull_through,fire_ring,picnic_table,$3
       from jsonb_to_recordset($4::jsonb) as s(id uuid,kind text,type text,service text,amps int,water text,sewer text,length numeric,width numeric,surface text,shade text,pull_through boolean,fire_ring boolean,picnic_table boolean)
       where kind='campsite'`,
      [org, camp, actor, siteJson],
    );
    await client.query(
      `insert into public.rental_cottages (accommodation_id,organization_id,campground_id,max_occupancy,updated_by_user_id)
       select id,$1,$2,occupancy,$3 from jsonb_to_recordset($4::jsonb) as s(id uuid,kind text,occupancy int)
       where kind='rental_cottage'`,
      [org, camp, actor, siteJson],
    );
    await client.query(
      `insert into public.operational_assets
       (id,organization_id,campground_id,map_object_id,asset_class,code,display_name,operating_state,notes,created_by_user_id,updated_by_user_id)
       select id,$1,$2,map_id,'facility',code,name,'unavailable',notes,$3,$3
       from jsonb_to_recordset($4::jsonb) as f(id uuid,map_id uuid,code text,name text,notes text)`,
      [org, camp, actor, facilityJson],
    );
    await client.query(
      `insert into public.operational_facilities(asset_id,organization_id,campground_id,facility_type,guest_visibility)
       select id,$1,$2,type,'internal' from jsonb_to_recordset($3::jsonb) as f(id uuid,type text)`,
      [org, camp, facilityJson],
    );
    await client.query("set constraints all immediate");
    await client.query("reset role");
    const receipt = {
      accommodationIds: sites.map((row) => row.id),
      facilityIds: facilities.map((row) => row.id),
      sourcePreserved: true,
      geometryPublished: false,
    };
    await client.query(
      `insert into icamp_private.camp_rosevear_blueprint293
       (campground_id,organization_id,source_sha256,source_text,receipt,actor_user_id)
       values ($1,$2,$3,$4,$5::jsonb,$6)`,
      [camp, org, scope293.sourceSha256, raw, JSON.stringify(receipt), actor],
    );
    await appendAuditEvent(client, {
      actorUserId: actor,
      actorSessionId: session.sessionId,
      organizationId: org,
      campgroundId: camp,
      actionKey: "campground.synthetic.catalogue.import",
      permissionKey: "campground.configuration",
      riskLevel: "elevated",
      reason:
        "Approved fictional Camp Rosevear blueprint, private catalogue import",
      subjectType: "campground",
      subjectId: camp,
      afterState: {
        accommodations: 340,
        facilities: 24,
        sourceSha256: scope293.sourceSha256,
        published: false,
      },
    });
    await client.query("commit");
    return {
      state: "CATALOGUE_IMPORTED",
      accommodations: 340,
      facilities: 24,
      reused: false,
    };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
