const fixtures = "icamp_private.camp_rosevear_operations293";
const receipts = "icamp_private.rosevear_purchase_receipts306";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const linePattern = /^CR-T-PURCHASE-ORDER-LINES-[0-9]+$/;
const validQty = (q) =>
  typeof q === "string" && /^[1-9][0-9]{0,6}$/.test(q) && Number(q) <= 1000000;

// Caller owns an authorized transaction scoped to the inactive sample campground.
export async function receivingLedger306(client, actor, input = null) {
  if (!input) {
    const lines = (
      await client.query(`
 with added as(select line_id,sum(quantity)::int saved from ${receipts} group by line_id),
 original as(select payload->>'purchase_order_line_id' line_id,sum((payload->>'quantity')::int)::int received from ${fixtures} where section='purchase_receipts' group by 1)
 select f.fixture_id id,f.payload->>'material_id' material,coalesce(p.payload->>'status','missing') order_status,(f.payload->>'ordered_qty')::int ordered,(f.payload->>'received_qty')::int baseline,
 coalesce(a.saved,0) saved, coalesce(o.received,0) original_received,
 (f.payload->>'ordered_qty')::int-(f.payload->>'received_qty')::int-coalesce(a.saved,0) remaining
 from ${fixtures} f left join ${fixtures} p on p.fixture_id=f.payload->>'purchase_order_id' and p.section='purchase_orders' and p.payload @> '{"fictional":true}' left join added a on a.line_id=f.fixture_id left join original o on o.line_id=f.fixture_id
 where f.section='purchase_order_lines' and f.payload @> '{"fictional":true}' order by f.fixture_id`)
    ).rows;
    const recent = (
      await client.query(
        `select request_id,line_id,material_id,quantity,recorded_by,recorded_at::text stamp from ${receipts} order by recorded_at desc,request_id limit 100`,
      )
    ).rows;
    const movements = (
      await client.query(
        `select material_id,sum(quantity)::int received from ${receipts} group by material_id order by material_id`,
      )
    ).rows;
    return { lines, recent, movements };
  }
  const { requestId, lineId, quantity } = input;
  if (
    !uuid.test(requestId ?? "") ||
    !linePattern.test(lineId ?? "") ||
    !validQty(quantity)
  )
    return "invalid";
  const q = Number(quantity);
  const line = (
    await client.query(
      `select payload from ${fixtures} where fixture_id=$1 and section='purchase_order_lines' and payload @> '{"fictional":true}' for update`,
      [lineId],
    )
  ).rows[0]?.payload;
  if (!line) return "invalid";
  const prior = (
    await client.query(
      `select line_id,quantity,recorded_by from ${receipts} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (prior)
    return prior.line_id === lineId &&
      prior.quantity === q &&
      prior.recorded_by === actor
      ? "replayed"
      : "conflict";
  const parent = (
    await client.query(
      `select payload->>'status' status from ${fixtures} where fixture_id=$1 and section='purchase_orders' and payload @> '{"fictional":true}' for share`,
      [line.purchase_order_id],
    )
  ).rows[0];
  if (!["ordered", "partial"].includes(parent?.status)) return "closed";
  const totals = (
    await client.query(
      `select coalesce((select sum((payload->>'quantity')::int) from ${fixtures} where section='purchase_receipts' and payload->>'purchase_order_line_id'=$1),0)::int original,
 coalesce((select sum(quantity) from ${receipts} where line_id=$1),0)::int saved`,
      [lineId],
    )
  ).rows[0];
  if (
    !Number.isSafeInteger(line.ordered_qty) ||
    !Number.isSafeInteger(line.received_qty) ||
    line.received_qty < 0 ||
    line.received_qty > line.ordered_qty ||
    totals.original !== line.received_qty
  )
    return "reconcile";
  if (q > line.ordered_qty - line.received_qty - totals.saved) return "excess";
  await client.query(
    `insert into ${receipts}(request_id,line_id,material_id,quantity,recorded_by) values($1,$2,$3,$4,$5)`,
    [requestId, lineId, line.material_id, q, actor],
  );
  return "received";
}
