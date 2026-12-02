import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import pg from "pg";
import { currentImportPool293 } from "./request-pool.mjs";

import { validateManifest293 } from "../../scripts/build293-gallery-preflight.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import { registerMediaAsset } from "../media/postgres.mjs";
import {
  createSupabaseStorageAdapter,
  getMediaStorageConfig,
} from "../media/storage.mjs";
import { inspectGalleryWebpVariant } from "../gallery/image-processing.mjs";
import { inspectOverheadImage } from "../map-images/image-processing.mjs";
import { transferPrivateGalleryVariant293 } from "./private-gallery-transfer.mjs";

export const scope293 = Object.freeze({
  organizationId: "a8500000-0000-4000-8000-000000000001",
  campgroundId: "a8500000-0000-4000-8000-000000000002",
  publication: "private_draft_noindex",
  sourceSha256:
    "37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb",
});
const facilities = [
  "SWIM",
  "DOCK",
  "LAUNCH",
  "BOAT-P",
  "G2",
  "G3",
  "WA",
  "WB",
  "WC",
  "P1",
  "P2",
  "PLAY",
  "ADULT",
  "PIRATE",
  "ARCADE",
  "BALL",
  "AMP-O",
  "AMP-I",
  "OFFICE",
  "STORE",
  "MAINT",
  "WASTE",
  "RENT",
  "G1",
];
const catalogue = {
  is_fictional: true,
  publication: scope293.publication,
  sites: [
    ...Array.from({ length: 328 }, (_, i) => ({
      kind: "campsite",
      site_code: String(i + 1).padStart(3, "0"),
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      kind: "rental_cottage",
      site_code: "C" + String(i + 1).padStart(2, "0"),
    })),
  ],
  facilities: facilities.map((id) => ({ id })),
};
const variants = ["source", "thumbnail", "optimized"];
export const maxUpload293 = 3_500_000;
const digest = (value) => createHash("sha256").update(value).digest("hex");
let pool;
function database() {
  const scoped = currentImportPool293();
  if (scoped) return scoped;
  if (!process.env.DATABASE_URL) throw new Error("Database unavailable.");
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    connectionTimeoutMillis: 5000,
  });
  return pool;
}

export async function authorizeFolder293(session) {
  if (!session || session.user.accountType !== "staff") return false;
  if (session.user.mfaRequired && session.assuranceLevel !== "aal2")
    return false;
  const auth = await getCampgroundAuthorization(
    session.user.id,
    scope293.campgroundId,
  );
  if (
    !auth ||
    auth.organizationId !== scope293.organizationId ||
    !auth.permissions.includes("media.manage") ||
    !auth.permissions.includes("accommodation.manage")
  )
    return false;
  const result = await database().query(
    `select id from public.campgrounds
     where id=$1 and organization_id=$2 and slug='camp-rosevear-sample'
       and lifecycle_state='inactive'`,
    [scope293.campgroundId, scope293.organizationId],
  );
  return result.rowCount === 1;
}

function signingKey(secret) {
  return createHmac("sha256", secret)
    .update("icamp-build293-private-folder-plan-v1")
    .digest();
}

function sign(entry, sessionId, secret) {
  return createHmac("sha256", signingKey(secret))
    .update(JSON.stringify([sessionId, entry]))
    .digest("hex");
}

export function createFolderPlan293(raw, sessionId, secret, now = Date.now()) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 3_500_000)
    throw new Error("Manifest is missing or exceeds the transfer limit.");
  const manifest = JSON.parse(raw);
  validateManifest293(catalogue, manifest, scope293.sourceSha256);
  const manifestSha = digest(raw);
  const expiresAt = now + 12 * 60 * 60 * 1000;
  const entries = manifest.images.flatMap((image) =>
    variants.map((variant) => {
      const file = image[variant];
      const entry = {
        kind: image.entity_type,
        code: image.entity_code,
        view: image.view,
        variant,
        path: file.path.replaceAll("\\", "/"),
        sha256: file.sha256,
        width: file.width,
        height: file.height,
        manifestSha,
        expiresAt,
      };
      return { entry, ticket: sign(entry, sessionId, secret) };
    }),
  );
  return { manifestSha, images: 1456, entries };
}

export function checkFolderTicket293(
  entry,
  ticket,
  sessionId,
  secret,
  now = Date.now(),
) {
  if (
    !entry ||
    typeof ticket !== "string" ||
    !/^[a-f0-9]{64}$/u.test(ticket) ||
    !Number.isSafeInteger(entry.expiresAt) ||
    entry.expiresAt <= now
  )
    throw new Error("Import plan expired or invalid.");
  const expected = sign(entry, sessionId, secret);
  if (
    !timingSafeEqual(Buffer.from(ticket, "hex"), Buffer.from(expected, "hex"))
  )
    throw new Error("Import plan does not match this session.");
}

