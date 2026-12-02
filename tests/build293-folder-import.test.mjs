import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  checkFolderTicket293,
  createFolderPlan293,
  verifyFolderImage293,
  scope293,
} from "../lib/build293/folder-import.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");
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
function manifest() {
  const entities = [
    ...Array.from({ length: 328 }, (_, i) => [
      "site",
      String(i + 1).padStart(3, "0"),
    ]),
    ...Array.from({ length: 12 }, (_, i) => [
      "cabin",
      "C" + String(i + 1).padStart(2, "0"),
    ]),
    ...facilities.map((id) => ["facility", id]),
  ];
  return {
    tenant_slug: "camp-rosevear-sample",
    fictional: true,
    publication: "private_draft_noindex",
    source_sha256: scope293.sourceSha256,
    images: entities.flatMap(([kind, code]) =>
      (kind === "facility"
        ? ["overview", "approach", "feature", "alternate"]
        : ["entrance", "rear", "left", "right"]
      ).map((view) => {
        const stem =
          (kind === "facility" ? "facility_" : "") + code + "_" + view;
        const file = (variant, size) => ({
          path: kind + "_" + code + "/" + stem + variant + ".webp",
          sha256: digest(stem + variant),
          width: size,
          height: size,
        });
        return {
          entity_type: kind,
          entity_code: code,
          view,
          filename: stem + ".webp",
          upload_state: "not_uploaded",
          caption: "Synthetic fixture",
          alt_text: "Synthetic fixture",
          source: file("", 512),
          thumbnail: file("_thumbnail", 320),
          optimized: file("_optimized", 512),
        };
      }),
    ),
  };
}

test("full manifest creates exactly 4368 private session-bound tickets", () => {
  const raw = JSON.stringify(manifest());
  const plan = createFolderPlan293(raw, "fixture-session", "fixture-key", 1000);
  assert.equal(plan.images, 1456);
  assert.equal(plan.entries.length, 4368);
  assert.equal(plan.manifestSha, digest(raw));
  const { entry, ticket } = plan.entries[0];
  assert.doesNotThrow(() =>
    checkFolderTicket293(entry, ticket, "fixture-session", "fixture-key", 1001),
  );
  for (const [e, t, s, k, now] of [
    [{ ...entry, code: "999" }, ticket, "fixture-session", "fixture-key", 1001],
    [entry, ticket, "other-session", "fixture-key", 1001],
    [entry, ticket, "fixture-session", "other-key", 1001],
    [entry, ticket, "fixture-session", "fixture-key", entry.expiresAt],
  ]) {
    assert.throws(() => checkFolderTicket293(e, t, s, k, now));
  }
});

test("reject duplicate and wrong-tenant manifests before returning upload tickets", () => {
  const wrong = manifest();
  wrong.tenant_slug = "foreign";
  assert.throws(() => createFolderPlan293(JSON.stringify(wrong), "s", "k"));
  const duplicate = manifest();
  duplicate.images[1] = duplicate.images[0];
  assert.throws(() => createFolderPlan293(JSON.stringify(duplicate), "s", "k"));
});

test("reject mismatched bytes before storage operations", () => {
  const { entry } = createFolderPlan293(JSON.stringify(manifest()), "s", "k")
    .entries[0];
  assert.throws(() => verifyFolderImage293(entry, Buffer.from("bad")));
  assert.throws(() => verifyFolderImage293(entry, Buffer.alloc(80)));
});
