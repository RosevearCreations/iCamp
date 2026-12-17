// A receipt is complete only when every expected native row matches and each
// has exactly one source-owned successful fictional import audit event.
export function fixtureReceipt293(expected, missing, evidence) {
  const present = new Map(
    expected
      .filter((row) => !missing.includes(row.id))
      .map((row) => [row.id, row.fixtureId]),
  );
  const seen = new Set();
  let requiresReview = false;
  for (const row of evidence) {
    if (
      !present.has(row.subject_id) ||
      row.fixture_id !== present.get(row.subject_id) ||
      row.fictional !== true ||
      row.outcome !== "succeeded" ||
      seen.has(row.subject_id)
    ) {
      requiresReview = true;
    } else {
      seen.add(row.subject_id);
    }
  }
  if (seen.size !== present.size) requiresReview = true;
  return {
    expected: expected.length,
    matched: present.size,
    audited: seen.size,
    complete: !requiresReview && present.size === expected.length,
    requiresReview,
  };
}
