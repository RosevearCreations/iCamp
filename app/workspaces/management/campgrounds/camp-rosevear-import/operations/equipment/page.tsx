import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { dispatchDemo309 } from "@/lib/build309/dispatch.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Equipment dispatch · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/equipment";
const notices = new Map([
  ["recorded", "Equipment event recorded."],
  ["replayed", "This event was already recorded."],
  ["conflict", "Request is already assigned to another event."],
  [
    "invalid",
    "Select a valid asset and event. Use a work order only for dispatch.",
  ],
  [
    "unavailable",
    "Imported unavailable equipment is protected from exercise dispatch.",
  ],
  [
    "invalid_transition",
    "This transition, work order or crew is not eligible. Refresh current status.",
  ],
]);
async function record(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of ["requestId", "equipmentId", "action", "workOrder"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await dispatchDemo309(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await dispatchDemo309(session);
  if (!data) redirect("/auth/not-authorized");
  const notice = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Equipment dispatch and recovery</h1>
          <p>
            Private fictional equipment events. Only assigned or in-progress
            work orders for an active sample crew and matching equipment may be
            dispatched. Imported unavailable assets remain protected; recovery
            applies only to newly simulated breakdowns.
          </p>
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="content-panel">
          <h2>Record equipment event</h2>
          <form action={record}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Asset{" "}
              <select name="equipmentId" required defaultValue="">
                <option value="" disabled>
                  Select equipment
                </option>
                {data.equipment
                  .filter((e) => e.state !== "imported_unavailable")
                  .map((e) => (
                    <option value={e.id} key={e.id}>
                      {e.asset_code} · {e.name} · {e.state}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Event{" "}
              <select name="action">
                <option value="dispatch">Dispatch</option>
                <option value="return">Return</option>
                <option value="breakdown">Report simulated breakdown</option>
                <option value="recover">Record simulated recovery</option>
              </select>
            </label>
            <label>
              Work order (dispatch only){" "}
              <select name="workOrder" defaultValue="">
                <option value="">No work order</option>
                {data.jobs.map((j) => (
                  <option value={j.id} key={j.id}>
                    {j.id} · {j.equipment_id} · {j.status}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Record simulated event</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>Equipment status</h2>
          <table>
            <thead>
              <tr>
                <th>Asset</th>
                <th>Name</th>
                <th>Imported state</th>
                <th>Current state</th>
                <th>Current order</th>
                <th>Next service</th>
              </tr>
            </thead>
            <tbody>
              {data.equipment.map((e) => (
                <tr key={e.id}>
                  <td>{e.asset_code}</td>
                  <td>{e.name}</td>
                  <td>{e.imported_state}</td>
                  <td>{e.state}</td>
                  <td>{e.current_order ?? "—"}</td>
                  <td>{e.next_service_on}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest equipment events</h2>
          {data.recent.length === 0 ? (
            <p>No simulated equipment events yet.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.equipment_id} · {r.action} {r.work_order_id ?? ""} ·{" "}
                  {r.stamp}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
