import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { readOrders307 } from "@/lib/build307/orders.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Supplier and purchase orders · iCamp",
  robots: { index: false, follow: false },
};
const parent =
  "/workspaces/management/campgrounds/camp-rosevear-import/operations";
const path = parent + "/orders";
const states = ["ordered", "partial", "received", "cancelled", "reconcile"];
function cents(value: string) {
  if (!/^[0-9]+$/.test(value ?? "")) return "Review";
  const n = BigInt(value);
  return (
    "$" +
    (n / BigInt(100)).toLocaleString("en-CA") +
    "." +
    String(n % BigInt(100)).padStart(2, "0")
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; supplier?: string }>;
}) {
  const session = await requireStaff(path);
  const data = await readOrders307(session);
  if (!data) redirect("/auth/not-authorized");
  const { state, supplier } = await searchParams;
  const chosen = states.includes(state ?? "") ? state : "";
  const chosenSupplier =
    data.suppliers.find((x) => x.id === supplier)?.id ?? "";
  const orders = data.orders.filter(
    (x) =>
      (!chosen || x.lifecycle === chosen) &&
      (!chosenSupplier || x.supplier_id === chosenSupplier),
  );
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <Link href={parent}>Back to Camp Rosevear</Link>
          <h1>Suppliers and purchase orders</h1>
          <p>
            Private fictional procurement. This page derives order progress from
            imported and additional receipts. It does not send orders, make
            payments or enable suppliers.
          </p>
          <Link href={parent + "/receiving"}>Record simulated receipts</Link>
        </section>
        <section className="content-panel">
          <h2>Order lifecycle</h2>
          <ul>
            {states.map((s) => (
              <li key={s}>
                <Link
                  href={{
                    pathname: path,
                    query: { state: s, supplier: chosenSupplier },
                  }}
                >
                  {s}: {data.orders.filter((x) => x.lifecycle === s).length}
                </Link>
              </li>
            ))}
          </ul>
          <form action={path}>
            <label>
              Order status{" "}
              <select name="state" defaultValue={chosen}>
                <option value="">All statuses</option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Supplier{" "}
              <select name="supplier" defaultValue={chosenSupplier}>
                <option value="">All suppliers</option>
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter orders</button>
          </form>
          <p>
            {orders.length} of {data.orders.length} orders
          </p>
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Supplier</th>
                <th>Expected</th>
                <th>Order value (CAD)</th>
                <th>Units received</th>
                <th>Imported status</th>
                <th>Current status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>{o.id}</td>
                  <td>
                    {data.suppliers.find((s) => s.id === o.supplier_id)?.name ??
                      "Missing"}
                  </td>
                  <td>{o.expected_on}</td>
                  <td>
                    {cents(o.total_cents)}
                    {o.total_cents !== o.computed_cents
                      ? " (review totals)"
                      : ""}
                  </td>
                  <td>
                    {o.imported + o.added} / {o.ordered}
                  </td>
                  <td>{o.imported_status}</td>
                  <td>{o.lifecycle}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {orders.length === 0 && <p>No orders match the selected filters.</p>}
        </section>
        <section className="content-panel">
          <h2>Supplier directory</h2>
          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Terms (days)</th>
                <th>Orders</th>
                <th>Ordering</th>
              </tr>
            </thead>
            <tbody>
              {data.suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={{ pathname: path, query: { supplier: s.id } }}>
                      {s.name}
                    </Link>
                  </td>
                  <td>{s.terms_days}</td>
                  <td>
                    {data.orders.filter((o) => o.supplier_id === s.id).length}
                  </td>
                  <td>
                    {s.ordering_enabled
                      ? "Review configuration — transmission disabled here"
                      : "Disabled (fictional)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </AppShell>
  );
}
