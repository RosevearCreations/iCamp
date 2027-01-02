const fixtures = "icamp_private.camp_rosevear_operations293",
  reviews = "icamp_private.rosevear_mobility_reviews315";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validDate = (s) =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
async function summary(client) {
  const permits = (
    await client.query(`select f.fixture_id id,f.payload->>'equipment_type' equipment_type,f.payload->>'review_status' imported_state,
 f.payload->>'application_on' application_on,f.payload->>'valid_from' valid_from,f.payload->>'valid_until' valid_until,
 coalesce(r.decision,f.payload->>'review_status') state,r.review_date::text review_date,
 coalesce(length(trim(f.payload->>'inspection_evidence')),0)>0 evidence
 from ${fixtures} f left join lateral(select decision,review_date from ${reviews} where permit_id=f.fixture_id order by sequence desc limit 1)r on true
 where f.section='mobility_permits' and f.payload @> '{"fictional":true,"gate_access":false}' order by f.fixture_id`)
  ).rows;
  const reviewers = (
    await client.query(`select f.fixture_id id,f.payload->>'role' role from ${fixtures} f where f.section='employees'
 and f.payload @> '{"fictional":true,"status":"active_demo"}' and f.payload->>'role' in ('manager','security_attendant') order by f.fixture_id`)
  ).rows;
  const recent = (
    await client.query(
      `select request_id,permit_id,decision,reviewer_id,review_date::text,reason,recorded_at::text stamp,gate_access from ${reviews} order by sequence desc limit 100`,
    )
  ).rows;
  return { permits, reviewers, recent };
}
export async function permitsLedger315(client, actor, input = null) {
  if (!input) return summary(client);
  const { requestId, permitId, reviewerId, decision, reviewDate } = input,
    reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-MOBILITY-PERMITS-[0-9]+$/.test(permitId ?? "") ||
    !/^CR-T-EMPLOYEES-[0-9]+$/.test(reviewerId ?? "") ||
    !["approved_demo", "denied", "revoked"].includes(decision) ||
    !validDate(reviewDate) ||
    !reason ||
    reason.length > 240
  )
    return "invalid";
  const lock = (
    await client.query(
      `select fixture_id from ${fixtures} where fixture_id=$1 and section='mobility_permits' and payload @> '{"fictional":true,"gate_access":false}' for update`,
      [permitId],
    )
  ).rows[0];
  if (!lock) return "invalid";
  const old = (
    await client.query(
      `select permit_id,reviewer_id,decision,review_date::text,reason,recorded_by from ${reviews} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (old)
    return old.permit_id === permitId &&
      old.reviewer_id === reviewerId &&
      old.decision === decision &&
      old.review_date === reviewDate &&
      old.reason === reason &&
      old.recorded_by === actor
      ? "replayed"
      : "conflict";
  const snap = await summary(client),
    p = snap.permits.find((x) => x.id === permitId);
  if (
    !p ||
    !snap.reviewers.some((x) => x.id === reviewerId) ||
    reviewDate < p.application_on ||
    (p.review_date && reviewDate < p.review_date)
  )
    return "invalid";
  if (decision === "approved_demo") {
    if (p.state !== "pending_review") return "invalid_transition";
    const q = (
      await client.query(
        `select count(*)::int n from ${fixtures} where section='qualifications' and payload->>'employee_id'=$1 and payload->>'status'='simulated_approved' and (payload->>'expires_on')::date>=$2::date`,
        [reviewerId, reviewDate],
      )
    ).rows[0];
    if (q.n !== 1 || reviewDate > p.valid_until || !p.evidence)
      return "review_required";
  } else if (!(
    (decision === "denied" && p.state === "pending_review") ||
    (decision === "revoked" && p.state === "approved_demo")
  ))
    return "invalid_transition";
  await client.query(
    `insert into ${reviews}(request_id,permit_id,reviewer_id,decision,review_date,reason,recorded_by) values($1,$2,$3,$4,$5,$6,$7)`,
    [requestId, permitId, reviewerId, decision, reviewDate, reason, actor],
  );
  return "recorded";
}
