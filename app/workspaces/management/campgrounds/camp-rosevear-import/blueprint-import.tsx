"use client";

import { useState } from "react";

export function BlueprintImport() {
  const [file, setFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");

  async function importCatalogue() {
    if (!file) return;
    setRunning(true);
    setMessage("Importing original fictional catalogue...");
    try {
      const response = await fetch("/api/build293/catalogue-import", {
        method: "POST",
        body: file,
        headers: { "Content-Type": "application/json" },
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Catalogue import could not complete (HTTP " +
                response.status +
                ").",
        );
      if (
        result?.state !== "CATALOGUE_IMPORTED" ||
        result.accommodations !== 340 ||
        result.facilities !== 24
      )
        throw new Error("Catalogue receipt did not confirm expected counts.");
      setMessage(
        "340 accommodations and 24 facilities recorded privately. Original blueprint retained. Map geometry and gallery associations remain unpublished.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Catalogue import interrupted.",
      );
    } finally {
      setRunning(false);
    }
  }
  return (
    <section className="content-panel">
      <h2>Import the original campground catalogue</h2>
      <p>
        Use the unchanged campground_blueprint.json from the original worker
        folder. No site-by-site entry.
      </p>
      <label>
        Original blueprint
        <input
          type="file"
          accept=".json,application/json"
          disabled={running}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <button
        type="button"
        disabled={!file || running}
        onClick={() => void importCatalogue()}
      >
        Import private campground catalogue
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
