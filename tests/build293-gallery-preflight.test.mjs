import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  validateManifest293,
  catalogueSha,
} from "../scripts/build293-gallery-preflight.mjs";

function fixture() {
  const catalogue = {
    is_fictional: true,
    publication: "private_draft_noindex",
    sites: [
      ...Array.from({ length: 328 }, (_, i) => ({
        kind: "campsite",
        site_code: "S" + i,
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        kind: "rental_cottage",
        site_code: "C" + i,
      })),
    ],
    facilities: Array.from({ length: 24 }, (_, i) => ({ id: "F" + i })),
  };
  const entities = [
    ...catalogue.sites.map((row) => [
      row.kind === "campsite" ? "site" : "cabin",
      row.site_code,
    ]),
    ...catalogue.facilities.map((row) => ["facility", row.id]),
  ];
  const manifest = {
    tenant_slug: "camp-rosevear-sample",
    fictional: true,
    publication: "private_draft_noindex",
    source_sha256: catalogueSha,
    images: entities.flatMap(([kind, code]) =>
      (kind === "facility"
        ? ["overview", "approach", "feature", "alternate"]
        : ["entrance", "rear", "left", "right"]
      ).map((view) => {
        const stem =
          (kind === "facility" ? "facility_" : "") + code + "_" + view;
        const file = (variant, size) => ({
          path: kind + "_" + code + "/" + stem + variant + ".webp",
          sha256: createHash("sha256")
            .update(stem + variant)
            .digest("hex"),
          width: size,
          height: size,
        });
        return {
          entity_type: kind,
          entity_code: code,
          view,
          filename: stem + ".webp",
          upload_state: "not_uploaded",
          caption: "Fictional sample",
          alt_text: "Fictional sample",
          source: file("", 512),
          thumbnail: file("_thumbnail", 320),
          optimized: file("_optimized", 512),
        };
      }),
    ),
  };
  return { catalogue, manifest };
}

test("all expected entities and three files per image slot", () => {
  const { catalogue, manifest } = fixture();
  const result = validateManifest293(catalogue, manifest, catalogueSha);
  assert.equal(result.entities, 364);
  assert.equal(result.images, 1456);
  assert.equal(result.files.length, 4368);
});

test("reject wrong tenant, wrong catalogue, duplicate slot and unsafe file", () => {
  for (const corrupt of [
    (m) => {
      m.tenant_slug = "another-tenant";
    },
    (m) => {
      m.source_sha256 = "0".repeat(64);
    },
    (m) => {
      m.images[1] = m.images[0];
    },
    (m) => {
      m.images[0].source.path = "../outside.webp";
    },
    (m) => {
      m.images[0].upload_state = "uploaded";
    },
    (m) => {
      m.publication = "public";
    },
  ]) {
    const { catalogue, manifest } = fixture();
    corrupt(manifest);
    assert.throws(() => validateManifest293(catalogue, manifest, catalogueSha));
  }
});
