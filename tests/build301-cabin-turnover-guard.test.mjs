import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { evaluateTurnoverRelease } from "../lib/turnover-release/core.mjs";

const cabin = {
  kind: "cottage",
  status: "inspection",
  accommodationStatusState: "inspection",
  releaseRequired: true,
  releasedAt: null,
  finalInspectionTemplateId: "template",
  requiredItems: 4,
  checkedRequiredItems: 4,
  checklistIssues: 0,
  housekeepingInspectionResult: "pass",
  linenComplete: true,
  housekeepingComplete: true,
  inventoryComplete: true,
  damageFound: false,
  securityIssueFound: false,
  inspectionStatus: "signed_off",
  openCorrectiveWorkOrders: 0,
  openSiteWorkOrders: 0,
};

test("cabin turnover blocks missing, positive and cancelled evidence", () => {
  assert.equal(evaluateTurnoverRelease(cabin).status, "ready");
  for (const changes of [
    { damageFound: null },
    { securityIssueFound: undefined },
    { damageFound: true },
    { securityIssueFound: true },
    { status: "cancelled" },
    { housekeepingComplete: false },
    { openSiteWorkOrders: 1 },
  ]) {
    const result = evaluateTurnoverRelease({ ...cabin, ...changes });
    assert.equal(result.status, "blocked");
    assert.equal(result.restoresAvailability, false);
  }
});

test("release mutation rejects cancelled and unknown damage evidence", () => {
  const source = readFileSync(
    new URL("../lib/cottage-turnover-operations/postgres.mjs", import.meta.url),
    "utf8",
  ).split("export async function releaseCottageTurnover(")[1];
  assert.match(source, /turnover.status === "cancelled"/u);
  assert.match(source, /turnover.damage_found !== false/u);
  assert.match(source, /turnover.security_issue_found !== false/u);
  assert.match(source, /turnover.inspection_status !== "signed_off"/u);
  assert.match(source, /open_site_work_orders/u);
});
