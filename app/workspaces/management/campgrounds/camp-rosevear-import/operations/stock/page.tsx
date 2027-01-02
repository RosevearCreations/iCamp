import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { transferDemo308 } from "@/lib/build308/stock.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Materials inventory · iCamp",
  robots: { index: false, follow: false },
};
const parent =
  "/workspaces/management/campgrounds/camp-rosevear-import/operations";
const path = parent + "/stock";
const bins = {
  central: "Central store",
  maintenance: "Maintenance",
  camp_store: "Camp store",
};
const notices = new Map([
  ["transferred", "Transfer recorded."],
  ["replayed", "Transfer already recorded."],
  ["conflict", "Request already assigned to another transfer."],
  [
    "invalid",
    "Select a valid material, different locations and whole positive quantity.",
  ],
  ["reconcile", "Original stock records do not reconcile."],
  ["insufficient", "Insufficient stock at the source location."],
]);
async function transfer(form: FormData) {
  "use server";
  const session = await requireStaff(path);
  const input: Record<string, string> = {};
  for (const field of ["requestId", "materialId", "from", "to", "quantity"]) {
    const value = form.get(field);
    if (typeof value === "string") input[field] = value;
  }
  const result = await transferDemo308(session, input);
  if (!result) redirect("/auth/not-authorized");
  redirect(path + "?result=" + encodeURIComponent(result));
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await requireStaff(path);
  const data = await transferDemo308(session);
  if (!data) redirect("/auth/not-authorized");
  const status = notices.get((await searchParams).result ?? "");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Materials inventory</h1>
          <p>
            Private simulation only. Imported stock and subsequent exercise
            receipts start in the central store; transfers allocate these units
            to fictional maintenance and camp-store locations. No live stock is
            changed.
          </p>
          {status && <p role="status">{status}</p>}
        </section>
        <section className="content-panel">
          <h2>Simulated transfer</h2>
          <form action={transfer}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <label>
              Material{" "}
              <select required name="materialId" defaultValue="">
                <option value="" disabled>
                  Select material
                </option>
                {data.stock
                  .filter((s) => s.reconciled)
                  .map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name} — {s.sku}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              From{" "}
              <select name="from">
                {Object.entries(bins).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              To{" "}
              <select name="to" defaultValue="maintenance">
                {Object.entries(bins).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantity{" "}
              <input
                type="number"
                name="quantity"
                required
                min="1"
                max="1000000"
                step="1"
              />
            </label>
            <button type="submit">Record simulated transfer</button>
          </form>
        </section>
        <section className="content-panel">
          <h2>Stock balances</h2>
          <p>
            {data.stock.filter((s) => s.reconciled).length} of{" "}
            {data.stock.length} materials reconcile.
          </p>
          <table>
            <thead>
              <tr>
                <th>Material</th>
                <th>Unit</th>
                <th>Imported</th>
                <th>Added receipts</th>
                <th>Central</th>
                <th>Maintenance</th>
                <th>Camp store</th>
                <th>Total</th>
                <th>Reorder</th>
              </tr>
            </thead>
            <tbody>
              {data.stock.map((s) => {
                const total = s.central + s.maintenance + s.camp_store;
                return (
                  <tr key={s.id}>
                    <td>
                      {s.name} ({s.sku}) {!s.reconciled ? " — review" : ""}
                    </td>
                    <td>{s.unit}</td>
                    <td>{s.imported}</td>
                    <td>{s.added}</td>
                    <td>{s.central}</td>
                    <td>{s.maintenance}</td>
                    <td>{s.camp_store}</td>
                    <td>{total}</td>
                    <td>
                      {total <= s.reorder_level
                        ? "At/below threshold"
                        : "Above threshold"}{" "}
                      ({s.reorder_level})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className="content-panel">
          <h2>Latest transfers</h2>
          {data.recent.length === 0 ? (
            <p>No simulated transfers recorded.</p>
          ) : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.request_id}>
                  {r.material_id} — {r.quantity} from {r.from_bin} to {r.to_bin}{" "}
                  · {r.stamp}
                </li>
              ))}
            </ul>
          )}
          <p>History is append-only and displays the latest 100 transfers.</p>
        </section>
      </div>
    </AppShell>
  );
}
