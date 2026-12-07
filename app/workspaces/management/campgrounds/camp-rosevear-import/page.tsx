import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { authorizeFolder293 } from "@/lib/build293/folder-import.mjs";
import { FolderImport } from "./folder-import";
import { BlueprintImport } from "./blueprint-import";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Camp Rosevear private image import · iCamp",
  robots: { index: false, follow: false },
};

export default async function CampRosevearImportPage() {
  const session = await requireStaff(path);
  if (!(await authorizeFolder293(session))) redirect("/auth/not-authorized");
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
        <BlueprintImport />
        <FolderImport />
      </div>
    </AppShell>
  );
}
