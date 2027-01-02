import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { readCoverage311 } from "@/lib/build311/coverage.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff qualification and coverage · iCamp",
  robots: { index: false, follow: false },
};
const parent =
    "/workspaces/management/campgrounds/camp-rosevear-import/operations",
  path = parent + "/coverage";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; crew?: string }>;
}) {
  const session = await requireStaff(path),
    data = await readCoverage311(session);
  if (!data) redirect("/auth/not-authorized");
  const { status, crew } = await searchParams;
  const chosenStatus = ["eligible", "blocked"].includes(status ?? "")
    ? status
    : "";
  const chosenCrew = data.groups.some((g) => g.crew === crew) ? crew : "";
  const shifts = data.shifts.filter(
    (s) =>
      (!chosenCrew || s.crew === chosenCrew) &&
      (!chosenStatus ||
        (chosenStatus === "eligible") === (s.reasons.length === 0)),
  );
  const eligible = data.shifts.filter((s) => s.reasons.length === 0).length;
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Staff qualifications and shift coverage</h1>
          <p>
            Fictional roster readiness only. Each planned shift is checked
            against its own date, employee and crew, qualification status and
            overlaps. Results do not renew credentials or approve real staffing.
          </p>
        </section>
        <section className="content-panel">
          <h2>Coverage readiness</h2>
          <p>
            {data.staff_count} staff · {data.shifts.length} planned shifts ·{" "}
            {eligible} eligible · {data.shifts.length - eligible} blocked
          </p>
          <p>
            Training records:{" "}
            {Object.entries(data.training)
              .map(([k, n]) => k + " " + n)
              .join(" · ")}
          </p>
          <form action={path}>
            <label>
              Status{" "}
              <select name="status" defaultValue={chosenStatus}>
                <option value="">All shifts</option>
                <option value="eligible">Eligible</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <label>
              Crew{" "}
              <select name="crew" defaultValue={chosenCrew}>
                <option value="">All crews</option>
                {[
                  ...new Map(
                    data.groups.map((g) => [g.crew, g.crew_name]),
                  ).entries(),
                ].map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter shifts</button>
          </form>
          <p>{shifts.length} matching shifts</p>
          <table>
            <thead>
              <tr>
                <th>Shift</th>
                <th>Role</th>
                <th>Crew</th>
                <th>Scheduled</th>
                <th>Qualification</th>
                <th>Expires</th>
                <th>Coverage readiness</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((s) => (
                <tr key={s.id}>
                  <td>
                    {s.id} · {s.employee}
                  </td>
                  <td>{s.role}</td>
                  <td>{s.crew_name}</td>
                  <td>
                    {s.date} {s.start}–{s.end}
                  </td>
                  <td>{s.qualification}</td>
                  <td>{s.expires ?? "Review"}</td>
                  <td>
                    {s.reasons.length
                      ? s.reasons.join("; ")
                      : "Eligible for exercise coverage"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shifts.length === 0 && <p>No matching shifts.</p>}
        </section>
        <section className="content-panel">
          <h2>Coverage by day and crew</h2>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Crew</th>
                <th>Planned</th>
                <th>Eligible</th>
                <th>Blocked</th>
              </tr>
            </thead>
            <tbody>
              {data.groups
                .filter((g) => !chosenCrew || g.crew === chosenCrew)
                .map((g) => (
                  <tr key={g.date + g.crew}>
                    <td>{g.date}</td>
                    <td>{g.crew_name}</td>
                    <td>{g.planned}</td>
                    <td>{g.eligible}</td>
                    <td>{g.blocked}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      </div>
    </AppShell>
  );
}
