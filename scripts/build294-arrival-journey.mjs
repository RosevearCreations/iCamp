import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  checkInReservation,
  closeFrontDeskCheckInPoolForTests,
} from "../lib/front-desk-check-in/postgres.mjs";
import {
  checkOutReservation,
  closeFrontDeskCheckOutPoolForTests,
} from "../lib/front-desk-check-out/postgres.mjs";
import {
  provisionReservationCredential,
  closeCredentialLifecyclePoolForTests,
} from "../lib/access-credential-lifecycle/postgres.mjs";
import {
  saveRecreationEvent,
  requestRecreationRegistration,
  reviewRecreationRequest,
  withdrawRecreationRequest,
} from "../lib/recreation-events/postgres.mjs";

// Called only by the isolated scheduling suite. Never log pass material.
export async function verifyArrivalJourney(db, camp, actorUserId, create) {
  if (
    process.env.CI !== "true" ||
    process.env.ICAMP_APP_ENV !== "test" ||
    process.env.ICAMP_BUILD305_SCHEDULING_ACK !== "ISOLATED_DB_ONLY" ||
    process.env.DATABASE_URL !==
      "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
  )
    throw new Error("Requires isolated CI PostgreSQL.");
  const { id: campgroundId, organization_id: org } = camp;
  const code = "CI294" + randomUUID().slice(0, 8);
  async function one(sql, params) {
    const data = await db.query(sql, params);
    assert.equal(data.rowCount, 1);
    return data.rows[0];
  }
  try {
    const { id: userId } = await one(
      "insert into icamp_private.user_accounts(email_normalized,account_type,account_state) values($1,'guest','active') returning id",
      [code.toLowerCase() + "@test.invalid"],
    );
    const { id: section } = await one(
      "insert into public.campground_sections(organization_id,campground_id,name,code,sort_order) values($1,$2,'Synthetic arrivals',$3,294) returning id",
      [org, campgroundId, code],
    );
    await db.query("begin");
    const { id: map } = await one(
      "insert into icamp_private.campground_map_objects(organization_id,campground_id,section_id,object_kind,object_code,display_name) values($1,$2,$3,'site',$4,'Synthetic arrival') returning id",
      [org, campgroundId, section, code],
    );
    const { id: site } = await one(
      "insert into public.accommodations(organization_id,campground_id,section_id,map_object_id,accommodation_kind,code,display_name) values($1,$2,$3,$4,'campsite',$5,'Synthetic arrival') returning id",
      [org, campgroundId, section, map, code],
    );
    await db.query(
      "insert into public.campsites(accommodation_id,organization_id,campground_id) values($1,$2,$3)",
      [site, org, campgroundId],
    );
    const { id: reservationId, row_version } = await one(
      `insert into public.reservations(organization_id,campground_id,accommodation_id,guest_user_id,arrival_date,departure_date,status)
 values($1,$2,$3,$4,$5::date-2,$5::date+1,'confirmed') returning id,row_version`,
      [org, campgroundId, site, userId, camp.day],
    );
    await db.query("commit");
    const scope = { actorUserId, campgroundId, reservationId };
    const pass = {
      ...scope,
      idempotencyKey: randomUUID(),
      input: { credentialType: "qr_pass", subjectLabel: "Synthetic arrival" },
    };
    await assert.rejects(
      provisionReservationCredential(pass),
      /after front desk check-in/u,
    );
    const arrival = {
      ...scope,
      expectedRowVersion: Number(row_version),
      input: {
        occupantCount: 1,
        credentialRequestCount: 1,
        rulesAcknowledged: true,
      },
    };
    const first = await checkInReservation(arrival);
    assert.equal(first.idempotent, false);
    assert.equal((await checkInReservation(arrival)).idempotent, true);
    await assert.rejects(
      checkInReservation({
        ...arrival,
        input: { ...arrival.input, credentialRequestCount: 2 },
      }),
      /different details/u,
    );
    const issued = await provisionReservationCredential(pass);
    assert.ok(issued.generatedSecret);
    const retry = await provisionReservationCredential(pass);
    assert.equal(retry.assignment.id, issued.assignment.id);
    assert.ok(retry.generatedSecret === null);
    const audit = await one(
      "select reason,metadata from icamp_private.audit_events where campground_id=$1 and subject_id=$2 and action_key='access.credential.lifecycle.provision' and outcome='succeeded'",
      [campgroundId, issued.assignment.credentialId],
    );
    assert.ok(audit.reason?.trim());
    assert.equal(audit.metadata.generatedSecretStored, false);
    const eventId = await saveRecreationEvent({
      ...create,
      input: {
        ...create.input,
        locationName: "CI field " + code,
        requiresRegistration: true,
        acceptingRequests: true,
        capacityPlaces: 1,
      },
    });
    const guest = {
      eventId,
      userId,
      reservationId,
      input: {
        partySize: 1,
        guestNote: "Fictional",
        clientRequestId: randomUUID(),
      },
    };
    const requestId = await requestRecreationRegistration(guest);
    assert.equal(await requestRecreationRegistration(guest), requestId);
    const decision = {
      requestId,
      campgroundId,
      actorUserId,
      decision: "reviewed",
      expectedRowVersion: 1,
    };
    await reviewRecreationRequest(decision);
    await assert.rejects(
      reviewRecreationRequest({ ...decision, decision: "declined" }),
      /changed/u,
    );
    await withdrawRecreationRequest({ userId, requestId });
    await withdrawRecreationRequest({ userId, requestId });
    assert.equal(
      (
        await one(
          "select status from icamp_private.recreation_registration_requests where id=$1",
          [requestId],
        )
      ).status,
      "withdrawn",
    );
    const updated = await one(
      "select row_version from public.reservations where id=$1",
      [reservationId],
    );
    await checkOutReservation({
      ...scope,
      expectedRowVersion: Number(updated.row_version),
      input: { departureConfirmed: true, credentialReturnState: "complete" },
    });
    const end = await one(
      "select a.lifecycle_state,c.status from public.reservation_access_credential_assignments a join public.access_credentials c on c.id=a.credential_id where a.id=$1",
      [issued.assignment.id],
    );
    assert.equal(end.status, "revoked");
    assert.equal(end.lifecycle_state, "revoked");
    await assert.rejects(checkInReservation(arrival), /no longer checked in/u);
    console.log(
      "294/305 PASS arrival, QR issue and retry, guest event request, staff review, withdrawal, checkout and revocation",
    );
  } finally {
    await Promise.all([
      closeFrontDeskCheckInPoolForTests(),
      closeFrontDeskCheckOutPoolForTests(),
      closeCredentialLifecyclePoolForTests(),
    ]);
  }
}
