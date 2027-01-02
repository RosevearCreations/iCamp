import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { wifiDemo316 } from "@/lib/build316/wifi.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Wi-Fi entitlement simulation · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/wifi";
const notices = new Map([
  ["activated_demo", "Fictional entitlement activated."],
  ["revoked_demo", "Fictional entitlement revoked."],
  ["expired_demo", "Fictional entitlement expired."],
  ["allow_simulated", "Simulated device allowed."],
  ["deny_state", "Denied: entitlement inactive, revoked or expired."],
  ["deny_expired_or_inactive", "Denied: time outside entitlement."],
  ["deny_device_limit", "Denied: simulated device limit reached."],
  [
    "invalid",
    "Check the exercise interval, action and synthetic device reference.",
  ],
  ["unavailable", "Entitlement or package unavailable."],
  ["conflict", "Request already assigned."],
  ["chronology", "Exercise time precedes saved history."],
  ["invalid_transition", "Invalid lifecycle transition."],
]);
async function record(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of [
    "requestId",
    "entitlementId",
    "action",
    "exerciseAt",
    "deviceReference",
  ]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await wifiDemo316(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await wifiDemo316(session);
  if (!data) redirect("/auth/not-authorized");
  const code = (await searchParams).result ?? "",
    notice = code.startsWith("replayed:")
      ? "Already recorded: " + (notices.get(code.slice(9)) ?? "saved result")
      : notices.get(code);
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Wi-Fi entitlement lifecycle</h1>
          <p>
            Fictional access exercise only. An inactive entitlement takes
            precedence over time checks. Active entitlements use an exclusive
            end time, and admitted synthetic devices count towards the package
            limit. No provider connection, credentials or actual network access
            is enabled.
          </p>
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="content-panel">
          <h2>Simulate entitlement or device action</h2>
          <form action={record}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Entitlement{" "}
              <select name="entitlementId" required defaultValue="">
                <option value="" disabled>
                  Select entitlement
                </option>
                {data.entitlements.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id} · {e.package_name} · {e.state}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Action{" "}
              <select name="action">
                <option value="attempt">Device attempt</option>
                <option value="activate">Simulated activation</option>
                <option value="revoke">Revoke</option>
                <option value="expire">Expire</option>
              </select>
            </label>
            <label>
              Exercise time including offset{" "}
              <input
                name="exerciseAt"
                placeholder="2027-06-06T14:00:00-04:00"
                required
              />
            </label>
            <label>
              Synthetic device reference (attempt only){" "}
              <input name="deviceReference" placeholder="SIM-DEVICE-01" />
            </label>
            <button type="submit">Record simulated action</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>Entitlement status</h2>
          <table>
            <thead>
              <tr>
                <th>Entitlement</th>
                <th>Package</th>
                <th>Exercise interval</th>
                <th>Imported status</th>
                <th>Current status</th>
                <th>Devices</th>
              </tr>
            </thead>
            <tbody>
              {data.entitlements.map((e) => (
                <tr key={e.id}>
                  <td>{e.id}</td>
                  <td>{e.package_name}</td>
                  <td>
                    {e.start_at}–{e.end_at}
                  </td>
                  <td>{e.imported_state}</td>
                  <td>{e.state}</td>
                  <td>
                    {e.used_devices} / {e.device_limit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest simulated actions</h2>
          {data.recent.length === 0 ? (
            <p>No additional simulated Wi-Fi events.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.entitlement_id} · {r.exercise_at} · {r.action} ·{" "}
                  {r.device_reference ?? "—"} · {r.outcome}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
