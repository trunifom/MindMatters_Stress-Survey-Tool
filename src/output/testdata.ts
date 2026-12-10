import { hasErrors } from "../core/diagnostics";
import type { Catalog } from "../core/types";
import { AdapterOptions, openAdapter } from "./adapterBase";
import { buildDocModel, cleanControl, DocItem, DocModel } from "./document";
import type { AdapterResult } from "./mapping";

/**
 * CSV data templates and synthetic test response data (T34, IDEEN A11/F7).
 *
 * - `buildCsvTemplate`: empty CSV with one column per catalog variable (multiple choice expanded as `var_code`
 *   with a mapping note), UTF-8 BOM, RFC 4180 quoting and formula-injection protection.
 * - `buildTestData`: deterministic synthetic rows covering valid options, bounds, missing codes and
 *   conditions so schools and researchers can test analysis scripts (SPSS/R/Stata) before fielding.
 */

const csvCell = (raw: string): string => {
  const s = cleanControl(raw).replace(/\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const variables = (m: DocModel): DocItem[] => m.sections.flatMap((s) => s.items).filter((i) => i.kind !== "note");

function columnsOf(vars: DocItem[]): Array<{ header: string; item: DocItem; optionCode?: string }> {
  const cols: Array<{ header: string; item: DocItem; optionCode?: string }> = [];
  for (const v of vars) {
    if (v.kind === "multipleChoice" && v.options.length > 0) {
      for (const o of v.options) cols.push({ header: `${v.variable}_${o.code}`, item: v, optionCode: o.code });
    } else {
      cols.push({ header: v.variable, item: v });
    }
  }
  return cols;
}

export function buildCsvTemplate(c: Catalog, selection: Parameters<typeof openAdapter>[1], options: AdapterOptions): AdapterResult {
  const ctx = openAdapter(c, selection, options, {
    platform: "csvTemplate",
    ext: "csv",
    mime: "text/csv;charset=utf-8",
    suffix: "_datenvorlage",
    assumptions: [
      "Column headers use catalog variable names (multiple-choice questions expanded as <variable>_<code>).",
      "Survey tools may export different column names or encodings.",
    ],
  });
  if (ctx.early) return ctx.early;
  const m = buildDocModel(ctx);
  const vars = variables(m);
  const cols = columnsOf(vars);
  ctx.mapping.add("columns", "exact", "Header row with catalog variable names (multiple choice expanded per option).");
  ctx.mapping.add("languages", "unsupported", "One language per file.");
  if (hasErrors(ctx.diagnostics)) return ctx.result(false);
  const header = cols.map((col) => csvCell(col.header)).join(",");
  return ctx.result(true, "\uFEFF" + header + "\r\n");
}

function syntheticValue(item: DocItem, rowIdx: number, optionCode?: string): string {
  if (optionCode !== undefined) {
    const idx = item.options.findIndex((o) => o.code === optionCode);
    if (item.options[idx]?.missing) return rowIdx === 3 ? "1" : "0";
    return (rowIdx + idx) % 2 === 0 ? "1" : "0";
  }
  switch (item.kind) {
    case "singleChoice":
    case "ranking": {
      const opts = item.options;
      if (opts.length === 0) return "";
      const regular = opts.filter((o) => !o.missing);
      const missing = opts.filter((o) => o.missing);
      if (rowIdx === 3 && missing.length > 0) return missing[0]!.code;
      const pool = regular.length > 0 ? regular : opts;
      return pool[rowIdx % pool.length]!.code;
    }
    case "integer": {
      const lo = typeof item.minimum === "number" ? item.minimum : 0;
      const hi = typeof item.maximum === "number" ? item.maximum : lo + 10;
      const mid = Math.round((lo + hi) / 2);
      const vals = [lo, mid, hi, lo, mid];
      return String(vals[rowIdx % vals.length]!);
    }
    case "decimal":
    case "slider": {
      const lo = typeof item.minimum === "number" ? item.minimum : 0;
      const hi = typeof item.maximum === "number" ? item.maximum : 100;
      const mid = Number(((lo + hi) / 2).toFixed(2));
      const vals = [lo, mid, hi, lo, mid];
      return String(vals[rowIdx % vals.length]!);
    }
    case "date":
      return ["2026-01-15", "2026-03-20", "2026-06-01", "2026-09-10", "2026-11-08"][rowIdx % 5]!;
    case "shortText":
    case "longText":
      return `Testantwort ${rowIdx + 1}`;
    default:
      return "";
  }
}

export function buildTestData(c: Catalog, selection: Parameters<typeof openAdapter>[1], options: AdapterOptions): AdapterResult {
  const ctx = openAdapter(c, selection, options, {
    platform: "testData",
    ext: "csv",
    mime: "text/csv;charset=utf-8",
    suffix: "_testdaten",
    assumptions: [
      "Synthetic test rows (not real participant data), generated deterministically from valid option codes and bounds.",
      "Multiple-choice questions are written as 0/1 columns (<variable>_<code>).",
    ],
  });
  if (ctx.early) return ctx.early;
  const m = buildDocModel(ctx);
  const vars = variables(m);
  const cols = columnsOf(vars);
  ctx.mapping.add("testData", "exact", "5 deterministic synthetic response rows matching the selected variables and bounds.");
  ctx.mapping.add("languages", "unsupported", "One language per file.");
  if (hasErrors(ctx.diagnostics)) return ctx.result(false);
  const rows: string[] = [cols.map((col) => csvCell(col.header)).join(",")];
  for (let r = 0; r < 5; r++) {
    rows.push(cols.map((col) => csvCell(syntheticValue(col.item, r, col.optionCode))).join(","));
  }
  return ctx.result(true, "\uFEFF" + rows.join("\r\n") + "\r\n");
}
