import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const catalogueSha =
  "37176d230271f8f05d1ad23261cf7da44d1bd030ba5b8acf1968154fd948cffb";
const unitViews = ["entrance", "rear", "left", "right"];
const facilityViews = ["overview", "approach", "feature", "alternate"];
const variants = ["source", "thumbnail", "optimized"];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const validHash = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

export function validateManifest293(catalogue, manifest, expectedSha) {
  assert.equal(catalogue.is_fictional, true);
  assert.equal(catalogue.publication, "private_draft_noindex");
  assert.equal(manifest.tenant_slug, "camp-rosevear-sample");
  assert.equal(manifest.fictional, true);
  assert.equal(manifest.publication, "private_draft_noindex");
  assert.equal(manifest.source_sha256, expectedSha);
  const slots = new Map();
  const counts = { site: 0, cabin: 0, facility: 0 };
  const entities = new Set();
  function add(kind, code, views) {
    assert.match(code, /^[A-Za-z0-9-]{1,32}$/u);
    const entity = kind + ":" + code;
    assert.ok(!entities.has(entity), "Duplicate catalogue entity");
    entities.add(entity);
    counts[kind] += 1;
    for (const view of views) slots.set(entity + ":" + view, true);
  }
  for (const row of catalogue.sites) {
    assert.ok(["campsite", "rental_cottage"].includes(row.kind));
    add(
      row.kind === "rental_cottage" ? "cabin" : "site",
      row.site_code,
      unitViews,
    );
  }
  for (const row of catalogue.facilities)
    add("facility", row.id, facilityViews);
  assert.deepEqual(counts, { site: 328, cabin: 12, facility: 24 });
  assert.equal(manifest.images.length, slots.size);
  const files = [];
  const paths = new Set();
  const sources = new Set();
  for (const image of manifest.images) {
    const kind = image.entity_type;
    const code = image.entity_code;
    const view = image.view;
    assert.ok(
      slots.delete(kind + ":" + code + ":" + view),
      "Unknown or duplicate slot",
    );
    assert.equal(image.upload_state, "not_uploaded");
    assert.ok(typeof image.caption === "string" && image.caption.trim());
    assert.ok(typeof image.alt_text === "string" && image.alt_text.trim());
    const prefix = kind === "facility" ? "facility_" + code : code;
    const stem = prefix + "_" + view;
    assert.equal(image.filename, stem + ".webp");
    for (const variant of variants) {
      const file = image[variant];
      const suffix = variant === "source" ? "" : "_" + variant;
      const expected = kind + "_" + code + "/" + stem + suffix + ".webp";
      assert.equal(file.path.replaceAll("\\", "/"), expected);
      assert.ok(!paths.has(expected), "Duplicate file path");
      paths.add(expected);
      assert.ok(validHash(file.sha256), "Invalid digest");
      assert.ok(Number.isInteger(file.width) && file.width > 0);
      assert.ok(Number.isInteger(file.height) && file.height > 0);
      const limit =
        variant === "thumbnail" ? 320 : variant === "optimized" ? 1200 : 4096;
      assert.ok(Math.max(file.width, file.height) <= limit);
      if (variant !== "source") {
        assert.ok(
          file.width <= image.source.width &&
            file.height <= image.source.height,
        );
      } else {
        assert.ok(Math.min(file.width, file.height) >= 450);
        assert.ok(!sources.has(file.sha256), "Duplicate source image");
        sources.add(file.sha256);
      }
      files.push({ path: expected, sha256: file.sha256 });
    }
  }
  assert.equal(slots.size, 0);
  return {
    counts,
    entities: entities.size,
    images: manifest.images.length,
    files,
  };
}

export async function preflight293(cataloguePath, manifestPath) {
  const bytes = await readFile(cataloguePath);
  assert.equal(
    sha256(bytes),
    catalogueSha,
    "Catalogue differs from approved source",
  );
  const root = await realpath(resolve(manifestPath, ".."));
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const result = validateManifest293(JSON.parse(bytes), manifest, catalogueSha);
  for (const file of result.files) {
    const path = await realpath(resolve(root, file.path));
    const rel = relative(root, path);
    assert.ok(
      rel && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep),
    );
    const info = await stat(path);
    assert.ok(info.isFile() && info.size > 12 && info.size <= 12 * 1024 * 1024);
    const data = await readFile(path);
    assert.equal(data.subarray(0, 4).toString(), "RIFF");
    assert.equal(data.subarray(8, 12).toString(), "WEBP");
    assert.equal(sha256(data), file.sha256, "File digest mismatch");
  }
  return {
    counts: result.counts,
    entities: result.entities,
    images: result.images,
    filesVerified: result.files.length,
    productionUploadsVerified: 0,
    state: "LOCAL_PREFLIGHT_ONLY",
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    assert.equal(process.argv.length, 4, "Supply catalogue and manifest paths");
    console.log(
      JSON.stringify(
        await preflight293(process.argv[2], process.argv[3]),
        null,
        2,
      ),
    );
  } catch (error) {
    console.error("Camp Rosevear preflight failed:", error.message);
    process.exitCode = 1;
  }
}
