const fixtures = "icamp_private.camp_rosevear_operations293",
  events = "icamp_private.rosevear_wifi_events316";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function timestamp(s) {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      s,
    )
  )
    return null;
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  if (
    !Number.isFinite(d.valueOf()) ||
    d.toISOString().slice(0, 10) !== s.slice(0, 10)
  )
    return null;
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : null;
}
async function summary(client) {
  const entitlements = (
    await client.query(`select f.fixture_id id,f.payload->>'state' imported_state,f.payload->>'start_at' start_at,f.payload->>'end_at' end_at,
 p.payload->>'name' package_name,(p.payload->>'device_limit')::int device_limit,
 case e.action when 'activate' then 'active_demo' when 'revoke' then 'revoked_demo' when 'expire' then 'expired_demo' else f.payload->>'state' end state,
 (select count(distinct device_reference)::int from ${events} where entitlement_id=f.fixture_id and outcome='allow_simulated') used_devices,
 (select max(exercise_at)::text from ${events} where entitlement_id=f.fixture_id) last_at
 from ${fixtures} f left join ${fixtures} p on p.fixture_id=f.payload->>'package_id' and p.section='wifi_packages' and p.payload @> '{"fictional":true,"enabled_demo":true,"provider_activation":false}'
 left join lateral(select action from ${events} where entitlement_id=f.fixture_id and action<>'attempt' order by sequence desc limit 1)e on true
 where f.section='wifi_entitlements' and f.payload @> '{"fictional":true,"simulation":true,"provider_activation":false}' order by f.fixture_id`)
  ).rows;
  const recent = (
    await client.query(
      `select request_id,entitlement_id,action,exercise_at::text,device_reference,outcome,provider_activation from ${events} order by sequence desc limit 100`,
    )
  ).rows;
  return { entitlements, recent };
}
export async function wifiLedger316(client, actor, input = null) {
  if (!input) return summary(client);
  const { requestId, entitlementId, action, exerciseAt } = input,
    device =
      typeof input.deviceReference === "string" && input.deviceReference.trim()
        ? input.deviceReference.trim()
        : null,
    t = timestamp(exerciseAt);
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-WIFI-ENTITLEMENTS-[0-9]+$/.test(entitlementId ?? "") ||
    !["activate", "revoke", "expire", "attempt"].includes(action) ||
    t === null ||
    (action === "attempt"
      ? !/^SIM-DEVICE-[0-9]{1,4}$/.test(device ?? "")
      : device !== null)
  )
    return "invalid";
  const lock = (
    await client.query(
      `select fixture_id from ${fixtures} where fixture_id=$1 and section='wifi_entitlements' and payload @> '{"fictional":true,"simulation":true,"provider_activation":false}' for update`,
      [entitlementId],
    )
  ).rows[0];
  if (!lock) return "invalid";
  const old = (
    await client.query(
      `select entitlement_id,action,exercise_at,device_reference,outcome,recorded_by from ${events} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (old)
    return old.entitlement_id === entitlementId &&
      old.action === action &&
      new Date(old.exercise_at).valueOf() === t &&
      old.device_reference === device &&
      old.recorded_by === actor
      ? "replayed:" + old.outcome
      : "conflict";
  const snap = await summary(client),
    e = snap.entitlements.find((x) => x.id === entitlementId);
  if (
    !e ||
    !Number.isInteger(e.device_limit) ||
    e.device_limit < 1 ||
    timestamp(e.start_at) === null ||
    timestamp(e.end_at) === null
  )
    return "unavailable";
  if (e.last_at && t < Date.parse(e.last_at)) return "chronology";
  if (
    action !== "attempt" &&
    !(
      (action === "activate" &&
        e.state === "pending_demo" &&
        t >= Date.parse(e.start_at) &&
        t < Date.parse(e.end_at)) ||
      (action === "revoke" &&
        ["active_demo", "pending_demo"].includes(e.state)) ||
      (action === "expire" &&
        e.state === "active_demo" &&
        t >= Date.parse(e.end_at))
    )
  )
    return "invalid_transition";
  const result = await client.query(
    `insert into ${events}(request_id,entitlement_id,action,exercise_at,device_reference,recorded_by) values($1,$2,$3,$4,$5,$6) returning outcome`,
    [requestId, entitlementId, action, exerciseAt, device, actor],
  );
  return result.rows[0].outcome;
}
