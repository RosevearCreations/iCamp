import { createHash } from "node:crypto";
import { buildMediaObjectKey, validateMediaUpload } from "../media/validation.mjs";

const bucketKey = "icamp-internal-media";
const organizationId = "a8500000-0000-4000-8000-000000000001";
const campgroundId = "a8500000-0000-4000-8000-000000000002";
const catalogueSha =
  "37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function require(condition, message) {
  if (!condition) throw new Error(message);
}

// This core is server-only; callers must independently verify a live session,
// both campground permissions, exact manifest slot and canonical entity binding.
export function privateGalleryObject293(scope, file) {
  require(
    scope.organizationId === organizationId &&
      scope.campgroundId === campgroundId &&
      scope.publication === "private_draft_noindex" &&
      scope.sourceSha256 === catalogueSha,
    "Wrong private import scope.",
  );
  require(
    ["site", "cabin", "facility"].includes(file.kind) &&
      /^[A-Za-z0-9-]{1,32}$/u.test(file.code) &&
      (file.kind === "facility"
        ? ["overview", "approach", "feature", "alternate"]
        : ["entrance", "rear", "left", "right"]
      ).includes(file.view) &&
      ["source", "thumbnail", "optimized"].includes(file.variant) &&
      /^[a-f0-9]{64}$/u.test(file.sha256),
    "Invalid private gallery slot.",
  );
  const hash = digest(
    JSON.stringify([
      organizationId,
      campgroundId,
      catalogueSha,
      file.kind,
      file.code,
      file.view,
      file.variant,
      file.sha256,
    ]),
  );
  const assetId =
    hash.slice(0, 8) +
    "-" +
    hash.slice(8, 12) +
    "-5" +
    hash.slice(13, 16) +
    "-8" +
    hash.slice(17, 20) +
    "-" +
    hash.slice(20, 32);
  return {
    bucketKey,
    objectKey: buildMediaObjectKey({
      organizationId,
      campgroundId,
      assetId,
      canonicalExtension: ".webp",
    }),
  };
}

// No database association is written here. A caller must persist associations
// transactionally only after all three objects independently match their digests.
export async function transferPrivateGalleryVariant293({
  scope,
  file,
  bytes,
  adapter,
  readObject,
}) {
  const target = privateGalleryObject293(scope, file);
  require(bytes instanceof Uint8Array, "Image bytes required.");
  const validation = validateMediaUpload({
    classification: "internal",
    filename: "image.webp",
    contentType: "image/webp",
    byteSize: bytes.byteLength,
    headerBytes: bytes,
  });
  require(
    validation.ok && validation.bucketKey === bucketKey,
    "Private image validation failed.",
  );
  require(digest(bytes) === file.sha256, "Source checksum mismatch.");
  let created = false;
  try {
    await adapter.uploadValidatedObject({
      ...target,
      contentType: "image/webp",
      body: bytes,
    });
    created = true;
  } catch {
    // A failed create may mean a previous attempt succeeded. Never upsert.
    // Readback of exact bytes is mandatory before treating it as resumable.
  }
  const stored = await readObject(target);
  require(
    stored instanceof Uint8Array &&
      stored.byteLength === bytes.byteLength &&
      digest(stored) === file.sha256,
    "Private storage readback did not match.",
  );
  return { ...target, sha256: file.sha256, byteSize: bytes.byteLength, created };
}
