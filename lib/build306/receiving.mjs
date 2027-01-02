import { authorizeFolder293, scope293 } from "../build293/folder-import.mjs";
import {
  currentImportPool293,
  withImportPool293,
} from "../build293/request-pool.mjs";
import { receivingLedger306 } from "./receiving-ledger.mjs";
export async function receiveDemo306(session, input = null) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const c = await currentImportPool293().connect();
    try {
      await c.query("begin");
      const scoped = await c.query(
        "select id from public.campgrounds where id=$1 and organization_id=$2 and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share",
        [scope293.campgroundId, scope293.organizationId],
      );
      if (scoped.rowCount !== 1) {
        await c.query("rollback");
        return null;
      }
      const result = await receivingLedger306(c, session.user.id, input);
      await c.query("commit");
      return result;
    } catch (error) {
      await c.query("rollback");
      if (error.code === "23505" && input) return "conflict";
      throw error;
    } finally {
      c.release();
    }
  });
}
