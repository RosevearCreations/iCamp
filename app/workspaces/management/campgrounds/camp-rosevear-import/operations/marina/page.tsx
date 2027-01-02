import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { marinaDemo314 } from "@/lib/build314/marina.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Marina reservation lifecycle · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/marina";
const notices = new Map([
  ["cancelled", "Saved simulated berth stay cancelled; nights released."],
  ["replayed", "This cancellation was already recorded."],
  ["conflict", "Cancellation or request already exists."],
  ["invalid", "No matching saved simulated stay."],
]);
async function cancel(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of ["requestId", "bookingId"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await marinaDemo314(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await marinaDemo314(session);
  if (!data) redirect("/auth/not-authorized");
  const notice = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Marina reservation lifecycle</h1>
          <p>
            Fictional saved exercise stays only. Cancelling releases the saved
            exercise nights and records immutable history. Imported example
            stays are never changed; no real marina access, navigation
            certification or payment is authorized.
          </p>
          <Link href={parent + "/shared"}>Reserve simulated berth nights</Link>
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="content-panel">
          <h2>Saved simulated stays</h2>
          {data.stays.length === 0 ? (
            <p>No saved simulated bookings to cancel.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Berth</th>
                  <th>Boat review</th>
                  <th>Arrival</th>
                  <th>Departure (exclusive)</th>
                  <th>Nights</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.stays.map((s) => (
                  <tr key={s.booking_id}>
                    <td>{s.berth_id}</td>
                    <td>{s.boat_id}</td>
                    <td>{s.arrival}</td>
                    <td>{s.departure}</td>
                    <td>{s.nights}</td>
                    <td>
                      <form action={cancel}>
                        <input
                          type="hidden"
                          name="bookingId"
                          value={s.booking_id}
                        />
                        <input
                          type="hidden"
                          name="requestId"
                          value={randomUUID()}
                        />
                        <button type="submit">Cancel simulated stay</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="content-panel">
          <h2>Latest cancellation history</h2>
          {data.cancelled.length === 0 ? (
            <p>No exercise cancellations recorded.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Berth</th>
                  <th>Boat review</th>
                  <th>Arrival</th>
                  <th>Departure</th>
                  <th>Nights released</th>
                  <th>Cancelled</th>
                </tr>
              </thead>
              <tbody>
                {data.cancelled.map((r) => (
                  <tr key={r.booking_id}>
                    <td>{r.berth_id}</td>
                    <td>{r.boat_id}</td>
                    <td>{r.arrival}</td>
                    <td>{r.departure}</td>
                    <td>{r.night_count}</td>
                    <td>{r.stamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </AppShell>
  );
}
