import { getCurrentSession } from "@/lib/auth/current-session";
import { importBlueprint293 } from "@/lib/build293/catalogue-import.mjs";
import {
  isImportConnectionError293,
  withImportPool293,
} from "@/lib/build293/request-pool.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    return await withImportPool293(() => handleCatalogue(request));
  } catch (error) {
    if (isImportConnectionError293(error))
      return Response.json(
        { error: "Database temporarily busy. Retry the catalogue import." },
        { status: 503, headers: { ...headers, "Retry-After": "5" } },
      );
    console.error("Build293 catalogue request failed outside validation.");
    return Response.json(
      { error: "Catalogue service temporarily unavailable." },
      { status: 500, headers },
    );
  }
}

async function handleCatalogue(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "Cross-origin import denied." },
      { status: 403, headers },
    );
  const session = await getCurrentSession();
  if (!session || session.user.accountType !== "staff")
    return Response.json(
      { error: "Staff login required." },
      { status: 403, headers },
    );
  try {
    const length = Number(request.headers.get("content-length") ?? "0");
    if (length > 3_600_000) throw new Error("Blueprint too large.");
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 3_500_000)
      throw new Error("Blueprint too large.");
    return Response.json(await importBlueprint293(session, raw), { headers });
  } catch (error) {
    if (isImportConnectionError293(error)) throw error;
    const code =
      error && typeof error === "object" && "code" in error
        ? String(error.code)
        : "VALIDATION";
    const safeCode = /^[A-Z0-9_]{1,24}$/u.test(code) ? code : "UNKNOWN";
    console.warn("Build293 catalogue failed; transaction not committed.", {
      code: safeCode,
    });
    return Response.json(
      {
        error:
          "Catalogue import denied or failed; no partial catalogue committed. Reference: " +
          safeCode,
      },
      { status: 400, headers },
    );
  }
}
