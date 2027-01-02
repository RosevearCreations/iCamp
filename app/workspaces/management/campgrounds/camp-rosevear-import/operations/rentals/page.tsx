import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { rentalDemo310 } from "@/lib/build310/rentals.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Rental custody simulation · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/rentals";
const notices = new Map([
  ["recorded", "Simulated rental event saved."],
  ["replayed", "Event already saved."],
  ["conflict", "Request already assigned to another event."],
  ["invalid", "Choose a rental and valid event."],
  [
    "unavailable",
    "Asset or rate unavailable, or another sample rental controls this asset.",
  ],
  ["invalid_transition", "Not permitted from current rental status."],
]);
function money(v: string) {
  if (!/^-?[0-9]+$/.test(v ?? "")) return "Review";
  const n = BigInt(v),
    abs = n < BigInt(0) ? -n : n;
  return (
    (n < BigInt(0) ? "−" : "") +
    "$" +
    (abs / BigInt(100)).toLocaleString("en-CA") +
    "." +
    String(abs % BigInt(100)).padStart(2, "0")
  );
}
async function record(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of ["requestId", "rentalId", "action"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await rentalDemo310(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await rentalDemo310(session);
  if (!data) redirect("/auth/not-authorized");
  const status = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Rental custody and deposit simulation</h1>
          <p>
            Exercise only. A simulated pickup records a fictional deposit and
            the simulated return releases it. No payment provider, physical
            handover or safety certification is involved.
          </p>
          {status && <p role="status">{status}</p>}
        </section>
        <section className="content-panel">
          <h2>Record simulated rental event</h2>
          <form action={record}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Rental{" "}
              <select name="rentalId" required defaultValue="">
                <option value="" disabled>
                  Select rental
                </option>
                {data.rentals
                  .filter(
                    (r) =>
                      !["returned_demo", "cancelled_demo"].includes(r.state),
                  )
                  .map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.id} · {r.asset} · {r.state}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Event{" "}
              <select name="action">
                <option value="reserve">Reserve</option>
                <option value="cancel">Cancel before pickup</option>
                <option value="pickup">Simulated pickup and deposit</option>
                <option value="return">
                  Simulated return and deposit release
                </option>
              </select>
            </label>
            <button type="submit">Record simulation</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>Rental status</h2>
          <table>
            <thead>
              <tr>
                <th>Rental</th>
                <th>Asset</th>
                <th>Imported state</th>
                <th>Current state</th>
                <th>Nominal deposit (CAD)</th>
                <th>Additional simulated deposit held</th>
              </tr>
            </thead>
            <tbody>
              {data.rentals.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.asset}</td>
                  <td>{r.imported_state}</td>
                  <td>{r.state}</td>
                  <td>{money(r.deposit_cents)}</td>
                  <td>{money(r.held_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest saved exercise events</h2>
          {data.recent.length === 0 ? (
            <p>No additional simulated rental events.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.rental_id} · {r.action} · {money(r.deposit_delta_cents)} ·{" "}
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
