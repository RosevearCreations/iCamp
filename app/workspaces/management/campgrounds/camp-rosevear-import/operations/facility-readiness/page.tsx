import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { readFacility312 } from "@/lib/build312/facility.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Facility readiness · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/facility-readiness";
function eastern(local: string, offset: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ||
    !["-04:00", "-05:00"].includes(offset)
  )
    return "";
  const stamp = local + offset,
    d = new Date(stamp);
  if (!Number.isFinite(d.valueOf())) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return parts.year +
    "-" +
    parts.month +
    "-" +
    parts.day +
    "T" +
    parts.hour +
    ":" +
    parts.minute ===
    local
    ? stamp
    : "";
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    facility?: string;
    start?: string;
    end?: string;
    startOffset?: string;
    endOffset?: string;
    accessible?: string;
  }>;
}) {
  const session = await requireStaff(path),
    q = await searchParams;
  const input = q.facility
    ? {
        facility: q.facility,
        start: eastern(q.start ?? "", q.startOffset ?? ""),
        end: eastern(q.end ?? "", q.endOffset ?? ""),
        accessible: q.accessible ?? "",
      }
    : null;
  const data = await readFacility312(session, input);
  if (!data) redirect("/auth/not-authorized");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Facility closure and accessibility readiness</h1>
          <p>
            Private exercise only. Check an interval against imported closures
            and reservations. Facility references have not been physically
            inspected; accessibility remains unverified. This check neither
            creates bookings nor issues physical commands.
          </p>
        </section>
        <section className="content-panel">
          <h2>Check a proposed interval</h2>
          <form action={path}>
            <label>
              Facility{" "}
              <select name="facility" required defaultValue={q.facility ?? ""}>
                <option value="" disabled>
                  Choose facility
                </option>
                {data.refs.map((f) => (
                  <option key={f.id} value={f.code}>
                    {f.name} ({f.code})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Start (Eastern time){" "}
              <input
                type="datetime-local"
                name="start"
                defaultValue={q.start}
                required
              />
            </label>
            <label>
              Start offset{" "}
              <select
                name="startOffset"
                defaultValue={q.startOffset ?? "-04:00"}
              >
                <option value="-04:00">EDT (UTC−04:00)</option>
                <option value="-05:00">EST (UTC−05:00)</option>
              </select>
            </label>
            <label>
              End (Eastern time){" "}
              <input
                type="datetime-local"
                name="end"
                defaultValue={q.end}
                required
              />
            </label>
            <label>
              End offset{" "}
              <select name="endOffset" defaultValue={q.endOffset ?? "-04:00"}>
                <option value="-04:00">EDT (UTC−04:00)</option>
                <option value="-05:00">EST (UTC−05:00)</option>
              </select>
            </label>
            <label>
              Verified accessibility required?{" "}
              <select name="accessible" defaultValue={q.accessible ?? "yes"}>
                <option value="yes">Yes</option>
                <option value="no">No (still unverified)</option>
              </select>
            </label>
            <button type="submit">Check interval</button>
          </form>
          {data.result && (
            <div role="status">
              <h3>
                {data.result.status === "eligible_demo"
                  ? "No imported interval conflicts — exercise only"
                  : data.result.status === "blocked"
                    ? "Blocked: review required"
                    : "Invalid interval; check local time and offset"}
              </h3>
              <ul>
                {data.result.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <section className="content-panel">
          <h2>Imported closures</h2>
          <table>
            <thead>
              <tr>
                <th>Facility</th>
                <th>Start</th>
                <th>End</th>
                <th>Reason</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.closures.map((c) => (
                <tr key={c.id}>
                  <td>{c.code}</td>
                  <td>{c.start}</td>
                  <td>{c.end}</td>
                  <td>{c.reason}</td>
                  <td>{c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Facility reference assessments</h2>
          <table>
            <thead>
              <tr>
                <th>Facility</th>
                <th>Kind</th>
                <th>Accessibility</th>
              </tr>
            </thead>
            <tbody>
              {data.refs.map((f) => (
                <tr key={f.id}>
                  <td>{f.name}</td>
                  <td>{f.kind}</td>
                  <td>Not verified</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </AppShell>
  );
}
