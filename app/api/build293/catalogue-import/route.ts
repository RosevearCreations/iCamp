import { getCurrentSession } from "@/lib/auth/current-session";
import { importBlueprint293 } from "@/lib/build293/catalogue-import.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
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
  } catch {
    return Response.json(
      {
        error:
          "Catalogue import denied or failed; no partial catalogue committed.",
      },
      { status: 400, headers },
    );
  }
}
