"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/current-session";
import { importOperationalEquipment293 } from "@/lib/build293/operational-equipment.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";

export async function importOperationalEquipmentAction() {
  const session = await withImportPool293(() => requireStaff(path));
  try {
    await importOperationalEquipment293(session);
  } catch {
    redirect(path + "?equipment=review");
  }
  redirect(path + "?equipment=imported");
}
