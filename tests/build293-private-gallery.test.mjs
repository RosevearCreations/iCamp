import assert from "node:assert/strict";
import test from "node:test";

import { validGallerySelection293 } from "../lib/build293/private-gallery.mjs";

test("private gallery filters accept exact entity code syntax", () => {
  assert.equal(validGallerySelection293("site", "002"), true);
  assert.equal(validGallerySelection293("cabin", "C01"), true);
  assert.equal(validGallerySelection293("facility", "BOAT-P"), true);
  assert.equal(validGallerySelection293("foreign", "002"), false);
  assert.equal(validGallerySelection293("site", "../002"), false);
  assert.equal(validGallerySelection293("site", ""), false);
});
