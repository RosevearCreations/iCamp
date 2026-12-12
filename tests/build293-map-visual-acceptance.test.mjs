import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("rejected map is diagnostic only and selected gallery uses linked IDs", () => {
  const ui = readFileSync(
    new URL(
      "../app/workspaces/management/campgrounds/camp-rosevear-map/canonical-map.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    ui,
    /\[showDiagnostic, setShowDiagnostic\] = useState\(false\)/u,
  );
  assert.match(ui, /entity\.photos\.map/u);
  assert.match(ui, /private-gallery\/" \+ photo\.mediaId/u);
  assert.match(ui, /\{item\.code\}/u);
  assert.match(ui, /Terrain diagnostic/u);
  const source = readFileSync(
    new URL("../lib/build293/canonical-map.mjs", import.meta.url),
    "utf8",
  );
  assert.match(source, /photos: row\.galleryPhotos/u);
  assert.match(source, /g\.optimized_id/u);
  assert.match(source, /auth\.permissions/u);
});
