"use client";

import { useState } from "react";

import {
  IMPORT_HEADERS,
  previewMigration290,
} from "@/lib/build290/import-preview.mjs";

type Dataset = keyof typeof IMPORT_HEADERS;
const datasets = Object.keys(IMPORT_HEADERS) as Dataset[];
const money = (cents: number) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(cents / 100);

export function ImportReview() {
  const [sources, setSources] = useState<Partial<Record<Dataset, string>>>({});
  const [result, setResult] = useState<ReturnType<
    typeof previewMigration290
  > | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function load(dataset: Dataset, file?: File) {
    if (!file) return;
    setResult(null);
    setError("");
    setReading(true);
    try {
      if (file.size > 500_000) throw new Error("File exceeds preview limit.");
      const text = await file.text();
      setSources((old) => ({ ...old, [dataset]: text }));
    } catch {
      setSources((old) => ({ ...old, [dataset]: "" }));
      setError("File could not be read within the preview limit.");
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <p>
        Four source tables use explicit headers. Empty datasets may contain the
        header only. Dates are YYYY-MM-DD; currency is CAD without symbols.
      </p>
      {datasets.map((dataset) => (
        <section className="content-panel" key={dataset}>
          <h2>{dataset}</h2>
          <label>
            Load CSV
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={reading}
              onChange={(event) =>
                void load(dataset, event.currentTarget.files?.[0])
              }
            />
          </label>
          <label>
            CSV content
            <textarea
              rows={5}
              maxLength={500000}
              value={sources[dataset] ?? IMPORT_HEADERS[dataset] + "\n"}
              onChange={(event) => {
                setResult(null);
                setSources((old) => ({
                  ...old,
                  [dataset]: event.target.value,
                }));
              }}
            />
          </label>
        </section>
      ))}
      {error ? <p role="alert">{error}</p> : null}
      <button
        className="primary-button"
        type="button"
        disabled={reading}
        onClick={() => {
          const input = Object.fromEntries(
            datasets.map((dataset) => [
              dataset,
              sources[dataset] ?? IMPORT_HEADERS[dataset] + "\n",
            ]),
          );
          setResult(previewMigration290(input));
        }}
      >
        Validate source records
      </button>
      <button
        type="button"
        onClick={() => {
          setSources({});
          setResult(null);
          setError("");
        }}
        disabled={reading}
      >
        Clear local review
      </button>
      {result ? (
        <section className="content-panel" aria-live="polite">
          <h2>{result.state.replaceAll("_", " ")}</h2>
          <p>Source validation only. No records imported or payments made.</p>
          <ul>
            {Object.entries(result.counts).map(([name, count]) => (
              <li key={name}>
                {name}: {count} source rows
              </li>
            ))}
          </ul>
          <p>
            Totals for {result.validFinancialRows} amount-valid unique rows (not
            an approved opening balance): {money(result.totalCents)} gross,
            {money(result.depositCents)} deposits,{" "}
            {money(result.outstandingCents)} outstanding.
          </p>
          <p>{result.findings.length} source findings.</p>
          <ul>
            {result.findings.slice(0, 100).map((finding, index) => (
              <li key={index}>
                {finding.dataset} record {finding.row}: {finding.message}
              </li>
            ))}
          </ul>
          {result.findings.length > 100 ? (
            <p>Only the first 100 findings are displayed. Correct and rerun.</p>
          ) : null}
          <p>
            Existing live site conflicts, opening balances, payment provenance,
            duplicate import protection and authorized transactional import must
            still be reconciled before activation.
          </p>
        </section>
      ) : null}
    </>
  );
}
