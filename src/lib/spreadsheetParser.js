// Thin wrapper around SheetJS (xlsx) for the CRM importer.
// Loaded with a dynamic import so the ~1MB parser never ships in the main bundle —
// it's only fetched when someone actually opens the import wizard.

/**
 * Parse a .csv / .xlsx / .xls File into { headers, rows }.
 * `rows` is an array of arrays (same order as `headers`), all values coerced to strings
 * (dates/numbers included) so the rest of the importer only ever deals with text.
 */
export async function parseSpreadsheetFile(file) {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return { headers: [], rows: [] };
  const sheet = workbook.Sheets[firstSheetName];

  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: "" });
  if (raw.length === 0) return { headers: [], rows: [] };

  const toText = (v) => {
    if (v == null) return "";
    if (v instanceof Date) {
      // Normalize to YYYY-MM-DD so downstream date fields parse reliably regardless of locale.
      const y = v.getFullYear(), m = String(v.getMonth() + 1).padStart(2, "0"), d = String(v.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    return String(v).trim();
  };

  const headers = raw[0].map(h => toText(h));
  const rows = raw.slice(1)
    .map(r => headers.map((_, i) => toText(r[i])))
    .filter(r => r.some(cell => cell !== ""));

  return { headers, rows };
}

/** Trigger a client-side file download for a Blob (CSV template, error report, etc.). */
export function downloadBlob(filename, content, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["﻿" + content], { type: mime }); // BOM so Excel opens UTF-8 correctly
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Build a CSV string from header + row arrays, quoting fields that need it. */
export function toCsv(headers, rows) {
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map(r => r.map(esc).join(",")).join("\n");
}
