import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { waitlistDemo313 } from "@/lib/build313/waitlist.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Event capacity and waitlist · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/waitlist";
const notices = new Map([
  ["recorded", "Simulated registration updated."],
  ["replayed", "Event already recorded."],
  ["conflict", "Request already assigned."],
  ["invalid", "Choose a valid registration and event."],
  ["readiness", "Staff qualification or closure prevents promotion."],
  ["queue", "Process the earlier exercise waitlist entry first."],
  ["capacity", "Party exceeds available event capacity."],
  ["invalid_transition", "Invalid registration transition."],
]);
async function record(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of ["requestId", "registrationId", "action"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await waitlistDemo313(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await waitlistDemo313(session);
  if (!data) redirect("/auth/not-authorized");
  const status = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Event capacity and waitlist promotion</h1>
          <p>
            Fictional exercise only. Queue priority uses imported registration
            IDs because signup timestamps are unavailable. Promotion needs a
            scheduled event, qualified fictional staff, no closure conflict and
            enough capacity. No real registration or notification is sent.
          </p>
          {status && <p role="status">{status}</p>}
        </section>
        <section className="content-panel">
          <h2>Event readiness</h2>
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Status</th>
                <th>Capacity</th>
                <th>Confirmed</th>
                <th>Waiting</th>
                <th>Staff</th>
                <th>Closure</th>
              </tr>
            </thead>
            <tbody>
              {data.schedule.map((e) => (
                <tr key={e.id}>
                  <td>{e.name}</td>
                  <td>{e.state}</td>
                  <td>{e.capacity}</td>
                  <td>{e.confirmed}</td>
                  <td>{e.waiting}</td>
                  <td>
                    {e.staff_ready
                      ? "Eligible for simulation"
                      : "Review required"}
                  </td>
                  <td>{e.closure ? "Blocked" : "No conflict"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Registration exercise</h2>
          <form action={record}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Registration{" "}
              <select name="registrationId" required defaultValue="">
                <option value="" disabled>
                  Select registration
                </option>
                {data.registrations
                  .filter((r) => r.state !== "cancelled_demo")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.party_size} · {r.state}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Event{" "}
              <select name="action">
                <option value="promote">Promote waitlist entry</option>
                <option value="cancel">Simulated cancellation</option>
              </select>
            </label>
            <button type="submit">Record simulated transition</button>
          </form>
          <table>
            <thead>
              <tr>
                <th>Registration</th>
                <th>Event</th>
                <th>Party</th>
                <th>Imported state</th>
                <th>Current state</th>
              </tr>
            </thead>
            <tbody>
              {data.registrations.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>
                    {data.schedule.find((e) => e.id === r.event_id)?.name ??
                      "Missing event"}
                  </td>
                  <td>{r.party_size}</td>
                  <td>{r.imported_state}</td>
                  <td>{r.state}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest transitions</h2>
          {data.recent.length === 0 ? (
            <p>No additional simulated registration events.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.registration_id} · {r.action} · {r.stamp}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
