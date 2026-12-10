"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/current-session";
import { importOperationalGuests293 } from "@/lib/build293/operational-guests.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";

const path = "/workspaces/management/campgrounds/camp-rosevear-import";

export async function importOperationalGuestsAction(form: FormData) {
  const session = await withImportPool293(() => requireStaff(path));
  try {
    const file = form.get("guestFile");
    if (!(file instanceof File) || file.size !== 48267)
      throw new Error("Exact approved guest import file required.");
    await importOperationalGuests293(session, await file.text());
  } catch {
    redirect(path + "?guests=review");
  }
  redirect(path + "?guests=imported");
}
