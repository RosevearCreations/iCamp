import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { readCanonicalMap293 } from "@/lib/build293/canonical-map.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";
import { CanonicalMap } from "./canonical-map";

const path = "/workspaces/management/campgrounds/camp-rosevear-map";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Camp Rosevear private blueprint map",
  robots: { index: false, follow: false },
};

export default async function CampRosevearMapPage() {
  const data = await withImportPool293(async () =>
    readCanonicalMap293(await requireStaff(path)),
  );
  if (!data) redirect("/auth/not-authorized");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="content-panel">
          <h1>Camp Rosevear — private blueprint map</h1>
          <p>
            Both design views use identical original road and site coordinates.
            The terrain preview is simulated schematic artwork, not drone
            photography or a certified survey. Gallery photographs are fictional
            illustrations associated with the selected record.
          </p>
          <p>
            {data.approvedEntities} source-matched gallery entities.{" "}
            {data.hiddenEntities} restricted by layer permissions. Four legacy
            facilities await explicit geometry reconciliation. No publication,
            map binding or booking changes.
          </p>
          <CanonicalMap scene={data} />
          <Link href="/workspaces/management/campgrounds/camp-rosevear-import">
            Return to private import management
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
