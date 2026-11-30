export const IMPORT_HEADERS = Object.freeze({
  sites: "site_code,name,kind",
  campers: "camper_ref,name",
  reservations:
    "reservation_ref,camper_ref,site_code,arrival,departure,total_cad,deposit_cad",
  seasonal:
    "agreement_ref,camper_ref,site_code,start,end,total_cad,deposit_cad",
});

const MAX_LENGTH = 500_000;
const MAX_ROWS = 2000;

/** Bounded CSV reader supporting quoted delimiters, escaped quotes and CRLF. */
export function parseCsv290(source) {
  if (typeof source !== "string" || source.length > MAX_LENGTH)
    throw new Error("CSV exceeds the 500,000-character preview limit.");
  const text = source.replace(/^\uFEFF/u, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let closed = false;
  function cell() {
    row.push(field.trim());
    if (row.length > 20) throw new Error("Too many columns.");
    field = "";
    closed = false;
  }
  function line() {
    cell();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > MAX_ROWS + 1) throw new Error("Too many rows.");
    row = [];
  }
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
    } else if (char === ",") {
      cell();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      line();
    } else if (closed) {
      throw new Error("Unexpected character after quoted field.");
    } else if (char === '"' && !field) {
      quoted = true;
    } else if (char === '"') {
      throw new Error("Unexpected quote in unquoted field.");
    } else field += char;
    if (field.length > 500) throw new Error("Field exceeds 500 characters.");
  }
  if (quoted) throw new Error("Unclosed quoted field.");
  if (field || row.length || closed) line();
  return rows;
}

function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

function cents(value) {
  if (!/^\d{1,7}(\.\d{1,2})?$/u.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

const key = (value) => value.trim().toLowerCase();

export function previewMigration290(sources) {
  const findings = [];
  const counts = {};
  const sets = {};
  const data = {};
  const spans = new Map();
  let totalCents = 0;
  let depositCents = 0;
  let validFinancialRows = 0;
  function issue(dataset, row, message) {
    findings.push({ dataset, row, message });
  }
  for (const [dataset, header] of Object.entries(IMPORT_HEADERS)) {
    counts[dataset] = 0;
    sets[dataset] = new Set();
    data[dataset] = [];
    try {
      const rows = parseCsv290(sources[dataset] ?? "");
      if (!rows.length || rows[0].join(",") !== header) {
        issue(dataset, 1, "Missing or incorrect template header.");
        continue;
      }
      rows.slice(1).forEach((row, index) => {
        const rowNumber = index + 2;
        counts[dataset] += 1;
        if (row.length !== header.split(",").length || row.some((v) => !v)) {
          issue(dataset, rowNumber, "Missing field or incorrect column count.");
          return;
        }
        const id = key(row[0]);
        if (!/^[a-z0-9][a-z0-9._-]{0,79}$/u.test(id)) {
          issue(dataset, rowNumber, "Invalid external reference.");
          return;
        }
        if (sets[dataset].has(id)) {
          issue(dataset, rowNumber, "Duplicate external reference.");
          return;
        }
        sets[dataset].add(id);
        data[dataset].push({ row, rowNumber });
      });
    } catch (error) {
      issue(
        dataset,
        1,
        error instanceof Error ? error.message : "Invalid CSV.",
      );
    }
  }
  for (const { row, rowNumber } of data.sites) {
    if (!["campsite", "rental_cottage", "permanent_unit"].includes(row[2]))
      issue("sites", rowNumber, "Unsupported accommodation type.");
  }
  for (const dataset of ["reservations", "seasonal"]) {
    for (const { row, rowNumber } of data[dataset]) {
      const [, camper, site, start, end, total, deposit] = row;
      if (!sets.campers.has(key(camper)))
        issue(dataset, rowNumber, "Camper reference missing from source.");
      if (!sets.sites.has(key(site)))
        issue(dataset, rowNumber, "Site reference missing from source.");
      if (!date(start) || !date(end) || start >= end) {
        issue(dataset, rowNumber, "Invalid or reversed date range.");
      } else {
        const list = spans.get(key(site)) ?? [];
        list.push({ start, end, dataset, rowNumber });
        spans.set(key(site), list);
      }
      const amount = cents(total);
      const paid = cents(deposit);
      if (amount === null || paid === null || paid > amount) {
        issue(
          dataset,
          rowNumber,
          "Invalid CAD amount or deposit exceeds total.",
        );
      } else {
        totalCents += amount;
        depositCents += paid;
        validFinancialRows += 1;
      }
    }
  }
  for (const list of spans.values()) {
    list.sort((a, b) => a.start.localeCompare(b.start));
    let latestEnd = "";
    for (const item of list) {
      if (item.start < latestEnd)
        issue(
          item.dataset,
          item.rowNumber,
          "Overlapping site occupancy in source.",
        );
      if (item.end > latestEnd) latestEnd = item.end;
    }
  }
  return {
    counts,
    findings,
    totalCents,
    depositCents,
    outstandingCents: totalCents - depositCents,
    validFinancialRows,
    state: findings.length ? "REVIEW_REQUIRED" : "SOURCE_VALIDATED_ONLY",
    persisted: false,
    liveReconciled: false,
  };
}
