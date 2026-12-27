import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { closeAuthorizationPoolForTests } from "../lib/authz/postgres.mjs";
import {
  saveRentalOffer,
  submitRentalPlanningRequest,
  listManagedRentalRequests,
  reviewRentalPlanningRequest,
  closeRentalPlannerPoolForTests,
} from "../lib/rental-planner/postgres.mjs";
import {
  reserveRentalAsset264,
  cancelRentalAsset264,
  closeRentalAllocation264PoolForTests,
} from "../lib/rental-planner/allocations264-postgres.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD304_RENTAL_ACK !== "ISOLATED_DB_ONLY" ||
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
    "insert into public.campgrounds(organization_id,name,slug,lifecycle_state) values($1,'CI rentals',$2,'active') returning id",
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
  const { id: userId } = await one(
    "insert into icamp_private.user_accounts(email_normalized,account_type,account_state) values($1,'guest','active') returning id",
    ["guest-" + key + "@test.invalid"],
  );

  const campgroundId = camp;
  const code = "CI304" + key.slice(0, 8);
  const { day } = await one("select (current_date+3)::text as day");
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
  const { id: reservationId } = await one(
    `insert into public.reservations(organization_id,campground_id,accommodation_id,guest_user_id,arrival_date,departure_date,status)
 values($1,$2,$3,$4,$5::date-2,$5::date+1,'confirmed') returning id`,
    [org, campgroundId, site, userId, day],
  );

  const { id: assetId } = await one(
    "insert into public.operational_assets(organization_id,campground_id,asset_class,code,display_name,operating_state) values($1,$2,'equipment','CART304','Fictional cart','operational') returning id",
    [org, camp],
  );
  await db.query(
    "insert into public.operational_equipment(asset_id,organization_id,campground_id,equipment_type) values($1,$2,$3,'cart')",
    [assetId, org, camp],
  );
  await db.query("commit");
  const manager = { actorUserId: actor, campgroundId };
  const offerId = await saveRentalOffer({
    ...manager,
    assetId,
    expectedRowVersion: 0,
    input: {
      description: "Fictional cart for isolated checks.",
      maxDays: 2,
      isPublished: true,
      acceptingRequests: true,
    },
  });
  const version = await one(
    "select row_version from icamp_private.rental_planning_offers where id=$1",
    [offerId],
  );
  const edit = {
    ...manager,
    assetId,
    offerId,
    expectedRowVersion: Number(version.row_version),
    input: {
      description: "Updated equipment instructions for testing.",
      maxDays: 2,
      isPublished: true,
      acceptingRequests: true,
    },
  };
  assert.equal(await saveRentalOffer(edit), offerId);
  await assert.rejects(saveRentalOffer(edit), /offer changed/u);
  const guest = {
    userId,
    offerId,
    reservationId,
    input: {
      startDate: day,
      endDate: day,
      clientRequestId: randomUUID(),
      guestNote: "Synthetic note",
    },
  };
  const requestId = await submitRentalPlanningRequest(guest);
  assert.equal(await submitRentalPlanningRequest(guest), requestId);
  await assert.rejects(
    submitRentalPlanningRequest({
      ...guest,
      input: { ...guest.input, guestNote: "Changed" },
    }),
    /another submission/u,
  );
  const read = async () =>
    (await listManagedRentalRequests({ userId: actor, campgroundId })).find(
      (row) => row.id === requestId,
    );
  const decision = {
    ...manager,
    requestId,
    expectedRowVersion: (await read()).rowVersion,
  };
  await reviewRentalPlanningRequest({ ...decision, decision: "reviewed" });
  await assert.rejects(
    reviewRentalPlanningRequest({ ...decision, decision: "declined" }),
    /changed/u,
  );
  const reserve = {
    ...manager,
    input: {
      requestId,
      staffSafetyReview: "Synthetic equipment review for isolated CI.",
    },
  };
  const [allocationId, duplicate] = await Promise.all([
    reserveRentalAsset264(reserve),
    reserveRentalAsset264(reserve),
  ]);
  assert.equal(duplicate, allocationId);
  const decline = {
    ...decision,
    decision: "declined",
    expectedRowVersion: (await read()).rowVersion,
  };
  await assert.rejects(
    reviewRentalPlanningRequest(decline),
    /Cancel the original/u,
  );
  await cancelRentalAsset264({ ...manager, allocationId });
  await reviewRentalPlanningRequest(decline);
  assert.equal((await read()).status, "declined");
  console.log(
    "304 PASS guest retry, stale staff review, concurrent allocation, cancellation and decline",
  );
} finally {
  await Promise.all([
    closeRentalPlannerPoolForTests(),
    closeRentalAllocation264PoolForTests(),
    closeAuthorizationPoolForTests(),
    db.end(),
  ]);
}
