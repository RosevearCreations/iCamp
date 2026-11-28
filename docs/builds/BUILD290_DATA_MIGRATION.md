# Build 290 — validation-first campground migration

The assigned campground configuration manager can locally preview four CSV
datasets: accommodation, campers, reservations and seasonal agreements.
The browser validates templates, references, duplicates, dates, overlaps,
bounded rows and exact CAD deposits/amounts. No upload or database write.
The output is a source review, not a live reconciliation or activation.

Still required: reviewed target mapping, live conflict checks, durable
staging, authorized idempotent transactional writes, financial provenance
and opening-balance reconciliation, audit, backup/rollback and isolated
two-tenant acceptance. Do not upload real credentials or payment details.
The original production database and user activation remain separately held.
