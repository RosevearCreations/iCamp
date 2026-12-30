import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";
import { sharedExercise } from "./shared-ledger.mjs";
export async function sharedDemo293(session, input = null) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin");
      const check = await client.query(
        "select id from public.campgrounds where id=$1 and organization_id=$2 and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share",
        [scope293.campgroundId, scope293.organizationId],
      );
      if (check.rowCount !== 1) {
        await client.query("rollback");
        return null;
      }
      const result = await sharedExercise(client, session.user.id, input);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      if (error.code === "23505" && input?.kind === "berth") return "conflict";
      throw error;
    } finally {
      client.release();
    }
  });
}
