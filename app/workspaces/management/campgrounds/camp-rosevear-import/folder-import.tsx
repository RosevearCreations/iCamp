"use client";

import { useRef, useState } from "react";
import type { FolderPlan293 } from "@/lib/build293/folder-import.mjs";

const endpoint = "/api/build293/folder-import";

async function postWithCapacityRetry(body: FormData) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(endpoint, { method: "POST", body });
    if (![502, 503, 504].includes(response.status) || attempt >= 3)
      return response;
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 5000 * 2 ** attempt));
  }
}

export function FolderImport() {
  const selected = useRef<File[]>([]);
  const stop = useRef(false);
  const [count, setCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [target, setTarget] = useState(0);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");

  async function run(pilot: boolean) {
    stop.current = false;
    setRunning(true);
    setProgress(0);
    setTarget(0);
    try {
      const files = new Map<string, File>();
      for (const file of selected.current) {
        const relative = file.webkitRelativePath.split("/").slice(1).join("/");
        if (!relative || files.has(relative))
          throw new Error("Choose the complete gallery_import folder.");
        files.set(relative, file);
      }
      const manifest = files.get("import_manifest.json");
      if (!manifest)
        throw new Error(
          "import_manifest.json was not found in the selected folder.",
        );
      setMessage("Validating the complete manifest...");
      const form = new FormData();
      form.set("mode", "plan");
      form.set("manifest", manifest);
      const response = await postWithCapacityRetry(form);
      if (!response.ok)
        throw new Error("Manifest or staff authorization rejected.");
      const plan = (await response.json()) as FolderPlan293;
      if (plan.entries.length !== 4368 || plan.images !== 1456)
        throw new Error("Expected 1,456 approved image slots and 4,368 files.");
      for (const { entry } of plan.entries) {
        const file = files.get(entry.path);
        if (!file || file.size > 3_500_000)
          throw new Error("Missing or oversized file: " + entry.path);
      }
      const entries = pilot
        ? plan.entries.filter(
            ({ entry }) =>
              (entry.kind === "site" &&
                entry.code === "002" &&
                entry.view === "entrance") ||
              (entry.kind === "cabin" &&
                entry.code === "C01" &&
                entry.view === "entrance") ||
              (entry.kind === "facility" &&
                entry.code === "SWIM" &&
                entry.view === "overview"),
          )
        : plan.entries;
      if (pilot && entries.length !== 9)
        throw new Error("Pilot selection incomplete.");
      setTarget(entries.length);
      let done = 0;
      for (const { entry, ticket } of entries) {
        if (stop.current) {
          setMessage(
            "Stopped safely. Select the same folder and restart to verify and resume.",
          );
          break;
        }
        setMessage("Verifying " + entry.path);
        const body = new FormData();
        body.set("mode", "upload");
        body.set("entry", JSON.stringify(entry));
        body.set("ticket", ticket);
        body.set("file", files.get(entry.path)!);
        const result = await postWithCapacityRetry(body);
        if (!result.ok)
          throw new Error(
            "Transfer paused at " +
              entry.path +
              " (HTTP " +
              result.status +
              ").",
          );
        const receipt = await result.json();
        if (
          receipt.state !== "PRIVATE_STAGED_VERIFIED" ||
          receipt.path !== entry.path ||
          receipt.sha256 !== entry.sha256 ||
          !receipt.mediaAssetId
        )
          throw new Error("Missing verified receipt for " + entry.path);
        done += 1;
        setProgress(done);
      }
      if (done === entries.length)
        setMessage(
          pilot
            ? "Pilot staged and verified: nine files for three image slots. Review the result before bulk transfer."
            : "All 4,368 files privately staged and checksum-verified. Canonical gallery association and catalogue activation are separate.",
        );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Import interrupted.",
      );
    } finally {
      setRunning(false);
    }
  }
  return (
    <section className="content-panel">
      <h2>Select approved export folder</h2>
      <label>
        Gallery import folder
        <input
          type="file"
          multiple
          disabled={running}
          ref={(input) => {
            input?.setAttribute("webkitdirectory", "");
          }}
          onChange={(event) => {
            selected.current = Array.from(event.target.files ?? []);
            setCount(selected.current.length);
            setProgress(0);
            setTarget(0);
            setMessage("");
          }}
        />
      </label>
      <p>{count} files selected. Keep this tab open during transfer.</p>
      <button
        type="button"
        disabled={running || !count}
        onClick={() => void run(true)}
      >
        Run private three-image pilot
      </button>
      <button
        type="button"
        className="primary-button"
        disabled={running || !count}
        onClick={() => void run(false)}
      >
        Stage all approved images
      </button>
      <button
        type="button"
        disabled={!running}
        onClick={() => {
          stop.current = true;
        }}
      >
        Stop after current file
      </button>
      {target > 0 ? (
        <progress
          max={target}
          value={progress}
          aria-label="Verified private files"
        />
      ) : null}
      <p role="status" aria-live="polite">
        {progress} / {target} verified. {message}
      </p>
    </section>
  );
}
