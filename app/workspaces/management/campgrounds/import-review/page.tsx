import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import {
  getCampgroundAuthorization,
  listAssignedCampgrounds,
} from "@/lib/authz/postgres.mjs";

import { ImportReview } from "./import-review";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Campground migration review · iCamp",
  robots: { index: false, follow: false },
};

const path = "/workspaces/management/campgrounds/import-review";

export default async function MigrationReviewPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ campground?: string }> }>) {
  const session = await requireStaff(path);
  const { campground } = await searchParams;
  if (!campground) redirect("/campground");
  const authorization = await getCampgroundAuthorization(
    session.user.id,
    campground,
  );
  if (!authorization?.permissions.includes("campground.configuration"))
    redirect("/auth/not-authorized");
  const assigned = await listAssignedCampgrounds(session.user.id);
  const selected = assigned.find((item) => item.campgroundId === campground);
  if (!selected) redirect("/auth/not-authorized");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="content-panel">
          <h1>{selected.campgroundName} · Migration review</h1>
          <p>
            Validate source files before importing. Data is processed locally in
            this browser, not uploaded or written to the campground database.
            Use external references and synthetic or minimized review data.
          </p>
          <ImportReview />
          <p>
            <Link
              href={`/campground?campground=${encodeURIComponent(campground)}`}
            >
              Return to assigned campground
            </Link>
          </p>
        </section>
      </div>
    </AppShell>
  );
}
