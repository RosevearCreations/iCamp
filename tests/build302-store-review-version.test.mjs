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
