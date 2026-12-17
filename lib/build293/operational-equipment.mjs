import { readOperationalReceipt293 } from "./operational-receipt.mjs";
import { appendAuditEvent } from "../audit/postgres.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import {
  equipmentPlan293,
  equipmentSourceSha293,
  reconcileEquipment293,
} from "./operational-equipment-plan.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

const equipmentReadSql = `select a.id,a.asset_class,a.code,a.display_name,a.operating_state,
            a.lifecycle_state,a.notes,a.section_id,a.map_object_id,
            e.equipment_type,e.make,e.model,e.serial_number,e.ownership_type,
            e.meter_kind,e.meter_value,e.storage_location
           from public.operational_assets a
           left join public.operational_equipment e
             on e.asset_id=a.id and e.campground_id=a.campground_id
               and e.organization_id=a.organization_id
           where a.campground_id=$1 and a.organization_id=$2`;

export function readOperationalEquipmentReceipt293(session) {
  const plan = equipmentPlan293();
  return readOperationalReceipt293(session, {
    permission: "equipment.manage",
    nativeSql: equipmentReadSql,
    expected: plan.map(({ id, fixtureId }) => ({ id, fixtureId })),
    reconcile: (rows) => reconcileEquipment293(rows, plan).map((row) => row.id),
    action: "equipment.create",
    subjectType: "operational_asset",
    sourceSha: equipmentSourceSha293,
  });
}

export async function importOperationalEquipment293(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session)))
      throw new Error("Private campground authorization required.");
    const { campgroundId: camp, organizationId: org } = scope293;
    const actor = session.user.id;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (!auth?.permissions.includes("equipment.manage"))
      throw new Error("Equipment management permission required.");
    const plan = equipmentPlan293();
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [
        camp + ":operational-equipment293",
      ]);
      const scope = await client.query(
        `select id from public.campgrounds
         where id=$1 and organization_id=$2
           and slug='camp-rosevear-sample' and lifecycle_state='inactive'
         for update`,
        [camp, org],
      );
      if (scope.rowCount !== 1)
        throw new Error("Private sample scope changed.");
      await client.query("set local role icamp_app");
      await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
      const permission = await client.query(
        "select icamp_private.has_campground_permission($1,'equipment.manage') allowed",
        [camp],
      );
      if (permission.rows[0]?.allowed !== true)
        throw new Error("Equipment management permission required.");
      const readEquipment = () => client.query(equipmentReadSql, [camp, org]);
      const existing = await readEquipment();
      const pending = reconcileEquipment293(existing.rows, plan);
      for (const row of pending) {
        await client.query(
          `insert into public.operational_assets
           (id,organization_id,campground_id,asset_class,code,display_name,
            operating_state,notes,created_by_user_id,updated_by_user_id)
           values($1,$2,$3,'equipment',$4,$5,$6,$7,$8,$8)`,
          [
            row.id,
            org,
            camp,
            row.code,
            row.displayName,
            row.operatingState,
            row.notes,
            actor,
          ],
        );
        await client.query(
          `insert into public.operational_equipment
           (asset_id,organization_id,campground_id,equipment_type,make,
            serial_number,ownership_type,meter_kind,meter_value)
           values($1,$2,$3,$4,$5,$6,'other','hours',$7)`,
          [
            row.id,
            org,
            camp,
            row.equipmentType,
            row.make,
            row.serialNumber,
            row.meterValue,
          ],
        );
      }
      await client.query("set constraints all immediate");
      if (
        reconcileEquipment293((await readEquipment()).rows, plan).length !== 0
      )
        throw new Error("Incomplete equipment readback.");
      await client.query("reset role");
      for (const row of pending) {
        await appendAuditEvent(client, {
          actorUserId: actor,
          actorSessionId: session.sessionId,
          organizationId: org,
          campgroundId: camp,
          actionKey: "equipment.create",
          permissionKey: "equipment.manage",
          subjectType: "operational_asset",
          subjectId: row.id,
          afterState: {
            assetClass: "equipment",
            code: row.code,
            displayName: row.displayName,
            detailType: row.equipmentType,
            operatingState: row.operatingState,
          },
          metadata: {
            sourceSha256: equipmentSourceSha293,
            fixtureId: row.fixtureId,
            fictional: true,
          },
        });
      }
      await client.query("commit");
      return { equipment: plan.length, inserted: pending.length };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
