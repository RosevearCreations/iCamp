import { readOperationalReceipt293 } from "./operational-receipt.mjs";
import { appendAuditEvent } from "../audit/postgres.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { normalizeVendorProfile } from "../vendors/core.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { fixtureUuid293 } from "./operational-guests.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

// Exact suppliers from the approved CR-OPS-300-V1 dataset.json.
// Source archive SHA256: 7a6b80ef89fc214fa4cd558376cc9f5e6a8ce94107b8c5fd91dfb4ee88b423b1.
const sourceSha =
  "7a6b80ef89fc214fa4cd558376cc9f5e6a8ce94107b8c5fd91dfb4ee88b423b1";
const names = [
  "Grounds",
  "Plumbing",
  "Electrical",
  "Janitorial",
  "Hardware",
  "Marine",
  "Office",
  "Recreation",
  "Fuel",
  "Safety",
  "Food",
  "Parts",
];

export function supplierPlan293() {
  return names.map((name, index) => {
    const number = index + 1;
    const fixtureId = "CR-T-SUPPLIERS-" + String(number).padStart(4, "0");
    const sourceEmail =
      "supplier" + String(number).padStart(2, "0") + "@example.invalid";
    return {
      fixtureId,
      profile: normalizeVendorProfile({
        id: fixtureUuid293(fixtureId),
        displayName: `Demo ${name} Supply ${number}`,
        serviceCategory:
          index === 0
            ? "grounds"
            : index === 1 || index === 2
              ? "infrastructure"
              : "other",
        privateNote:
          `CR-OPS-300-V1 ${fixtureId}; fictional test_only; ` +
          `ordering disabled; source contact ${sourceEmail}; terms 30 days; ` +
          "no contact delivery or real purchase authorization.",
      }),
    };
  });
}

function matches(row, profile) {
  return (
    row.display_name === profile.displayName &&
    row.service_category === profile.serviceCategory &&
    row.contact_name === null &&
    row.contact_email === null &&
    row.contact_phone === null &&
    row.private_note === profile.privateNote
  );
}

const supplierReadSql = `select id,display_name,service_category,contact_name,contact_email,
          contact_phone,private_note
         from icamp_private.vendor_profiles
         where campground_id=$1 and organization_id=$2`;

export function reconcileSuppliers293(existing, plan = supplierPlan293()) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const pending = [];
  for (const { fixtureId, profile } of plan) {
    const row = byId.get(profile.id);
    const collision = existing.some(
      (item) =>
        item.id !== profile.id &&
        item.display_name.toLowerCase() === profile.displayName.toLowerCase(),
    );
    if (collision || (row && !matches(row, profile)))
      throw new Error("Existing vendor requires reconciliation; no overwrite.");
    if (!row) pending.push({ fixtureId, profile });
  }
  return pending;
}

export function readOperationalSupplierReceipt293(session) {
  const plan = supplierPlan293();
  return readOperationalReceipt293(session, {
    permission: "vendor.manage",
    nativeSql: supplierReadSql,
    expected: plan.map(({ fixtureId, profile }) => ({
      id: profile.id,
      fixtureId,
    })),
    reconcile: (rows) =>
      reconcileSuppliers293(rows, plan).map(({ profile }) => profile.id),
    action: "vendor.profile.register",
    subjectType: "vendor.profile",
    sourceSha,
  });
}

export async function importOperationalSuppliers293(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session)))
      throw new Error("Private campground authorization required.");
    const { campgroundId: camp, organizationId: org } = scope293;
    const actor = session.user.id;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (!auth?.permissions.includes("vendor.manage"))
      throw new Error("Vendor management permission required.");
    const plan = supplierPlan293();
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [
        camp + ":operational-suppliers293",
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
        "select icamp_private.has_campground_permission($1,'vendor.manage') allowed",
        [camp],
      );
      if (!permission.rows[0]?.allowed)
        throw new Error("Vendor management permission required.");
      const existing = await client.query(supplierReadSql, [camp, org]);
      const pending = reconcileSuppliers293(existing.rows, plan);
      for (const { profile } of pending) {
        await client.query(
          `insert into icamp_private.vendor_profiles
           (id,organization_id,campground_id,display_name,service_category,
            private_note,created_by_user_id)
           values($1,$2,$3,$4,$5,$6,$7)`,
          [
            profile.id,
            org,
            camp,
            profile.displayName,
            profile.serviceCategory,
            profile.privateNote,
            actor,
          ],
        );
      }
      await client.query("set constraints all immediate");
      await client.query("reset role");
      for (const { fixtureId, profile } of pending) {
        await appendAuditEvent(client, {
          actorUserId: actor,
          actorSessionId: session.sessionId,
          organizationId: org,
          campgroundId: camp,
          actionKey: "vendor.profile.register",
          permissionKey: "vendor.manage",
          subjectType: "vendor.profile",
          subjectId: profile.id,
          riskLevel: "standard",
          metadata: { sourceSha256: sourceSha, fixtureId, fictional: true },
        });
      }
      await client.query("commit");
      return { suppliers: plan.length, inserted: pending.length };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
