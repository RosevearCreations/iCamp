import { randomUUID } from "node:crypto";
import { appeal, marina } from "./rehearsal.mjs";

const records = "icamp_private.camp_rosevear_operations293";
const reviews = "icamp_private.rosevear_appeal_reviews293";
const nights = "icamp_private.rosevear_berth_nights293";
const date = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

// Caller supplies an authorized connection with a locked, inactive demo campground.
export async function sharedExercise(client, actor, input) {
  const { rows } = await client.query(`select section,payload from ${records}
 where section in ('permit_appeals','permit_violations','boat_reviews','berth_inventory','berth_rentals','facility_closures')
 and payload @> '{"fictional":true}' order by fixture_id for share`);
  const list = (section) =>
    rows.filter((r) => r.section === section).map((r) => r.payload);
  const requests = list("permit_appeals"),
    boats = list("boat_reviews"),
    berths = list("berth_inventory");
  if (!input) {
    const history = (
      await client.query(
        `select appeal_id,decision,reviewer,reviewed_at::text as stamp,audit from ${reviews} order by reviewed_at desc`,
      )
    ).rows;
    const stays = (
      await client.query(
        `select berth_id,boat_id,min(night)::text as arrival,(max(night)+1)::text as departure from ${nights} group by booking_id,berth_id,boat_id order by min(night)`,
      )
    ).rows;
    return {
      history,
      stays,
      pending: requests
        .filter(
          (a) =>
            a.decision === "pending_demo" &&
            !history.some((h) => h.appeal_id === a.id),
        )
        .map((a) => ({
          id: a.id,
          evidence: list("permit_violations").find(
            (x) => x.id === a.violation_id,
          )?.evidence_reference,
        })),
      boats: boats
        .filter(
          (b) => b.review_state === "approved_demo" && b.reviewer_employee_id,
        )
        .map((b) => b.id),
      berths: berths.map((b) => ({ id: b.id, code: b.berth_code })),
    };
  }
  if (input.kind === "appeal") {
    const a = requests.find((x) => x.id === input.id);
    const v = list("permit_violations").find((x) => x.id === a?.violation_id);
    if (
      !a ||
      !v ||
      a.decision !== "pending_demo" ||
      !v.evidence_reference ||
      !["upheld", "overturned"].includes(input.decision)
    )
      return "invalid";
    const result = appeal(v, a, input.decision, actor);
    const saved = await client.query(
      `insert into ${reviews}(appeal_id,violation_id,reviewer,decision,audit) values($1,$2,$3,$4,$5) on conflict do nothing`,
      [a.id, v.id, actor, input.decision, JSON.stringify(result.audit)],
    );
    return saved.rowCount === 1 ? "reviewed" : "already-reviewed";
  }
  const { arrival, departure, boat, berth } = input;
  const selected = berths.find((b) => b.id === berth);
  if (
    input.kind !== "berth" ||
    !selected ||
    !date(arrival) ||
    !date(departure) ||
    arrival >= departure ||
    Date.parse(departure) - Date.parse(arrival) > 366 * 86400000
  )
    return "invalid";
  const existing = list("berth_rentals");
  const check = marina(boats, berths, existing, list("facility_closures"));
  const verdict = check(boat, selected.berth_code, arrival, departure);
  if (verdict !== "reserved")
    return verdict === "occupied" ? "conflict" : "ineligible";
  if (
    existing.some(
      (b) =>
        b.boat_review_id === boat &&
        arrival < b.end_exclusive &&
        departure > b.start,
    )
  )
    return "conflict";
  await client.query(
    `insert into ${nights}(berth_id,boat_id,night,booking_id,recorded_by)
 select $1,$2,$3::date+i,$5,$6 from generate_series(0,$4::date-$3::date-1) i order by i`,
    [berth, boat, arrival, departure, randomUUID(), actor],
  );
  return "reserved";
}
