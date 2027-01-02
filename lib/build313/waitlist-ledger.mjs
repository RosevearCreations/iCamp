const fixtures = "icamp_private.camp_rosevear_operations293",
  events = "icamp_private.rosevear_event_waitlist313";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function summary(client) {
  const registrations = (
    await client.query(`select r.fixture_id id,r.payload->>'event_id' event_id,(r.payload->>'party_size')::int party_size,r.payload->>'state' imported_state,
 case e.action when 'promote' then 'confirmed_demo' when 'cancel' then 'cancelled_demo' else r.payload->>'state' end state
 from ${fixtures} r left join lateral(select action from ${events} where registration_id=r.fixture_id order by sequence desc limit 1)e on true where r.section='event_registrations' and r.payload @> '{"fictional":true,"real_notification":false}' order by r.fixture_id`)
  ).rows;
  const descriptions = (
    await client.query(`select f.fixture_id id,f.payload->>'name' name,f.payload->>'state' state,(f.payload->>'capacity')::int capacity,
 (select count(*)=1 from ${fixtures} q where q.section='qualifications' and q.payload->>'employee_id'=f.payload->>'staff_id' and q.payload->>'status'='simulated_approved' and (q.payload->>'expires_on')::date>=substring(f.payload->>'start_at',1,10)::date)
 and exists(select 1 from ${fixtures} s where s.section='employees' and s.fixture_id=f.payload->>'staff_id' and s.payload->>'status'='active_demo') staff_ready,
 exists(select 1 from ${fixtures} c where c.section='facility_closures' and c.payload->>'facility_code'=f.payload->>'facility_code' and c.payload->>'status' is distinct from 'cancelled_demo'
 and (c.payload->>'start')::timestamptz<(f.payload->>'end_at')::timestamptz and (f.payload->>'start_at')::timestamptz<(c.payload->>'end')::timestamptz) closure
 from ${fixtures} f where f.section='recreation_events' and f.payload @> '{"fictional":true}' order by f.fixture_id`)
  ).rows;
  const schedule = descriptions.map((e) => {
    const regs = registrations.filter((r) => r.event_id === e.id);
    const confirmed = regs
        .filter((r) => r.state === "confirmed_demo")
        .reduce((n, r) => n + r.party_size, 0),
      waitlist = regs.filter((r) => r.state === "waitlist_demo");
    return {
      ...e,
      confirmed,
      waiting: waitlist.reduce((n, r) => n + r.party_size, 0),
      first_waiting: waitlist[0]?.id ?? null,
    };
  });
  return {
    registrations,
    schedule,
    recent: (
      await client.query(
        `select request_id,registration_id,action,recorded_at::text stamp,real_notification from ${events} order by sequence desc limit 100`,
      )
    ).rows,
  };
}
export async function waitlistLedger313(client, actor, input = null) {
  if (!input) return summary(client);
  const { requestId, registrationId, action } = input;
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-EVENT-REGISTRATIONS-[0-9]+$/.test(registrationId ?? "") ||
    !["promote", "cancel"].includes(action)
  )
    return "invalid";
  const source = (
    await client.query(
      `select payload from ${fixtures} where fixture_id=$1 and section='event_registrations' and payload @> '{"fictional":true,"real_notification":false}' for share`,
      [registrationId],
    )
  ).rows[0]?.payload;
  if (!source) return "invalid";
  const lock = (
    await client.query(
      `select fixture_id from ${fixtures} where fixture_id=$1 and section='recreation_events' for update`,
      [source.event_id],
    )
  ).rows[0];
  if (!lock) return "invalid";
  const prior = (
    await client.query(
      `select registration_id,action,recorded_by from ${events} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (prior)
    return prior.registration_id === registrationId &&
      prior.action === action &&
      prior.recorded_by === actor
      ? "replayed"
      : "conflict";
  const snap = await summary(client),
    r = snap.registrations.find((x) => x.id === registrationId),
    e = snap.schedule.find((x) => x.id === source.event_id);
  if (!r || !e) return "invalid";
  if (action === "promote") {
    if (r.state !== "waitlist_demo" || e.state !== "scheduled_demo")
      return "invalid_transition";
    if (!e.staff_ready || e.closure) return "readiness";
    if (e.first_waiting !== r.id) return "queue";
    if (
      !Number.isSafeInteger(r.party_size) ||
      r.party_size <= 0 ||
      e.confirmed + r.party_size > e.capacity
    )
      return "capacity";
  } else if (!["confirmed_demo", "waitlist_demo"].includes(r.state))
    return "invalid_transition";
  await client.query(
    `insert into ${events}(request_id,registration_id,action,recorded_by) values($1,$2,$3,$4)`,
    [requestId, registrationId, action, actor],
  );
  return "recorded";
}
