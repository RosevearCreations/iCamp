import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { permitsDemo315 } from "@/lib/build315/permits.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Mobility permit simulation · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/mobility";
const notices = new Map([
  ["recorded", "Fictional permit decision recorded."],
  ["replayed", "Decision already recorded."],
  ["conflict", "Request already assigned."],
  ["invalid", "Check permit, reviewer, review date and reason."],
  [
    "review_required",
    "Fictional reviewer qualification or inspection evidence requires review.",
  ],
  ["invalid_transition", "This permit cannot make the requested transition."],
]);
async function record(form: FormData) {
  "use server";
  const session = await requireStaff(path),
    input: Record<string, string> = {};
  for (const field of [
    "requestId",
    "permitId",
    "reviewerId",
    "decision",
    "reviewDate",
    "reason",
  ]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await permitsDemo315(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path),
    data = await permitsDemo315(session);
  if (!data) redirect("/auth/not-authorized");
  const notice = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Golf cart and mobility permit lifecycle</h1>
          <p>
            Private fictional review only. A demo approval does not certify
            equipment safety or authorize gate access. Qualification is checked
            on the explicitly selected fictional review date; imported approvals
            are not real permits.
          </p>
          <Link href={parent + "/shared"}>Open simulated permit appeals</Link>
          {notice && <p role="status">{notice}</p>}
        </section>
        <section className="content-panel">
          <h2>Record simulated decision</h2>
          <form action={record}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Permit{" "}
              <select name="permitId" required defaultValue="">
                <option value="" disabled>
                  Select permit
                </option>
                {data.permits
                  .filter((p) =>
                    ["pending_review", "approved_demo"].includes(p.state),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {p.equipment_type} · {p.state}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Fictional reviewer{" "}
              <select name="reviewerId" required defaultValue="">
                <option value="" disabled>
                  Select reviewer
                </option>
                {data.reviewers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Exercise review date{" "}
              <input type="date" name="reviewDate" required />
            </label>
            <label>
              Decision{" "}
              <select name="decision">
                <option value="approved_demo">Simulated approval</option>
                <option value="denied">Deny</option>
                <option value="revoked">Revoke</option>
              </select>
            </label>
            <label>
              Fictional reason <input name="reason" required maxLength={240} />
            </label>
            <button type="submit">Save simulated decision</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>Permit status</h2>
          <table>
            <thead>
              <tr>
                <th>Permit</th>
                <th>Equipment</th>
                <th>Validity period</th>
                <th>Imported status</th>
                <th>Current status</th>
                <th>Gate access</th>
              </tr>
            </thead>
            <tbody>
              {data.permits.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{p.equipment_type}</td>
                  <td>
                    {p.valid_from}–{p.valid_until}
                  </td>
                  <td>{p.imported_state}</td>
                  <td>{p.state}</td>
                  <td>Disabled</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest fictional decisions</h2>
          {data.recent.length === 0 ? (
            <p>No additional decisions yet.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.permit_id} · {r.decision} · {r.review_date} ·{" "}
                  {r.reviewer_id} · {r.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
