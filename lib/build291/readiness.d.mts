export function subscriptionReadiness291(
  adapter: { provider: string; mode: string },
  reports: {
    scenario: string;
    label: string;
    lifecycle: {
      subscription_state: string;
      payment_state: string;
      risk_state: string;
    };
    signed_events_verified: number;
    duplicate_deliveries_ignored: number;
  }[],
): {
  provider: string;
  mode: string;
  checkoutEnabled: false;
  actualChargesEnabled: false;
  tenantEntitlementsChanged: false;
  status: "HOLD_LIVE_SUBSCRIPTION";
  scenarios: {
    scenario: string;
    label: string;
    subscriptionState: string;
    paymentState: string;
    riskState: string;
    verifiedEvents: number;
    duplicatesIgnored: number;
  }[];
  required: string[];
};
