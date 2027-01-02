const fixtures = "icamp_private.camp_rosevear_operations293";
const events = "icamp_private.rosevear_equipment_events309";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function summary(client) {
  const equipment = (
    await client.query(`
  select f.fixture_id id,f.payload->>'name' name,f.payload->>'asset_code' asset_code,f.payload->>'state' imported_state,
   f.payload->>'next_service_on' next_service_on,case when f.payload->>'state' is distinct from 'available'
     or exists(select 1 from ${fixtures} b where b.section='breakdowns' and b.payload->>'equipment_id'=f.fixture_id and b.payload->>'status'='open') then 'imported_unavailable'
     when e.action='dispatch' then 'dispatched' when e.action='breakdown' then 'out_of_service' else 'available' end state,e.work_order_id current_order
   from ${fixtures} f left join lateral (select action,work_order_id from ${events} where equipment_id=f.fixture_id order by sequence desc limit 1) e on true
   where f.section='equipment' and f.payload @> '{"fictional":true}' order by f.fixture_id
 `)
  ).rows;
  const jobs = (
    await client.query(`select w.fixture_id id,w.payload->>'equipment_id' equipment_id,w.payload->>'description' description,
 w.payload->>'crew_id' crew_id,w.payload->>'status' status from ${fixtures} w join ${fixtures} c on c.fixture_id=w.payload->>'crew_id'
 and c.section='crews' and c.payload->>'status'='active_demo' where w.section='work_orders' and w.payload->>'status' in ('assigned','in_progress')
 and w.payload @> '{"fictional":true}' order by w.fixture_id`)
  ).rows;
  const recent = (
    await client.query(
      `select request_id,equipment_id,work_order_id,action,recorded_at::text stamp from ${events} order by sequence desc limit 100`,
    )
  ).rows;
  return { equipment, jobs, recent };
}
export async function dispatchLedger309(client, actor, input = null) {
  if (!input) return summary(client);
  const { requestId, equipmentId, action } = input;
  const workOrder = input.workOrder?.trim() || null;
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-EQUIPMENT-[0-9]+$/.test(equipmentId ?? "") ||
    !["dispatch", "return", "breakdown", "recover"].includes(action) ||
    (action === "dispatch") !== Boolean(workOrder) ||
    (workOrder && !/^CR-T-WORK-ORDERS-[0-9]+$/.test(workOrder))
  )
    return "invalid";
  const lock = (
    await client.query(
      `select fixture_id from ${fixtures} where fixture_id=$1 and section='equipment' for update`,
      [equipmentId],
    )
  ).rows[0];
  if (!lock) return "invalid";
  const prior = (
    await client.query(
      `select equipment_id,work_order_id,action,recorded_by from ${events} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (prior)
    return prior.equipment_id === equipmentId &&
      prior.action === action &&
      prior.work_order_id === workOrder &&
      prior.recorded_by === actor
      ? "replayed"
      : "conflict";
  const snapshot = await summary(client),
    e = snapshot.equipment.find((x) => x.id === equipmentId);
  if (!e || e.state === "imported_unavailable") return "unavailable";
  const allowed =
    (action === "dispatch" &&
      e.state === "available" &&
      snapshot.jobs.some(
        (j) => j.id === workOrder && j.equipment_id === equipmentId,
      )) ||
    (action === "return" && e.state === "dispatched") ||
    (action === "breakdown" && ["available", "dispatched"].includes(e.state)) ||
    (action === "recover" && e.state === "out_of_service");
  if (!allowed) return "invalid_transition";
  await client.query(
    `insert into ${events}(request_id,equipment_id,action,work_order_id,recorded_by) values($1,$2,$3,$4,$5)`,
    [requestId, equipmentId, action, workOrder, actor],
  );
  return "recorded";
}
