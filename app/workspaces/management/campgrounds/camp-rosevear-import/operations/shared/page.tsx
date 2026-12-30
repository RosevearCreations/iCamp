import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { sharedDemo293 } from "@/lib/build293/shared.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Saved exercises · iCamp",
  robots: { index: false, follow: false },
};
const parent =
  "/workspaces/management/campgrounds/camp-rosevear-import/operations";
const path = parent + "/shared";
const notices = new Map([
  ["reserved", "Saved the simulated reservation."],
  ["conflict", "The berth or boat is already booked. No nights were added."],
  ["reviewed", "Saved the review and evidence."],
  ["already-reviewed", "A decision is already on file."],
  ["invalid", "Check the selection and dates. Choose 1 to 366 nights."],
  ["ineligible", "Check boat approval, its size and scheduled dock closures."],
]);
async function save(form: FormData) {
  "use server";
  const session = await requireStaff(path);
  const input: Record<string, string> = {};
  for (const key of [
    "kind",
    "id",
    "decision",
    "arrival",
    "departure",
    "boat",
    "berth",
  ]) {
    const value = form.get(key);
    if (typeof value === "string") input[key] = value;
  }
  const status = await sharedDemo293(session, input);
  if (!status) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(status));
}
export default async function Shared({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path);
  const data = await sharedDemo293(session);
  if (!data) redirect("/auth/not-authorized");
  const message = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear test data</Link>
          <h1>Saved exercises</h1>
          <p>
            These fictional decisions are shared with other authorized staff and
            saved between visits. They never change gate access, authorize a
            launch or reserve a real berth.
          </p>
          {message && (
            <p role="status">
              <strong>{message}</strong>
            </p>
          )}
        </section>
        <section className="content-panel">
          <h2>Pending appeals</h2>
          <p>Each decision is permanent in the exercise history.</p>
          {!data.pending.length && <p>No pending appeals.</p>}
          {data.pending.map((a) => (
            <form key={a.id} action={save}>
              <input type="hidden" name="kind" value="appeal" />
              <input type="hidden" name="id" value={a.id} />
              <p>
                {a.id} · Evidence {a.evidence}
              </p>
              <label>
                Decision{" "}
                <select name="decision" required defaultValue="">
                  <option value="" disabled>
                    Choose a decision
                  </option>
                  <option value="upheld">Uphold violation</option>
                  <option value="overturned">Overturn violation</option>
                </select>
              </label>{" "}
              <button type="submit">Record decision</button>
            </form>
          ))}
          <h3>Appeal history</h3>
          {!data.history.length && <p>No decisions saved yet.</p>}
          {data.history.map((h) => (
            <details key={h.appeal_id}>
              <summary>
                {h.appeal_id} · {h.decision}
              </summary>
              <p>
                Violation {h.audit[0]?.violation} · Evidence{" "}
                {h.audit[0]?.evidence}
              </p>
              <p>Appeal submitted {h.audit[1]?.submitted}</p>
              <p>
                Reviewed by {h.reviewer} on {h.stamp}
              </p>
            </details>
          ))}
        </section>
        <section className="content-panel">
          <h2>Simulated berth reservations</h2>
          <p>
            Choose an approved boat and a stay of up to 366 nights. Departure
            day is available for the next arrival. Saved stays remain in this
            exercise.
          </p>
          <form action={save}>
            <input type="hidden" name="kind" value="berth" />
            <label>
              Boat{" "}
              <select name="boat" required>
                {data.boats.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>{" "}
            <label>
              Berth{" "}
              <select name="berth" required>
                {data.berths.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </select>
            </label>{" "}
            <label>
              Arrival <input type="date" name="arrival" required />
            </label>{" "}
            <label>
              Departure <input type="date" name="departure" required />
            </label>{" "}
            <button type="submit">Save simulated stay</button>
          </form>
          <h3>Saved stays</h3>
          {!data.stays.length && <p>No extra stays saved yet.</p>}
          {data.stays.map((s) => (
            <p key={s.berth_id + s.arrival}>
              {data.berths.find((b) => b.id === s.berth_id)?.code} · {s.arrival}{" "}
              to {s.departure} · {s.boat_id}
            </p>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
