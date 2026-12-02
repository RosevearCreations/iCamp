import { getCurrentSession } from "@/lib/auth/current-session";
import {
  authorizeFolder293,
  createFolderPlan293,
  maxUpload293,
  stageFolderFile293,
} from "@/lib/build293/folder-import.mjs";
import { getMediaStorageConfig } from "@/lib/media/storage.mjs";
import {
  isImportConnectionError293,
  withImportPool293,
} from "@/lib/build293/request-pool.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(request: Request) {
  try {
    return await withImportPool293(() => handleImport(request));
  } catch (error) {
    if (isImportConnectionError293(error)) {
      return Response.json(
        { error: "Database temporarily busy; retry the same file." },
        { status: 503, headers: { ...headers, "Retry-After": "5" } },
      );
    }
    console.error("Build293 request failed outside file validation.");
    return Response.json(
      { error: "Private import temporarily unavailable." },
      { status: 500, headers },
    );
  }
}

async function handleImport(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "Cross-origin import denied." },
      { status: 403, headers },
    );
  const session = await getCurrentSession();
  if (!session || !(await authorizeFolder293(session)))
    return Response.json(
      { error: "Camp Rosevear staff permissions required." },
      { status: 403, headers },
    );
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 4_000_000)
    return Response.json(
      { error: "Request exceeds the import size limit." },
      { status: 413, headers },
    );
  try {
    const form = await request.formData();
    if (form.get("mode") === "plan") {
      const manifest = form.get("manifest");
      const config = getMediaStorageConfig();
      if (
        !(manifest instanceof File) ||
        manifest.size > maxUpload293 ||
        !config.secretKey ||
        !config.projectUrl
      )
        throw new Error("Manifest or storage unavailable.");
      const plan = createFolderPlan293(
        await manifest.text(),
        session.sessionId,
        config.secretKey,
      );
      return Response.json(plan, { headers });
    }
    if (form.get("mode") !== "upload") throw new Error("Invalid import mode.");
    const file = form.get("file");
    if (!(file instanceof File) || file.size > maxUpload293)
      throw new Error("File exceeds the import size limit.");
    const entry = JSON.parse(String(form.get("entry") ?? ""));
    const ticket = String(form.get("ticket") ?? "");
    const receipt = await stageFolderFile293({
      session,
      entry,
      ticket,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return Response.json(receipt, { headers });
  } catch (error) {
    if (isImportConnectionError293(error)) throw error;
    return Response.json(
      {
        error:
          "Private import rejected. Check the manifest, file, session and storage configuration; no upload is counted without a receipt.",
      },
      { status: 400, headers },
    );
  }
}
