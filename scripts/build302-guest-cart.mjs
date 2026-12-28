import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { closeAuthorizationPoolForTests } from "../lib/authz/postgres.mjs";
import {
  addToStoreCart,
  listOwnStoreCarts,
  setStoreCartLineQuantity,
  saveStoreDeliveryPlan,
  reviewStoreCart,
  closeStorePoolForTests,
} from "../lib/store-cart/postgres.mjs";
if (
  process.env.CI !== "true" ||
  process.env.ICAMP_APP_ENV !== "test" ||
  process.env.ICAMP_BUILD302_CART_ACK !== "ISOLATED_DB_ONLY" ||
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
    "insert into public.organizations(name,slug) values('Cart test',$1) returning id",
    ["org-" + key],
  );
  const { id: camp } = await one(
    "insert into public.campgrounds(organization_id,name,slug,lifecycle_state) values($1,'CI store',$2,'active') returning id",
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
  const { id: productId } = await one(
    "insert into icamp_private.store_catalog_products(organization_id,campground_id,sku,name,description,category,is_published,reviewed_by_user_id,reviewed_at) values($1,$2,'TEST302','Sample ice','Fictional ice pack','food',true,$3,now()) returning id",
    [org, camp, actor],
  );
  const setStock = (quantity) =>
    db.query(
      "update icamp_private.store_catalog_products set staff_reported_stock=$1,stock_verified_at=now() where id=$2",
      [quantity, productId],
    );
  await setStock(0);
  await assert.rejects(
    addToStoreCart({ userId, campgroundId: camp, productId, quantity: 1 }),
    /available stock/u,
  );
  await setStock(1);
  const cartId = await addToStoreCart({
    userId,
    campgroundId: camp,
    productId,
    quantity: 1,
  });
  const read = async () => (await listOwnStoreCarts({ userId }))[0];
  const base = {
    userId,
    cartId,
    expectedRowVersion: (await read()).rowVersion,
  };
  await assert.rejects(
    addToStoreCart({ userId, campgroundId: camp, productId, quantity: 1 }),
    /available stock/u,
  );
  await assert.rejects(
    setStoreCartLineQuantity({ ...base, productId, quantity: 2 }),
    /available stock/u,
  );
  assert.equal((await read()).lines[0].quantity, 1);
  await setStock(5);
  const attempts = await Promise.allSettled(
    [2, 3].map((quantity) =>
      setStoreCartLineQuantity({ ...base, productId, quantity }),
    ),
  );
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  assert.match(
    attempts.find((a) => a.status === "rejected").reason.message,
    /cart changed/u,
  );
  const input = {
    fulfillmentPreference: "office_pickup",
    deliveryNote: "Synthetic pickup",
  };
  await assert.rejects(
    saveStoreDeliveryPlan({ ...base, input, requestReview: true }),
    /cart changed/u,
  );
  const updated = await read();
  assert.ok([2, 3].includes(updated.lines[0].quantity));
  await setStock(0);
  await assert.rejects(
    saveStoreDeliveryPlan({
      ...base,
      input,
      requestReview: true,
      expectedRowVersion: updated.rowVersion,
    }),
    /available stock/u,
  );
  await setStock(5);
  await saveStoreDeliveryPlan({
    ...base,
    input,
    requestReview: true,
    expectedRowVersion: updated.rowVersion,
  });
  const submitted = await read();
  assert.equal(submitted.reviewState, "submitted");
  await setStock(0);
  await assert.rejects(
    reviewStoreCart({
      cartId,
      actorUserId: actor,
      campgroundId: camp,
      decision: "reviewed",
      expectedRowVersion: submitted.rowVersion,
    }),
    /available stock/u,
  );
  await setStock(5);
  await reviewStoreCart({
    cartId,
    actorUserId: actor,
    campgroundId: camp,
    decision: "reviewed",
    expectedRowVersion: submitted.rowVersion,
  });
  await assert.rejects(
    setStoreCartLineQuantity({
      ...base,
      productId,
      quantity: 0,
      expectedRowVersion: submitted.rowVersion,
    }),
    /cart changed/u,
  );
  const final = await read();
  assert.equal(final.reviewState, "reviewed");
  assert.equal(final.lines[0].quantity, updated.lines[0].quantity);
  console.log(
    "302 PASS simultaneous cart edits, stale submission, staff review and stale removal",
  );
} finally {
  await Promise.all([
    db.end(),
    closeAuthorizationPoolForTests(),
    closeStorePoolForTests(),
  ]);
}
