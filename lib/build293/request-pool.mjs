import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

const context = new AsyncLocalStorage();

export function currentImportPool293() {
  return context.getStore();
}

export async function withImportPool293(
  work,
  makePool = (config) => new pg.Pool(config),
) {
  if (currentImportPool293()) return work();
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Database unavailable.");
  // One request shares at most two clients: the slot lock and media registration.
  // Explicit shutdown prevents suspended serverless instances retaining sessions.
  const pool = makePool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 1000,
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", () => {
    console.warn("Build293 idle database client disconnected.");
  });
  try {
    return await context.run(pool, work);
  } finally {
    await pool.end();
  }
}

export function isImportConnectionError293(error) {
  return (
    [
      "53300",
      "57P03",
      "08000",
      "08001",
      "08003",
      "08006",
      "ECONNRESET",
      "ETIMEDOUT",
    ].includes(error?.code) ||
    /EMAXCONNSESSION|timeout exceeded when trying to connect|connection terminated unexpectedly/i.test(
      String(error?.message ?? ""),
    )
  );
}
