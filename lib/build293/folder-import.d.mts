import type { ActiveSession } from "../auth/postgres.mjs";

export interface FolderEntry293 {
  kind: string;
  code: string;
  view: string;
  variant: string;
  path: string;
  sha256: string;
  width: number;
  height: number;
  manifestSha: string;
  expiresAt: number;
}
export interface FolderTicket293 {
  entry: FolderEntry293;
  ticket: string;
}
export interface FolderPlan293 {
  manifestSha: string;
  images: number;
  entries: FolderTicket293[];
}
export const maxUpload293: number;
export function authorizeFolder293(
  session: ActiveSession | null,
): Promise<boolean>;
export function createFolderPlan293(
  raw: string,
  sessionId: string,
  secret: string,
  now?: number,
): FolderPlan293;
export function stageFolderFile293(input: {
  session: ActiveSession;
  entry: FolderEntry293;
  ticket: string;
  bytes: Uint8Array;
}): Promise<{
  mediaAssetId: string;
  path: string;
  sha256: string;
  state: "PRIVATE_STAGED_VERIFIED";
  reused: boolean;
}>;
