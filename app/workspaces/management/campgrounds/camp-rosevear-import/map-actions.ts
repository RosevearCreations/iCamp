"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/current-session";
import { importPrivateMap293 } from "@/lib/build293/map-projection.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";

export async function projectPrivateMapAction() {
  const session = await withImportPool293(() => requireStaff(path));
  try {
    await importPrivateMap293(session);
  } catch {
    redirect(path + "?map=review");
  }
  redirect(path + "?map=imported");
}
