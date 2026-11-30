import type { Metadata } from "next";
import Link from "next/link";

import { SysopShell } from "@/components/sysop-shell";
import { subscriptionReadiness291 } from "@/lib/build291/readiness.mjs";
import { requireSysop } from "@/lib/platform/access";
import { getPlatformOverview } from "@/lib/platform/postgres.mjs";
import {
  BUILD199_SCENARIOS,
  runBuild199Scenario,
} from "@/lib/tenant-subscription/build199-sandbox.mjs";
import { subscriptionAdapterFoundation } from "@/lib/tenant-subscription/foundation.mjs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tenant and subscription administration · iCamp",
  robots: { index: false, follow: false },
};

export default async function TenantSubscriptionAdministration() {
  const { session } = await requireSysop("/sysop");
  const overview = await getPlatformOverview(
    session.user.id,
    session.assuranceLevel,
  );
  const report = subscriptionReadiness291(
    subscriptionAdapterFoundation(),
    Object.keys(BUILD199_SCENARIOS).map((scenario) =>
      runBuild199Scenario(scenario),
    ),
  );
  return (
    <SysopShell>
      <div className="page-stack">
        <section className="hero-panel">
          <p className="eyebrow">Platform administration · Build 291</p>
          <h1>Tenant and subscription administration</h1>
          <p>
            Independent campground businesses remain separate from platform
            subscription billing. This screen is read-only and does not change
            tenant accounts, entitlements or provider settings.
          </p>
          <p>Live subscription activation: {report.status}</p>
        </section>
        <section className="content-panel">
          <h2>Platform footprint</h2>
          {overview ? (
            <dl>
              <dt>Active organizations</dt>
              <dd>{overview.organizations}</dd>
              <dt>Active campgrounds</dt>
              <dd>{overview.campgrounds}</dd>
            </dl>
          ) : (
            <p>Aggregate source unavailable; no counts inferred.</p>
          )}
          <p>
            These are organization and property counts, not paying subscriber
            counts. No campground financial records are exposed.
          </p>
        </section>
        <section className="content-panel">
          <h2>Subscription lifecycle rehearsal</h2>
          <p>
            Provider: {report.provider} · Mode: {report.mode}. The following
            results are synthetic, in-memory fixtures, not provider receipts.
          </p>
          <div className="account-directory286">
            {report.scenarios.map((scenario) => (
              <article className="content-panel" key={scenario.scenario}>
                <h3>{scenario.label}</h3>
                <p>Subscription: {scenario.subscriptionState}</p>
                <p>Payment: {scenario.paymentState}</p>
                <p>Risk: {scenario.riskState}</p>
                <p>
                  {scenario.verifiedEvents} synthetic signatures verified ·{" "}
                  {scenario.duplicatesIgnored} duplicate events ignored
                </p>
              </article>
            ))}
          </div>
          <p>Real checkout and charges remain disabled.</p>
        </section>
        <section className="content-panel">
          <h2>Before live enrollment</h2>
          <ol>
            {report.required.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
          <div className="auth-links">
            <Link href="/sysop/accounts">Platform account access</Link>
            <Link href="/launch/subscriptions">
              Subscription and consent readiness
            </Link>
          </div>
        </section>
      </div>
    </SysopShell>
  );
}
