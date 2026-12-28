import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { authorizeFolder293 } from "@/lib/build293/folder-import.mjs";
import { readOperationalSupplierReceipt293 } from "@/lib/build293/operational-suppliers.mjs";
import { readOperationalEquipmentReceipt293 } from "@/lib/build293/operational-equipment.mjs";
import { readOperationalGuestReceipt293 } from "@/lib/build293/operational-guests.mjs";
import { FolderImport } from "./folder-import";
import { BlueprintImport } from "./blueprint-import";
import { projectPrivateMapAction } from "./map-actions";
import { importOperationalGuestsAction } from "./guest-import-actions";
import { importOperationalSuppliersAction } from "./supplier-import-actions";
import { importOperationalEquipmentAction } from "./equipment-import-actions";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Camp Rosevear private image import · iCamp",
  robots: { index: false, follow: false },
};

export default async function CampRosevearImportPage({
  searchParams,
}: {
  searchParams: Promise<{
    map?: string;
    guests?: string;
    suppliers?: string;
    equipment?: string;
  }>;
}) {
  const params = await searchParams;
  const session = await requireStaff(path);
  if (!(await authorizeFolder293(session))) redirect("/auth/not-authorized");
  const guestReceipt = await readOperationalGuestReceipt293(session).catch(
    () => null,
  );
  const supplierReceipt = await readOperationalSupplierReceipt293(
    session,
  ).catch(() => null);
  const equipmentReceipt = await readOperationalEquipmentReceipt293(
    session,
  ).catch(() => null);
  return (
    <AppShell>
      <div className="page-stack">
        <section className="hero-panel">
          <h1>Camp Rosevear approved image importer</h1>
          <p>
            Choose the existing gallery_import folder. Images are privately
            staged and independently checksum-verified. No public gallery,
            bookings, payments or campground activation are changed.
          </p>
        </section>
        <section className="content-panel">
          <Link href="/workspaces/management/campgrounds/camp-rosevear-gallery">
            View linked private campground photographs
          </Link>
        </section>
        <section className="content-panel">
          <h2>Original private map projection</h2>
          <p>
            <Link href="/workspaces/management/campgrounds/camp-rosevear-map">
              Open campground gallery and map redesign status
            </Link>
          </p>
          <p>
            Upload the exact original overhead.webp in Map Management and make
            its version active, but do not publish it. This action imports 364
            polygons and 664 fictional utility positions atomically. It never
            certifies physical conditions or accessible routes.
          </p>
          <Link href="/workspaces/management/campgrounds/maps?campground=a8500000-0000-4000-8000-000000000002">
            Open Map Management
          </Link>
          <form action={projectPrivateMapAction}>
            <button type="submit">Project the original private map</button>
          </form>
          {params.map === "imported" ? (
            <p role="status">
              Private map projection completed. No publication.
            </p>
          ) : params.map === "review" ? (
            <p role="alert">
              Projection was not completed. Verify the exact active unpublished
              image and existing bindings; no partial changes were committed.
            </p>
          ) : null}
        </section>
        <section className="content-panel">
          <h2>Private fictional guest records</h2>
          <p>
            Import the approved guest fixture file: 96 guest profiles and 96
            saved vehicle descriptions. No guest accounts, contact delivery,
            public activation or vehicle registrations are created.
          </p>
          {guestReceipt?.complete ? (
            <p role="status">
              Import complete: {guestReceipt.guests} guests,{" "}
              {guestReceipt.vehicles} vehicle descriptions and{" "}
              {guestReceipt.events} recorded import events. No upload needed.
            </p>
          ) : (
            <form action={importOperationalGuestsAction}>
              <label>
                Approved guest fixture JSON
                <input name="guestFile" type="file" accept=".json" required />
              </label>
              <button type="submit">Import private fictional guests</button>
            </form>
          )}
          {!guestReceipt?.complete && params.guests === "imported" ? (
            <p role="status">
              Import submitted. Refresh to verify the receipt.
            </p>
          ) : !guestReceipt?.complete && params.guests === "review" ? (
            <p role="alert">
              Import not completed. Check the exact file and permissions.
              Existing records are not overwritten.
            </p>
          ) : null}
        </section>
        <section className="content-panel">
          <h2>Private fictional suppliers</h2>
          <p>
            Import the 12 recovered approved supplier profiles into the private
            sample campground. No ordering, purchasing, contact delivery or
            payments are enabled. Existing matching records are reused.
          </p>
          {supplierReceipt?.complete ? (
            <p role="status">
              Import complete: {supplierReceipt.matched} supplier profiles and{" "}
              {supplierReceipt.audited} verified import events. No repeat import
              needed.
            </p>
          ) : !supplierReceipt || supplierReceipt.requiresReview ? (
            <p role="alert">
              Supplier receipt is unavailable or requires reconciliation. No
              repeat import is offered until verified.
            </p>
          ) : (
            <>
              <p>
                {supplierReceipt.matched} of {supplierReceipt.expected} supplier
                profiles verified.
              </p>
              <form action={importOperationalSuppliersAction}>
                <button type="submit">
                  Import private fictional suppliers
                </button>
              </form>
              {params.suppliers === "review" ? (
                <p role="alert">
                  Supplier import did not complete. Existing records are not
                  overwritten.
                </p>
              ) : null}
            </>
          )}
        </section>
        <section className="content-panel">
          <h2>Private fictional equipment</h2>
          <p>
            Import the 48 approved sample equipment records. Existing matching
            records are reused; no real equipment operations or purchases are
            performed.
          </p>
          {equipmentReceipt?.complete ? (
            <p role="status">
              Import complete: {equipmentReceipt.matched} equipment records and{" "}
              {equipmentReceipt.audited} verified import events. No repeat
              import needed.
            </p>
          ) : !equipmentReceipt || equipmentReceipt.requiresReview ? (
            <p role="alert">
              Equipment receipt is unavailable or requires reconciliation. No
              repeat import is offered until verified.
            </p>
          ) : (
            <>
              <p>
                {equipmentReceipt.matched} of {equipmentReceipt.expected}{" "}
                equipment records verified.
              </p>
              <form action={importOperationalEquipmentAction}>
                <button type="submit">
                  Import private fictional equipment
                </button>
              </form>
              {params.equipment === "review" ? (
                <p role="alert">
                  Equipment import did not complete. Existing records are not
                  overwritten.
                </p>
              ) : null}
            </>
          )}
        </section>
        <section className="content-panel">
          <Link href={path + "/operations"}>
            Browse private operational test data
          </Link>
        </section>
        <BlueprintImport />
        <FolderImport />
      </div>
    </AppShell>
  );
}