export function verifyFolderImage293(entry, bytes) {
  if (bytes.byteLength > maxUpload293 || bytes.byteLength < 30)
    throw new Error("Image exceeds the supported request size.");
  const buffer = Buffer.from(bytes);
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP" ||
    buffer.readUInt32LE(4) + 8 !== buffer.length ||
    digest(buffer) !== entry.sha256
  )
    throw new Error("Image bytes do not match the approved manifest.");
  const dimensions =
    entry.variant === "source"
      ? inspectOverheadImage(bytes, "image/webp")
      : inspectGalleryWebpVariant(bytes, entry.variant);
  if (dimensions.width !== entry.width || dimensions.height !== entry.height)
    throw new Error("Image dimensions do not match the approved manifest.");
}

export async function stageFolderFile293({ session, entry, ticket, bytes }) {
  if (!(await authorizeFolder293(session)))
    throw new Error("Camp Rosevear permission or private scope unavailable.");
  const config = getMediaStorageConfig();
  if (!config.projectUrl || !config.secretKey)
    throw new Error("Private storage is not configured.");
  checkFolderTicket293(entry, ticket, session.sessionId, config.secretKey);
  verifyFolderImage293(entry, bytes);
  const filename =
    ["cr293", entry.kind, entry.code, entry.view, entry.variant].join("-") +
    ".webp";
  const client = await database().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [
      scope293.campgroundId + ":" + filename,
    ]);
    const existing = await client.query(
      `select id,checksum_sha256,object_key,bucket_key,byte_size,classification,
              lifecycle_state,validation_state
       from icamp_private.media_assets
       where campground_id=$1 and organization_id=$2 and original_filename=$3`,
      [scope293.campgroundId, scope293.organizationId, filename],
    );
    const row = existing.rows[0];
    if (
      existing.rowCount > 1 ||
      (row &&
        (row.checksum_sha256 !== entry.sha256 ||
          row.classification !== "internal" ||
          row.lifecycle_state !== "pending" ||
          row.validation_state !== "validated"))
    )
      throw new Error("Existing staged slot conflicts; no overwrite.");
    const boundedFetch = (url, options) =>
      fetch(url, {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
    const adapter = createSupabaseStorageAdapter({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      fetchImpl: boundedFetch,
    });
    const receipt = await transferPrivateGalleryVariant293({
      scope: scope293,
      file: entry,
      bytes,
      adapter,
      readObject: async (target) => {
        const signed = await adapter.createSignedReadUrl({
          ...target,
          expiresIn: 60,
        });
        const url = new URL(signed.url);
        if (
          url.origin !== new URL(config.projectUrl).origin ||
          !url.pathname.startsWith("/storage/v1/object/sign/")
        )
          throw new Error("Unexpected private readback URL.");
        const response = await boundedFetch(url, { cache: "no-store" });
        if (!response.ok || !response.body)
          throw new Error("Private storage readback failed.");
        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        try {
          for (;;) {
            const next = await reader.read();
            if (next.done) break;
            size += next.value.byteLength;
            if (size > bytes.byteLength)
              throw new Error("Readback exceeds expected size.");
            chunks.push(next.value);
          }
        } finally {
          await reader.cancel().catch(() => undefined);
        }
        return Buffer.concat(chunks, size);
      },
    });
    if (
      row &&
      (row.object_key !== receipt.objectKey ||
        row.bucket_key !== receipt.bucketKey ||
        Number(row.byte_size) !== receipt.byteSize)
    )
      throw new Error("Existing staged record does not match storage.");
    const asset = row
      ? { id: row.id }
      : await registerMediaAsset({
          actorUserId: session.user.id,
          organizationId: scope293.organizationId,
          campgroundId: scope293.campgroundId,
          classification: "internal",
          mediaKind: "image",
          bucketKey: receipt.bucketKey,
          objectKey: receipt.objectKey,
          originalFilename: filename,
          contentType: "image/webp",
          byteSize: receipt.byteSize,
          checksumSha256: receipt.sha256,
          reason:
            "Build 293 private synthetic gallery staging; manifest " +
            entry.manifestSha,
        });
    await client.query("commit");
    return {
      mediaAssetId: asset.id,
      path: entry.path,
      sha256: receipt.sha256,
      state: "PRIVATE_STAGED_VERIFIED",
      reused: Boolean(row),
    };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
