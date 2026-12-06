import { getCurrentSession } from "@/lib/auth/current-session";
import { privateGalleryMedia293 } from "@/lib/build293/private-gallery.mjs";
import { withImportPool293 } from "@/lib/build293/request-pool.mjs";
import {
  createSupabaseStorageAdapter,
  getMediaStorageConfig,
} from "@/lib/media/storage.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(
  _request: Request,
  context: { params: Promise<{ mediaId: string }> },
) {
  try {
    return await withImportPool293(async () => {
      const session = await getCurrentSession();
      const { mediaId } = await context.params;
      const asset = await privateGalleryMedia293(session, mediaId);
      if (!asset)
        return Response.json({ error: "Not found." }, { status: 404, headers });
      const config = getMediaStorageConfig();
      if (!config.projectUrl || !config.secretKey)
        return Response.json(
          { error: "Unavailable." },
          { status: 503, headers },
        );
      const adapter = createSupabaseStorageAdapter({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
      });
      const signed = await adapter.createSignedReadUrl({
        ...asset,
        expiresIn: 60,
      });
      const url = new URL(signed.url);
      if (
        url.origin !== new URL(config.projectUrl).origin ||
        !url.pathname.startsWith("/storage/v1/object/sign/")
      )
        throw new Error("Unexpected signed storage URL.");
      return new Response(null, {
        status: 302,
        headers: {
          ...headers,
          Location: url.href,
          "Referrer-Policy": "no-referrer",
        },
      });
    });
  } catch {
    return Response.json(
      { error: "Gallery temporarily unavailable." },
      { status: 503, headers },
    );
  }
}
