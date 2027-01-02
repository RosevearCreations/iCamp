const fixtures = "icamp_private.camp_rosevear_operations293",
  events = "icamp_private.rosevear_rental_events310";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function summary(client) {
  const rentals = (
    await client.query(`
 select f.fixture_id id,f.payload->>'state' imported_state,f.payload->>'asset_id' asset_id,a.payload->>'name' asset,
 (r.payload->>'deposit_cents')::bigint::text deposit_cents,coalesce(h.held,0)::text held_cents,
 case e.action when 'reserve' then 'reserved_demo' when 'pickup' then 'picked_up_demo' when 'return' then 'returned_demo' when 'cancel' then 'cancelled_demo'
 else f.payload->>'state' end state
 from ${fixtures} f left join ${fixtures} a on a.fixture_id=f.payload->>'asset_id' and a.section='rental_assets'
 left join ${fixtures} r on r.fixture_id=f.payload->>'rate_id' and r.section='rental_rates'
 left join lateral(select action from ${events} where rental_id=f.fixture_id order by sequence desc limit 1)e on true
 left join lateral(select sum(deposit_delta_cents) held from ${events} where rental_id=f.fixture_id)h on true
 where f.section='rental_requests' and f.payload @> '{"fictional":true,"simulation":true}' order by f.fixture_id
 `)
  ).rows;
  const recent = (
    await client.query(
      `select request_id,rental_id,action,deposit_delta_cents::text deposit_delta_cents,recorded_at::text stamp,real_charge,physical_handover from ${events} order by sequence desc limit 100`,
    )
  ).rows;
  return { rentals, recent };
}
export async function rentalLedger310(client, actor, input = null) {
  if (!input) return summary(client);
  const { requestId, rentalId, action } = input;
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-RENTAL-REQUESTS-[0-9]+$/.test(rentalId ?? "") ||
    !["reserve", "cancel", "pickup", "return"].includes(action)
  )
    return "invalid";
  const source = (
    await client.query(
      `select payload from ${fixtures} where fixture_id=$1 and section='rental_requests' and payload @> '{"fictional":true,"simulation":true}' for share`,
      [rentalId],
    )
  ).rows[0]?.payload;
  if (!source) return "invalid";
  const asset = (
    await client.query(
      `select payload from ${fixtures} where fixture_id=$1 and section='rental_assets' for update`,
      [source.asset_id],
    )
  ).rows[0]?.payload;
  const old = (
    await client.query(
      `select rental_id,action,recorded_by from ${events} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (old)
    return old.rental_id === rentalId &&
      old.action === action &&
      old.recorded_by === actor
      ? "replayed"
      : "conflict";
  if (asset?.state !== "available_demo" || asset.rate_id !== source.rate_id)
    return "unavailable";
  const snapshot = await summary(client),
    v = snapshot.rentals.find((r) => r.id === rentalId);
  if (!v || v.deposit_cents === null) return "unavailable";
  if (
    ["reserve", "pickup"].includes(action) &&
    snapshot.rentals.some(
      (r) =>
        r.id !== rentalId &&
        r.asset_id === v.asset_id &&
        ["reserved_demo", "picked_up_demo"].includes(r.state),
    )
  )
    return "unavailable";
  if (
    !(
      (action === "reserve" && v.state === "requested_demo") ||
      (action === "cancel" &&
        ["requested_demo", "reserved_demo"].includes(v.state)) ||
      (action === "pickup" && v.state === "reserved_demo") ||
      (action === "return" && v.state === "picked_up_demo")
    )
  )
    return "invalid_transition";
  await client.query(
    `insert into ${events}(request_id,rental_id,action,recorded_by) values($1,$2,$3,$4)`,
    [requestId, rentalId, action, actor],
  );
  return "recorded";
}
