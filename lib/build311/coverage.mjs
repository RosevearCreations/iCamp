import { authorizeFolder293, scope293 } from "../build293/folder-import.mjs";
import {
  currentImportPool293,
  withImportPool293,
} from "../build293/request-pool.mjs";
import { coverageSummary311 } from "./coverage-ledger.mjs";
export async function readCoverage311(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const c = await currentImportPool293().connect();
    try {
      await c.query("begin isolation level repeatable read read only");
      const scoped = await c.query(
        "select id from public.campgrounds where id=$1 and organization_id=$2 and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null",
        [scope293.campgroundId, scope293.organizationId],
      );
      const result = scoped.rowCount === 1 ? await coverageSummary311(c) : null;
      await c.query("commit");
      return result;
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  });
}
