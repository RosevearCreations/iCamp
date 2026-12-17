import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { fixtureReceipt293 } from "./fixture-receipt-plan.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

// Access is exactly the existing inactive fictional tenant and the underlying
// native module permission. Native row reads retain the app role and RLS.
// The server-only audit query returns only bounded fixture receipt evidence.
export async function readOperationalReceipt293(session, config) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const { campgroundId: camp, organizationId: org } = scope293;
    const actor = session.user.id;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (!auth?.permissions.includes(config.permission)) return null;
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin isolation level repeatable read read only");
      const scope = await client.query(
        `select id from public.campgrounds
         where id=$1 and organization_id=$2
           and slug='camp-rosevear-sample' and lifecycle_state='inactive'`,
        [camp, org],
      );
      if (scope.rowCount !== 1)
        throw new Error("Private sample scope changed.");
      await client.query("set local role icamp_app");
      await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
      const permission = await client.query(
        "select icamp_private.has_campground_permission($1,$2) allowed",
        [camp, config.permission],
      );
      if (permission.rows[0]?.allowed !== true) {
        await client.query("rollback");
        return null;
      }
      const native = await client.query(config.nativeSql, [camp, org]);
      let missing;
      try {
        missing = config.reconcile(native.rows);
      } catch {
        await client.query("rollback");
        return {
          expected: config.expected.length,
          matched: 0,
          audited: 0,
          complete: false,
          requiresReview: true,
        };
      }
      await client.query("reset role");
      const audit = await client.query(
        `select subject_id,metadata->>'fixtureId' fixture_id,
           metadata->'fictional' fictional,outcome
         from icamp_private.audit_events
         where campground_id=$1 and organization_id=$2
           and action_key=$3 and subject_type=$4
           and metadata->>'sourceSha256'=$5
           and (subject_id=any($6::text[]) or metadata->>'fixtureId'=any($7::text[]))`,
        [
          camp,
          org,
          config.action,
          config.subjectType,
          config.sourceSha,
          config.expected.map((row) => row.id),
          config.expected.map((row) => row.fixtureId),
        ],
      );
      const receipt = fixtureReceipt293(config.expected, missing, audit.rows);
      await client.query("commit");
      return receipt;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
