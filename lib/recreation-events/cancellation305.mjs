// One transaction, caller has already verified event.manage.
export async function cancelEventAndRequests305(client, input, audit) {
  const {
    actorUserId,
    actorSessionId,
    campgroundId,
    eventId,
    expectedRowVersion,
  } = input;
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 10 || reason.length > 500 || /\p{Cc}/u.test(reason))
    throw new Error(
      "Cancellation reason must contain 10–500 readable characters.",
    );
  if (!Number.isSafeInteger(expectedRowVersion) || expectedRowVersion < 1)
    throw new Error("Event version is invalid.");
  await client.query("select pg_advisory_xact_lock(hashtext($1))", [
    "icamp-recreation-schedule:" + campgroundId,
  ]);
  const source = await client.query(
    `select id,organization_id,campground_id,status,row_version
     from icamp_private.campground_recreation_events
     where id=$1 and campground_id=$2 for update`,
    [eventId, campgroundId],
  );
  if (source.rowCount !== 1)
    throw new Error("Event not found in this campground.");
  const event = source.rows[0];
  if (event.status === "cancelled") {
    const remaining = await client.query(
      `select id from icamp_private.recreation_registration_requests
       where event_id=$1 and campground_id=$2 and organization_id=$3
         and status in ('pending','reviewed') limit 1`,
      [eventId, campgroundId, event.organization_id],
    );
    if (remaining.rowCount)
      throw new Error("Cancelled event requires request reconciliation.");
    return { eventId, releasedRequests: 0, releasedPlaces: 0, reused: true };
  }
  if (
    event.status !== "scheduled" ||
    Number(event.row_version) !== expectedRowVersion
  )
    throw new Error("Event changed; refresh and review the latest details.");
  const active = await client.query(
    `select id,status,party_size from icamp_private.recreation_registration_requests
     where event_id=$1 and campground_id=$2 and organization_id=$3
       and status in ('pending','reviewed')
     order by id for update`,
    [eventId, campgroundId, event.organization_id],
  );
  const auditScope = {
    actorUserId,
    actorSessionId,
    organizationId: event.organization_id,
    campgroundId,
    permissionKey: "event.manage",
    reason,
  };
  let releasedPlaces = 0;
  for (const request of active.rows) {
    const result = await client.query(
      `update icamp_private.recreation_registration_requests
       set status='declined',reviewed_by_user_id=$4,reviewed_at=statement_timestamp()
       where id=$1 and campground_id=$2 and organization_id=$3
         and event_id=$5 and status in ('pending','reviewed')`,
      [request.id, campgroundId, event.organization_id, actorUserId, eventId],
    );
    if (result.rowCount !== 1)
      throw new Error("Request changed during cancellation.");
    releasedPlaces += Number(request.party_size);
    await audit(client, {
      ...auditScope,
      actionKey: "recreation.request.review",
      subjectType: "recreation.request",
      subjectId: request.id,
      beforeState: { status: request.status },
      afterState: { status: "declined" },
      metadata: { disposition: "event_cancelled", eventId },
    });
  }
  const saved = await client.query(
    `update icamp_private.campground_recreation_events
     set status='cancelled',accepting_requests=false,updated_by_user_id=$4
     where id=$1 and campground_id=$2 and organization_id=$3
       and status='scheduled' and row_version=$5`,
    [
      eventId,
      campgroundId,
      event.organization_id,
      actorUserId,
      expectedRowVersion,
    ],
  );
  if (saved.rowCount !== 1)
    throw new Error("Event changed during cancellation.");
  await audit(client, {
    ...auditScope,
    actionKey: "recreation.event.update",
    subjectType: "recreation.event",
    subjectId: eventId,
    beforeState: { status: "scheduled", rowVersion: expectedRowVersion },
    afterState: {
      status: "cancelled",
      acceptingRequests: false,
      releasedRequests: active.rowCount,
      releasedPlaces,
    },
    metadata: { disposition: "event_cancelled", externalMessagesIssued: false },
  });
  return {
    eventId,
    releasedRequests: active.rowCount,
    releasedPlaces,
    reused: false,
  };
}
