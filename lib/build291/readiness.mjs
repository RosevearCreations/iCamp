/** A fixture cannot certify a live subscriber, payment or entitlement. */
export function subscriptionReadiness291(adapter, reports) {
  return {
    provider: adapter.provider,
    mode: adapter.mode,
    checkoutEnabled: false,
    actualChargesEnabled: false,
    tenantEntitlementsChanged: false,
    status: "HOLD_LIVE_SUBSCRIPTION",
    scenarios: reports.map((report) => ({
      scenario: report.scenario,
      label: report.label,
      subscriptionState: report.lifecycle.subscription_state,
      paymentState: report.lifecycle.payment_state,
      riskState: report.lifecycle.risk_state,
      verifiedEvents: report.signed_events_verified,
      duplicatesIgnored: report.duplicate_deliveries_ignored,
    })),
    required: [
      "Independent tenant and first-owner approval",
      "Approved subscription plans, prices, taxes and terms",
      "Authorized provider sandbox and signed provider receipts",
      "Durable consent and subscription ledger",
      "Tenant-scoped entitlement and renewal reconciliation",
      "Cancellation, recovery and financial isolation acceptance",
    ],
  };
}
