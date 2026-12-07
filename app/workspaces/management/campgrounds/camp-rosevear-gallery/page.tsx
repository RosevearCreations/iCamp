import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireStaff } from "@/lib/auth/current-session";
import { listPrivateGallery293 } from "@/lib/build293/private-gallery.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";

const path = "/workspaces/management/campgrounds/camp-rosevear-gallery";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Camp Rosevear private gallery",
  robots: { index: false, follow: false },
};

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string }>;
}) {
  const query = await searchParams;
  const selected = typeof query.entity === "string" ? query.entity : "";
  const [kind = "", code = ""] = selected.split(":");
  const data = await withImportPool293(async () => {
    const session = await requireStaff(path);
    return listPrivateGallery293(session, kind, code);
  });
  if (!data) redirect("/auth/not-authorized");
  return (
    <AppShell>
      <div className="page-stack">
        <section className="content-panel">
          <h1>Camp Rosevear private gallery</h1>
          <p>
            Fictional approved demonstration photographs. No public publication.
          </p>
          <form action={path}>
            <label>
              Campsite, cabin or facility
              <select name="entity" defaultValue={selected}>
                <option value="">Select an entity</option>
                {data.entities.map((entity) => (
                  <option
                    key={entity.kind + ":" + entity.code}
                    value={entity.kind + ":" + entity.code}
                  >
                    {entity.kind} {entity.code} — {entity.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">View photographs</button>
          </form>
          <p>{data.entities.length} linked entities</p>
          {data.photos.map((photo) => (
            <figure key={photo.mediaId}>
              <Image
                src={"/api/build293/private-gallery/" + photo.mediaId}
                alt={code + " synthetic " + photo.perspective}
                width={768}
                height={512}
                style={{ maxWidth: "100%", height: "auto" }}
                unoptimized
              />
              <figcaption>{photo.perspective}</figcaption>
            </figure>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
