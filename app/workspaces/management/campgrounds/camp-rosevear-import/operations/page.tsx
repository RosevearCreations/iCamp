import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { readSimulation293 } from "@/lib/build293/operations.mjs";

const parent = "/workspaces/management/campgrounds/camp-rosevear-import";
const path = parent + "/operations";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Camp Rosevear test data · iCamp",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    q?: string;
    page?: string;
    run?: string;
  }>;
}) {
  const session = await requireStaff(path);
  const { category, q, page, run } = await searchParams;
  const data = await readSimulation293(session, category, q, run === "demo");
  if (!data) redirect("/auth/not-authorized");
  const { sections, records, section, search } = data;
  const total = sections.reduce((n, r) => n + r.actual, 0);
  const pages = Math.max(1, Math.ceil(records.length / 20));
  const current = Math.max(
    1,
    Math.min(pages, Number.parseInt(page ?? "1", 10) || 1),
  );
  const href = (n: number) => ({
    pathname: path,
    query: { category: section, q: search, page: n },
  });
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to private imports</Link>
          <h1>Camp Rosevear test data</h1>
          <p>
            Fictional scenarios only. Payments, work orders, staff shifts and
            registrations here do not trigger live actions. Test procedures are
            separate from acceptance results.
          </p>
          <strong>
            {total} records ·{" "}
            {sections.filter((s) => s.actual === s.expected).length} of{" "}
            {sections.length} categories match expected counts
          </strong>
        </section>
        <section className="content-panel">
          <h2>Operational rehearsal</h2>
          <p>
            Replay 19 cases using private sample records. Each run starts fresh.
            Decisions and balances exist only for this request. No live changes,
            notifications, safety approvals or multi-user guarantees.
          </p>
          <Link
            prefetch={false}
            href={{
              pathname: path,
              query: {
                run: "demo",
                category: section,
                q: search,
                page: current,
              },
            }}
          >
            Run the rehearsal
          </Link>
          {run === "demo" &&
            (data.checks.length === 0 ? (
              <p>Rehearsal unavailable. Check the imported category counts.</p>
            ) : (
              <div>
                <h3>
                  {
                    data.checks.filter((item: { pass: boolean }) => item.pass)
                      .length
                  }{" "}
                  of {data.checks.length} simulation checks passed
                </h3>
                <p>
                  W refers to the Build 304–305 scenarios. T refers to the
                  original test scenarios.
                </p>
                {data.checks.map(
                  (item: {
                    id: string;
                    name: string;
                    pass: boolean;
                    detail: string;
                  }) => (
                    <details key={item.id} open={!item.pass}>
                      <summary>
                        {item.pass ? "Pass" : "Review"} · {item.id} ·{" "}
                        {item.name}
                      </summary>
                      <p>{item.detail}</p>
                    </details>
                  ),
                )}
              </div>
            ))}
        </section>
        <section className="content-panel">
          <form action={path}>
            <label>
              Browse a category{" "}
              <select name="category" defaultValue={section}>
                {sections.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name.replaceAll("_", " ")} ({s.actual}/{s.expected})
                  </option>
                ))}
              </select>
            </label>{" "}
            <button type="submit">Browse</button>
          </form>
          <h2>Operational rehearsal</h2>
          <p>
            Replay 19 cases using private sample records. Each run starts fresh.
            Decisions and balances exist only for this request. No live changes,
            notifications, safety approvals or multi-user guarantees.
          </p>
          <Link
            prefetch={false}
            href={{
              pathname: path,
              query: {
                run: "demo",
                category: section,
                q: search,
                page: current,
              },
            }}
          >
            Run the rehearsal
          </Link>
          {run === "demo" &&
            (data.checks.length === 0 ? (
              <p>Rehearsal unavailable. Check the imported category counts.</p>
            ) : (
              <div>
                <h3>
                  {
                    data.checks.filter((item: { pass: boolean }) => item.pass)
                      .length
                  }{" "}
                  of {data.checks.length} simulation checks passed
                </h3>
                <p>
                  W refers to the Build 304–305 scenarios. T refers to the
                  original test scenarios.
                </p>
                {data.checks.map(
                  (item: {
                    id: string;
                    name: string;
                    pass: boolean;
                    detail: string;
                  }) => (
                    <details key={item.id} open={!item.pass}>
                      <summary>
                        {item.pass ? "Pass" : "Review"} · {item.id} ·{" "}
                        {item.name}
                      </summary>
                      <p>{item.detail}</p>
                    </details>
                  ),
                )}
              </div>
            ))}
        </section>
        <section className="content-panel">
          <form action={path}>
            <label>
              Search across categories{" "}
              <input
                type="search"
                name="q"
                defaultValue={search}
                maxLength={80}
                placeholder="Try CR-T-BOOKINGS-0017"
              />
            </label>{" "}
            <button type="submit">Find related records</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>
            {search ? "Matches for " + search : section.replaceAll("_", " ")} ·{" "}
            {records.length}
          </h2>
          {records.slice(20 * (current - 1), 20 * current).map((row) => (
            <details key={row.fixture_id}>
              <summary>
                {row.fixture_id} · {row.section.replaceAll("_", " ")}
              </summary>
              <p>
                {row.source_name} ·{" "}
                <Link
                  prefetch={false}
                  href={{ pathname: path, query: { q: row.fixture_id } }}
                >
                  Find related records
                </Link>
              </p>
              <dl>
                {Object.entries(row.payload).map(([key, value]) => (
                  <div key={key}>
                    <dt>{key.replaceAll("_", " ")}</dt>
                    <dd>
                      {typeof value === "object"
                        ? JSON.stringify(value)
                        : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
          <nav aria-label="Test records">
            {current > 1 && <Link href={href(current - 1)}>Previous</Link>} Page{" "}
            {current} of {pages}{" "}
            {current < pages && <Link href={href(current + 1)}>Next</Link>}
          </nav>
        </section>
      </div>
    </AppShell>
  );
}
