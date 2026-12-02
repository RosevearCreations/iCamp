import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  privateGalleryObject293,
  transferPrivateGalleryVariant293,
} from "../lib/build293/private-gallery-transfer.mjs";

const scope = {
  organizationId: "a8500000-0000-4000-8000-000000000001",
  campgroundId: "a8500000-0000-4000-8000-000000000002",
  publication: "private_draft_noindex",
  sourceSha256:
    "37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb",
};
const bytes = Buffer.from("RIFF0000WEBPfixture");
const file = {
  kind: "site",
  code: "002",
  view: "left",
  variant: "source",
  sha256: createHash("sha256").update(bytes).digest("hex"),
};

test("stable private object names, never public or foreign tenant", () => {
  const target = privateGalleryObject293(scope, file);
  assert.equal(target.bucketKey, "icamp-internal-media");
  assert.deepEqual(target, privateGalleryObject293(scope, file));
  assert.notDeepEqual(
    target,
    privateGalleryObject293(scope, { ...file, variant: "thumbnail" }),
  );
  assert.throws(() =>
    privateGalleryObject293({ ...scope, campgroundId: "foreign" }, file),
  );
  assert.throws(() =>
    privateGalleryObject293({ ...scope, publication: "public" }, file),
  );
});

test("create and retry require actual matching readback bytes", async () => {
  let stored;
  const adapter = {
    async uploadValidatedObject(input) {
      assert.equal(input.bucketKey, "icamp-internal-media");
      if (stored) throw new Error("Already exists");
      stored = Buffer.from(input.body);
    },
  };
  const input = { scope, file, bytes, adapter, readObject: async () => stored };
  assert.equal((await transferPrivateGalleryVariant293(input)).created, true);
  assert.equal((await transferPrivateGalleryVariant293(input)).created, false);
  await assert.rejects(
    transferPrivateGalleryVariant293({
      ...input,
      readObject: async () => Buffer.from("wrong bytes"),
    }),
    /readback did not match/u,
  );
});
