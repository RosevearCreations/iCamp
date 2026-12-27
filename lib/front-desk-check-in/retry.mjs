// Compare the saved arrival, without re-reading guest profiles that can change
// after check-in. Preserve duplicate lines but ignore database result order.
function sortedKeys(items, key) {
  return JSON.stringify(items.map(key).sort());
}

function profilesMatch(saved, requested) {
  return (
    Array.isArray(saved) &&
    sortedKeys(saved, (item) => item.id.toLowerCase()) ===
      sortedKeys(requested, (id) => id.toLowerCase())
  );
}

function requestKey(item) {
  return JSON.stringify([
    item.requestKind,
    item.requestCode,
    item.displayName,
    item.quantity,
  ]);
}

export function assertArrivalRetry(row, input, channel, requests) {
  if (row.status !== "checked_in") {
    throw new Error(
      "This arrival is no longer checked in. Refresh the reservation.",
    );
  }
  const snapshot = row.saved_stay_snapshot;
  const lines = requests.filter(
    (item) => item.requestKind !== "access_credential",
  );
  if (
    row.check_in_channel !== channel ||
    Number(row.verified_occupant_count) !== input.occupantCount ||
    Number(row.verified_visitor_count) !== input.visitorCount ||
    Number(row.verified_vehicle_count) !== input.vehicleCount ||
    Number(row.verified_pet_count) !== input.petCount ||
    Number(row.credential_request_count) !== input.credentialRequestCount ||
    (row.check_in_notes ?? null) !== input.notes ||
    (row.balance_override_used &&
      (!input.balanceOverrideRequested ||
        row.balance_override_reason !== input.balanceOverrideReason)) ||
    !profilesMatch(snapshot?.vehicles, input.vehicleProfileIds) ||
    !profilesMatch(snapshot?.pets, input.petProfileIds) ||
    sortedKeys(lines, requestKey) !==
      sortedKeys([...input.rentalRequests, ...input.storeRequests], requestKey)
  ) {
    throw new Error(
      "Check-in already recorded with different details. Refresh to review the saved arrival.",
    );
  }
}
