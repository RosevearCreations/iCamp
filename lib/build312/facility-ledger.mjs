const fixtures = "icamp_private.camp_rosevear_operations293";
function timestamp(s) {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      s,
    )
  )
    return null;
  const date = s.slice(0, 10);
  const d = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== date)
    return null;
  const value = Date.parse(s);
  return Number.isFinite(value) ? value : null;
}
export async function facilityReadiness312(client, input = null) {
  const refs = (
    await client.query(`select fixture_id id,payload->>'facility_code' code,payload->>'name' name,payload->>'kind' kind
 from ${fixtures} where section='facility_reference' and payload @> '{"fictional":true}' order by fixture_id`)
  ).rows;
  const closures = (
    await client.query(`select fixture_id id,payload->>'facility_code' code,payload->>'start' start,payload->>'end' end,payload->>'reason' reason,payload->>'status' status
 from ${fixtures} where section='facility_closures' and payload @> '{"fictional":true}' order by fixture_id`)
  ).rows;
  const reservations = (
    await client.query(`select fixture_id id,payload->>'facility_code' code,payload->>'start_at' start,payload->>'end_at' end,payload->>'state' state
 from ${fixtures} where section='facility_reservations' and payload @> '{"fictional":true}' order by fixture_id`)
  ).rows;
  if (!input) return { refs, closures, reservations };
  const { facility, start, end, accessible } = input;
  const a = timestamp(start),
    b = timestamp(end);
  if (
    a === null ||
    b === null ||
    a >= b ||
    refs.filter((r) => r.code === facility).length !== 1 ||
    !["yes", "no"].includes(accessible)
  )
    return {
      status: "invalid",
      reasons: [
        "Choose a unique facility and a valid increasing interval with a time-zone offset.",
      ],
      conflicts: [],
    };
  const reasons = [],
    conflicts = [];
  for (const c of closures.filter((c) => c.code === facility)) {
    if (c.status === "cancelled_demo") continue;
    const x = timestamp(c.start),
      y = timestamp(c.end);
    if (x === null || y === null || x >= y) {
      reasons.push("Closure interval requires review: " + c.id);
      continue;
    }
    if (a < y && x < b) {
      conflicts.push(c.id);
      reasons.push("Closure overlaps requested interval: " + c.id);
    }
  }
  for (const r of reservations.filter((r) => r.code === facility)) {
    if (r.state === "cancelled_demo" || r.state === "cancelled") continue;
    const x = timestamp(r.start),
      y = timestamp(r.end);
    if (x === null || y === null || x >= y) {
      reasons.push("Reservation interval requires review: " + r.id);
      continue;
    }
    if (a < y && x < b) {
      conflicts.push(r.id);
      reasons.push("Existing reservation overlaps requested interval: " + r.id);
    }
  }
  // Source references carry no verified accessibility record. Unknown never implies accessible.
  if (accessible === "yes")
    reasons.push(
      "Accessibility evidence requires explicit review; no verified fixture assessment exists.",
    );
  return {
    status: reasons.length ? "blocked" : "eligible_demo",
    reasons,
    conflicts,
  };
}
