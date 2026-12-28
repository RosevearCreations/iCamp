import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { closeAuthorizationPoolForTests } from "../lib/authz/postgres.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD293_OPERATIONS_ACK !== "ISOLATED_DB_ONLY" ||
  process.env.DATABASE_URL !==
    "postgresql://postgres:postgres@127.0.0.1:5432/icamp_ci"
)
  throw new Error("Requires isolated CI PostgreSQL.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
async function one(sql, params = []) {
  const result = await db.query(sql, params);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}
try {
  const key = randomUUID();
  const { id: actor } = await one(
    "insert into icamp_private.user_accounts(email_normalized,account_type) values($1,'staff') returning id",
    [key + "@test.invalid"],
  );

  const { id: org } = await one(
    "insert into public.organizations(name,slug) values('Rental test',$1) returning id",
    ["org-" + key],
  );
  const { id: camp } = await one(
    "insert into public.campgrounds(organization_id,name,slug,lifecycle_state) values($1,'CI operations',$2,'active') returning id",
    [org, "camp-" + key],
  );
  const { id: assignment } = await one(
    "insert into icamp_private.campground_assignments(user_id,organization_id,campground_id) values($1,$2,$3) returning id",
    [actor, org, camp],
  );
  await one(
    "insert into icamp_private.campground_assignment_roles(assignment_id,role_id) select $1,id from icamp_private.roles where role_kind='template' and role_code='campground_manager' returning role_id",
    [assignment],
  );
  await db.query(
    "insert into icamp_private.campground_assignment_roles(assignment_id,role_id) select $1,id from icamp_private.roles where role_code in ('finance','maintenance','maintenance_main_foreman','front_desk') and role_kind='template'",
    [assignment],
  );
  const { id: userId } = await one(
    "insert into icamp_private.user_accounts(email_normalized,account_type,account_state) values($1,'guest','active') returning id",
    ["guest-" + key + "@test.invalid"],
  );

  const campgroundId = camp;
  const code = "CI293" + key.slice(0, 8);
  const { id: section } = await one(
    "insert into public.campground_sections(organization_id,campground_id,name,code,sort_order) values($1,$2,'CI rental section','CIR',1) returning id",
    [org, camp],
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
  await db.query("commit");
  const ctx = { actorUserId: actor, campgroundId: camp };
  const waste = await import("../lib/garbage-service/postgres.mjs");
  await db.query(
    "insert into garbage_service_policies(organization_id,campground_id,stream,service_mode,enabled,fee_cents,updated_by_user_id) values($1,$2,'garbage','included_site_pickup',true,0,$3)",
    [org, camp, actor],
  );
  assert.deepEqual(
    await waste
      .requestGarbagePickup({
        ...ctx,
        accommodationId: site,
        stream: "garbage",
        mode: "included_site_pickup",
        clientRequestId: randomUUID(),
      })
      .then(() =>
        one(
          "select fee_cents,billing_state from garbage_pickup_requests where campground_id=$1",
          [camp],
        ),
      ),
    { fee_cents: 0, billing_state: "not_applicable" },
  );
  await waste.closeGarbageServicePoolForTests();
  const insp = await import("../lib/inspections/postgres.mjs");
  try {
    const categories = await one(
      "select c.id cat,p.id pri from maintenance_categories c join maintenance_priority_policies p on p.campground_id=c.campground_id where c.campground_id=$1 and p.priority_key='urgent' and category_code='fire'",
      [camp],
    );
    const templateId = await insp.createInspectionTemplate({
      ...ctx,
      targetKind: "site",
      accommodationId: site,
      name: "Demo fire safety",
      failureCategoryId: categories.cat,
      failurePriorityPolicyId: categories.pri,
      signoffRequired: true,
      itemsText: "Inspect fire ring",
    });
    const occurrenceId = await insp.startInspection({ ...ctx, templateId });
    const { id: templateItemId } = await one(
      "select i.id from inspection_occurrences o join inspection_template_items i on i.template_version_id=o.template_version_id where o.id=$1",
      [occurrenceId],
    );
    await insp.recordInspectionResult({
      ...ctx,
      occurrenceId,
      templateItemId,
      resultValue: "fail",
      note: "Simulated missing safety equipment",
      expectedRowVersion: 1,
    });
    const version = await one(
      "select row_version from inspection_occurrences where id=$1",
      [occurrenceId],
    );
    await insp.submitInspection({
      ...ctx,
      occurrenceId,
      expectedRowVersion: Number(version.row_version),
    });
    assert.equal(
      (
        await one(
          "select count(*) corrective from inspection_corrective_actions where campground_id=$1",
          [camp],
        )
      ).corrective,
      "1",
    );
  } finally {
    await insp.closeInspectionPoolForTests();
  }
  const { ingestPaymentProviderEvent: ingest, closePaymentsPoolForTests: cp } =
    await import("../lib/payments/postgres.mjs");
  const {
    syncReservationDocuments: sync,
    closeReservationDocumentsPoolForTests: cd,
  } = await import("../lib/reservation-documents/postgres.mjs");
  const { requestReservationRefund: refund, closeRefundsPoolForTests: cr } =
    await import("../lib/refunds/postgres.mjs");
  for (let status of ["failed", "captured"]) {
    const dayOffset = status === "failed" ? 10 : 20;
    const { id: r } = await one(
      "insert into reservations(organization_id,campground_id,accommodation_id,guest_user_id,arrival_date,departure_date,status) values($1,$2,$3,$4,current_date+$5::integer,current_date+$5::integer+2,'pending') returning id",
      [org, camp, site, userId, dayOffset],
    );
    const context = [org, camp, r, userId];
    await db.query(
      "insert into reservation_checkout_details(organization_id,campground_id,reservation_id,guest_user_id,primary_first_name,primary_last_name,contact_email,contact_phone,occupant_count,lodging_kind,booking_rules_snapshot,pricing_snapshot,currency_code,stay_subtotal_cents,charge_total_cents,quoted_total_cents,rules_acknowledged_at) values($1,$2,$3,$4,'Test','Guest','test@example.invalid','0000000000',2,'tent','{}','{}','CAD',5000,0,5000,now())",
      context,
    );
    const { id: s } = await one(
      "insert into reservation_payment_schedules(organization_id,campground_id,reservation_id,guest_user_id,policy_snapshot,booking_date,arrival_date,currency_code,reservation_total_cents,booking_deposit_cents,reservation_balance_cents,security_deposit_cents,security_deposit_due_stage,balance_due_mode,balance_due_date,booking_due_cents,total_payable_cents) values($1,$2,$3,$4,'{}',current_date,current_date+$5::int,'CAD',5000,5000,0,0,'with_deposit','at_booking',current_date,5000,5000) returning id",
      [...context, dayOffset],
    );
    const { id: pay } = await one(
      "insert into reservation_payments(organization_id,campground_id,reservation_id,guest_user_id,payment_schedule_id,provider_key,provider_payment_reference,idempotency_key,payment_purpose,amount_cents,currency_code,payment_state) values($1,$2,$3,$4,$5,'mock',$6,$6,'booking_due',5000,'CAD','submitted') returning id",
      [...context, s, s],
    );
    const evt = {
      providerKey: "mock",
      providerPaymentReference: s,
      providerEventId: randomUUID(),
      eventType: "payment." + status,
      eventStatus: status,
      amountCents: 5000,
      currencyCode: "CAD",
      occurredAt: new Date(),
      sandbox: true,
    };

    const events = await Promise.all([ingest(evt), ingest(evt)]);
    assert.equal(events.filter((e) => e.duplicate).length, 1);
    assert.equal(
      (
        await one(
          "select count(*) n from icamp_private.payment_provider_events where payment_id=$1",
          [pay],
        )
      ).n,
      "1",
    );
    if (status === "failed") {
      assert.equal((await sync({ userId, reservationId: r })).confirmed, false);
      assert.deepEqual(
        await one(
          "select status,(select count(*) from reservation_receipts where reservation_id=$1) receipts,(select count(*) from reservation_payments where reservation_id=$1 and payment_state='captured') paid from reservations where id=$1",
          [r],
        ),
        { status: "pending", receipts: "0", paid: "0" },
      );
      continue;
    }
    const args = {
      actorUserId: actor,
      campgroundId: camp,
      reservationId: r,
      originalPaymentId: pay,
      amountCents: 5001,
      reason: "Fictional cancellation refund",
      idempotencyKey: randomUUID(),
    };
    await assert.rejects(refund(args), /exceeds the unrefunded/u);
    const {
      cancelManagedReservation: cancel,
      closeReservationManagementPoolForTests: cm,
    } = await import("../lib/reservation-management/postgres.mjs");
    const can = {
      actorUserId: actor,
      campgroundId: camp,
      reservationId: r,
      expectedRowVersion: 1,
      reason: "Fictional test cancellation",
      idempotencyKey: randomUUID(),
    };
    assert.equal((await cancel(can)).idempotent, false);
    assert.equal((await cancel(can)).idempotent, true);
    await cm();
    const valid = { ...args, amountCents: 5000, refundKind: "cancellation" };
    const [a, b] = await Promise.all([refund(valid), refund(valid)]);
    assert.equal(a.id, b.id);
    await assert.rejects(
      refund({ ...valid, amountCents: 4999 }),
      /different request/u,
    );
    assert.equal(
      (
        await one(
          "select count(*) n from reservation_refunds where reservation_id=$1",
          [r],
        )
      ).n,
      "1",
    );
    assert.equal(
      (
        await one(
          "select count(*) n from icamp_private.audit_events where subject_id=$1 and action_key='reservation.refund.request'",
          [a.id],
        )
      ).n,
      "1",
    );
  }
  await Promise.all([cp(), cd(), cr()]);
  console.log(
    "293 PASS free pickup, failed inspection follow-up, simulated tender replay, failed payment, refund ceiling and cancellation replay",
  );
} finally {
  await db.end();
  await closeAuthorizationPoolForTests();
}
