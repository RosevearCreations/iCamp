import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { receiveDemo306 } from "@/lib/build306/receiving.mjs";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Purchase receiving · iCamp",
  robots: { index: false, follow: false },
};
const parent =
  "/workspaces/management/campgrounds/camp-rosevear-import/operations";
const path = parent + "/receiving";
const notices = new Map([
  [
    "received",
    "Receipt saved. Remaining quantity and material totals updated.",
  ],
  ["replayed", "This receipt was already recorded. No extra stock was added."],
  ["closed", "This purchase order is closed or unavailable."],
  ["conflict", "This request ID is already assigned to another receipt."],
  [
    "invalid",
    "Choose an open purchase line and enter a whole positive quantity.",
  ],
  [
    "excess",
    "Receipt exceeds the remaining quantity. Refresh the current balance.",
  ],
  [
    "reconcile",
    "Imported receipt totals do not match the original line. Review the source before receiving.",
  ],
]);
async function receive(form: FormData) {
  "use server";
  const session = await requireStaff(path);
  const input: Record<string, string> = {};
  for (const field of ["requestId", "lineId", "quantity"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await receiveDemo306(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path);
  const data = await receiveDemo306(session);
  if (!data) redirect("/auth/not-authorized");
  const open = data.lines.filter(
    (x) =>
      ["ordered", "partial"].includes(x.order_status) &&
      x.remaining > 0 &&
      x.original_received === x.baseline,
  );
  const sum = (field: "ordered" | "baseline" | "saved" | "remaining") =>
    data.lines.reduce((n, x) => n + x[field], 0);
  const notice = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Purchase receiving</h1>
          <p>
            Private fictional procurement. Entries are saved to this exercise
            only. No live stock, supplier orders, invoices or payments are
            changed.
          </p>
          {notice && (
            <p role="status">
              <strong>{notice}</strong>
            </p>
          )}
        </section>
        <section className="content-panel">
          <h2>Receiving summary</h2>
          <p>
            {data.lines.length} purchase lines · {open.length} ready to receive
          </p>
          <dl>
            <div>
              <dt>Ordered</dt>
              <dd>{sum("ordered")}</dd>
            </div>
            <div>
              <dt>Imported receipts</dt>
              <dd>{sum("baseline")}</dd>
            </div>
            <div>
              <dt>Additional receipts</dt>
              <dd>{sum("saved")}</dd>
            </div>
            <div>
              <dt>Eligible remaining</dt>
              <dd>{open.reduce((n, x) => n + x.remaining, 0)}</dd>
            </div>
          </dl>
          {open.length > 0 ? (
            <form action={receive}>
              <input type="hidden" name="requestId" value={randomUUID()} />
              <label>
                Purchase line{" "}
                <select name="lineId" required defaultValue="">
                  <option value="" disabled>
                    Select line
                  </option>
                  {open.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.id} · {x.material} · {x.remaining} remaining
                    </option>
                  ))}
                </select>
              </label>{" "}
              <label>
                Quantity{" "}
                <input
                  name="quantity"
                  type="number"
                  min="1"
                  max="1000000"
                  step="1"
                  required
                />
              </label>{" "}
              <button type="submit">Record simulated receipt</button>
            </form>
          ) : (
            <p>No reconciled lines with quantities remaining.</p>
          )}
        </section>
        <section className="content-panel">
          <h2>Purchase lines</h2>
          <table>
            <thead>
              <tr>
                <th>Line</th>
                <th>Material</th>
                <th>Order status</th>
                <th>Ordered</th>
                <th>Imported</th>
                <th>Saved</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((x) => (
                <tr key={x.id}>
                  <td>{x.id}</td>
                  <td>{x.material}</td>
                  <td>{x.order_status}</td>
                  <td>{x.ordered}</td>
                  <td>
                    {x.baseline}
                    {x.original_received !== x.baseline ? " (review)" : ""}
                  </td>
                  <td>{x.saved}</td>
                  <td>{x.remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Additional receipts by material</h2>
          {data.movements.length === 0 ? (
            <p>No additional material receipts saved.</p>
          ) : (
            <ul>
              {data.movements.map((x) => (
                <li key={x.material_id}>
                  {x.material_id} · {x.received} received
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="content-panel">
          <h2>Latest receipt history</h2>
          {data.recent.length === 0 ? (
            <p>No additional receipts saved.</p>
          ) : (
            <ul>
              {data.recent.map((x) => (
                <li key={x.request_id}>
                  {x.line_id} · {x.quantity} units · {x.stamp} · staff{" "}
                  {x.recorded_by}
                </li>
              ))}
            </ul>
          )}
          <p>
            Each saved receipt is immutable. History shows the latest 100
            receipts.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
