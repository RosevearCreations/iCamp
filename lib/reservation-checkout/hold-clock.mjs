export function remainingHoldSeconds(expiresAt, now = Date.now()) {
  const expiry = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiry) || !Number.isFinite(now)) return null;
  return Math.max(0, Math.ceil((expiry - now) / 1000));
}

export function recordedRigLimit(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value + " m"
    : "Not recorded — ask the office";
}
