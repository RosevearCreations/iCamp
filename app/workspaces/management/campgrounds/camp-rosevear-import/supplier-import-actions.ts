"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/current-session";
import { importOperationalSuppliers293 } from "@/lib/build293/operational-suppliers.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";

export async function importOperationalSuppliersAction() {
  const session = await withImportPool293(() => requireStaff(path));
  try {
    await importOperationalSuppliers293(session);
  } catch {
    redirect(path + "?suppliers=review");
  }
  redirect(path + "?suppliers=imported");
}
