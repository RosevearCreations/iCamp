import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("store staff review is bound to the rendered cart version", () => {
  const page = read("../app/workspaces/management/campgrounds/store/page.tsx");
  const action = read(
    "../app/workspaces/management/campgrounds/store/actions.ts",
  );
  const source = read("../lib/store-cart/postgres.mjs").split(
    "export async function reviewStoreCart(",
  )[1];
  assert.match(page, /name="rowVersion"\s+value=\{cart\.rowVersion\}/u);
  assert.match(
    action,
    /expectedRowVersion: Number\(field\(form, "rowVersion"\)\)/u,
  );
  assert.match(source, /Number\.isSafeInteger\(expectedRowVersion\)/u);
  assert.match(
    source,
    /Number\(before\.rows\[0\]\.row_version\) !== expectedRowVersion/u,
  );
  assert.match(source, /where id=\$1 and campground_id=\$2 for update/u);
  assert.match(
    source,
    /where id=\$1 and campground_id=\$4 and row_version=\$5/u,
  );
  assert.match(source, /and review_state='submitted' returning id/u);
  assert.match(source, /saved\.rowCount !== 1/u);
  assert.match(source, /payment: false/u);
  assert.match(source, /stockReserved: false/u);
});

test("302 positive review locks the current scoped catalog and rejects missing or unpublished lines", () => {
  const source = read("../lib/store-cart/postgres.mjs").split(
    "export async function reviewStoreCart(",
  )[1];
  const guard = source.indexOf('if (decision === "reviewed")');
  const lock = source.indexOf("order by p.id for share of p");
  const save = source.indexOf("update icamp_private.guest_store_cart_drafts");
  assert.ok(
    guard > source.indexOf("for update") && guard < lock && lock < save,
  );
  const check = source.slice(guard, save);
  assert.match(
    check,
    /p\.campground_id=l\.campground_id and p\.organization_id=l\.organization_id/u,
  );
  assert.match(
    check,
    /l\.cart_id=\$1 and l\.campground_id=\$2 and l\.organization_id=\$3/u,
  );
  assert.match(check, /products\.rowCount === 0/u);
  assert.match(
    check,
    /products\.rowCount !== products\.rows\[0\]\.line_count/u,
  );
  assert.match(check, /row\.is_published !== true/u);
  assert.match(check, /throw new Error/u);
});
