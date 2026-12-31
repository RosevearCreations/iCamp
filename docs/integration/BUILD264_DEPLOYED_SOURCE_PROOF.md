# Build 264 deployed telemetry source proof

The existing read-only iCamp producer remains token-protected. The release workflow `iCamp production Sysop source proof` runs only on protected main pushes in the iCamp repository. It waits for the official production version marker to match the pushed commit, then checks anonymous denial, query scope and POST denial.

For signed proof, the protected workflow uses the existing source read token and a separately enrolled Ed25519 public key and SHA-256 SPKI pin:

- `ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN`
- `ICAMP_SYSOP_PUBLIC_KEY_PEM`
- `ICAMP_SYSOP_PUBLIC_KEY_SHA256`

Use the authorized protected configuration channel. The source signing private key stays on the source. Never copy it to the proof workflow. Missing source enrollment or protected proof configuration reports an explicit HOLD. A successful signed proof uses two fresh challenges, distinct event IDs and nonces, and validates the signature, exact commit, privacy shape, freshness, read-only scope and no-store response. It rechecks the release marker before reporting success. Output includes only result labels, the source revision and measured field names.

This is independent source verification against a separately supplied pin. It does not create or renew identities, claim a central receiver ACK, send any operational messages, or establish a durable receiver replay ledger. Master acceptance is tracked separately in AI Data Platform #1002 and #1119. The workflow's HOLD outcome preserves ordinary release readiness while keeping integration acceptance open. Verification failures fail the proof job.

Rollback via protected reversal of this workflow, proof script, library, tests and documentation. No application endpoint, credential, schema or production business data is changed.
