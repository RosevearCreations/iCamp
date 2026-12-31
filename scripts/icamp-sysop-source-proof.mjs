import {
  readJson,
  sourceProof,
} from "../lib/integration-v1/sysop-source-proof.mjs";
const commit = process.env.EXPECTED_ICAMP_MAIN;
if (
  process.env.GITHUB_REPOSITORY !== "RosevearCreations/iCamp" ||
  process.env.GITHUB_EVENT_NAME !== "push" ||
  process.env.GITHUB_REF !== "refs/heads/main" ||
  commit !== process.env.GITHUB_SHA ||
  !/^[a-f0-9]{40}$/.test(commit ?? "")
)
  throw Error("Protected iCamp main push required");
let released = false;
for (let attempt = 0; attempt < 24; attempt++) {
  try {
    const r = await readJson("/api/version");
    if (
      r.status === 200 &&
      r.body.environment === "production" &&
      r.body.buildSha === commit
    ) {
      released = true;
      break;
    }
  } catch {
    /* Deployment may still be starting. */
  }
  await new Promise((resolve) => setTimeout(resolve, 15000));
}
if (!released) {
  console.error("HOLD_EXACT_DEPLOYMENT_NOT_OBSERVED");
  process.exitCode = 1;
} else {
  try {
    const report = await sourceProof({
      commit,
      token: process.env.ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN,
      pem: process.env.ICAMP_SYSOP_PUBLIC_KEY_PEM,
      fingerprint: process.env.ICAMP_SYSOP_PUBLIC_KEY_SHA256,
    });
    console.log("ICAMP_SYSOP_SOURCE_PROOF", JSON.stringify(report));
  } catch (error) {
    // Only allow fixed diagnostic labels. No response payloads, key or token output.
    const label =
      typeof error.message === "string" &&
      /^(DENY|HOLD)_[A-Z_]+$/.test(error.message)
        ? error.message
        : "HOLD_PROBE_ERROR";
    console.error(label);
    process.exitCode = 1;
  }
}
