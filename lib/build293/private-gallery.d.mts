import type { ActiveSession } from "../auth/postgres.mjs";

export function listPrivateGallery293(
  session: ActiveSession | null,
  kind: string,
  code: string,
): Promise<null | {
  entities: { kind: string; code: string; name: string }[];
  photos: { perspective: string; mediaId: string }[];
}>;
export function privateGalleryMedia293(
  session: ActiveSession | null,
  mediaId: string,
): Promise<null | { bucketKey: string; objectKey: string }>;
