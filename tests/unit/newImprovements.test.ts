// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { apaCitation, buildCodebook } from "../../src/output/codebook";
import { buildStata } from "../../src/output/analysis";
import { buildHtmlDocument } from "../../src/output/document";
import { buildCsvTemplate, buildTestData } from "../../src/output/testdata";
import { buildZip } from "../../src/output/zip";
import { mountApp } from "../../src/ui/app";
import { createStore, initialState, loadCatalogText, openInfo, setView } from "../../src/ui/state";
import { clone, example040, fixture030, fixture040 } from "./helpers";

const allOf = (c: { items: Array<{ id: string }> }) => new Set(c.items.map((i) => i.id));

describe("bugfixes and new outputs", () => {
  it("HTML print view falls back to list when a matrix section contains an item with a condition or instruction", () => {
    const c = clone(example040());
    c.catalog.status = "released";
    // Find a matrix section in example040 and attach an instruction to one of its items
    const matrixSec = c.questionnaire.sections.find((s: any) => s.layout === "matrix");
    expect(matrixSec).toBeDefined();
    const firstId = matrixSec!.itemRefs[0]!;
    const item = c.items.find((i: any) => i.id === firstId)!;
    item.instruction = { en: "Think carefully", "de-CH": "Bitte genau überlegen" };

    const res = buildHtmlDocument(c, allOf(c), { language: "de-CH", mode: "native" });
    expect(res.ok).toBe(true);
    // Must not swallow the instruction inside a matrix table
    expect(res.content).toContain("Bitte genau überlegen");
    expect(res.content).not.toContain('<table class="matrix">');
  });

  it("SPSS export notes omitted MISSING VALUES when >3 or non-numeric", () => {
    const c = clone(example040());
    c.catalog.status = "released";
    const os = c.optionSets[0]!;
    // Add 4 missing options with non-numeric code to trigger the note
    os.options.push({ code: "refused", label: { en: "Refused", "de-CH": "Verweigert" }, role: "missing", missingReason: "refused" });
    const res = buildStata(c, allOf(c), { language: "de-CH", mode: "native" });
    expect(res.ok).toBe(true);
    expect(res.content).toContain("capture label variable");
    expect(res.content).toContain("Wertelabels nicht gesetzt");
  });

  it("CSV template and synthetic test data generate valid UTF-8 BOM CSVs", () => {
    const c = clone(example040());
    c.catalog.status = "released";
    const tpl = buildCsvTemplate(c, allOf(c), { language: "de-CH", mode: "native" });
    expect(tpl.ok).toBe(true);
    expect(tpl.content!.startsWith("\uFEFF")).toBe(true);
    const linesTpl = tpl.content!.trim().split("\r\n");
    expect(linesTpl.length).toBe(1);

    const td = buildTestData(c, allOf(c), { language: "de-CH", mode: "native" });
    expect(td.ok).toBe(true);
    const linesTd = td.content!.trim().split("\r\n");
    expect(linesTd.length).toBe(6); // header + 5 synthetic rows
    expect(linesTd[0]).toBe(linesTpl[0]);
  });

  it("ZIP writer allows filenames with '..' inside a name while blocking '..' path segments", () => {
    const okBytes = buildZip([{ name: "a..b.txt", data: "hello" }], new Date(Date.UTC(2026, 10, 8, 12, 0, 0)));
    expect(okBytes.length).toBeGreaterThan(0);
    expect(() => buildZip([{ name: "../secret.txt", data: "x" }])).toThrow();
    expect(() => buildZip([{ name: "sub/../secret.txt", data: "x" }])).toThrow();
  });
});

describe("UI improvements", () => {
  it("shows migration offer even when another catalog is already loaded", () => {
    const root = document.createElement("div");
    const store = createStore(initialState());
    const unmount = mountApp(root, store, { confirm: () => true });

    // Load 0.4.0 catalog first
    loadCatalogText(store, JSON.stringify(example040()), "cat040.json");
    expect(store.get().loaded).toBeDefined();

    // Now try loading a 0.3.0 catalog -> migration offer must appear in the DOM
    loadCatalogText(store, JSON.stringify(fixture030("10_Katalog_Klein_Gemischt.json")), "cat030.json");
    expect(store.get().pendingMigration).toBeDefined();
    expect(root.querySelector(".migration")).not.toBeNull();
    unmount();
  });

  it("info dialog displays overlapping scales (T19)", () => {
    const c = clone(fixture040("20_Katalog_Vollstaendige_Skalen.json"));
    // Ensure two scales share an item
    const s0 = c.scales.find((s: any) => s.itemRefs.length > 0)!;
    c.scales.push({
      ...clone(s0),
      id: "scale_overlap_test",
      title: { en: "Overlap Scale" },
      itemRefs: [s0.itemRefs[0]!],
    });
    const root = document.createElement("div");
    const store = createStore(initialState());
    const unmount = mountApp(root, store, { confirm: () => true });
    loadCatalogText(store, JSON.stringify(c), "overlap.json");
    openInfo(store, { kind: "scale", id: s0.id });
    expect(root.textContent).toContain("Overlap Scale");
    unmount();
  });

  it("interactive preview try-out mode enables controls and evaluates visibleWhen live", () => {
    const root = document.createElement("div");
    const store = createStore(initialState());
    const unmount = mountApp(root, store, { confirm: () => true });
    loadCatalogText(store, JSON.stringify(example040()), "cat.json");
    setView(store, "preview");

    // By default disabled
    const toggle = root.querySelector("#preview-try-toggle") as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    // Turn on try-out mode
    toggle.click();
    expect(store.get().previewInteractive).toBe(true);
    const inputs = Array.from(root.querySelectorAll(".pv-question input")) as HTMLInputElement[];
    expect(inputs.some((i) => !i.disabled)).toBe(true);
    unmount();
  });

  it("opens and closes built-in quick help dialog via button and Escape (B10)", () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const store = createStore(initialState());
    const unmount = mountApp(root, store, { confirm: () => true });

    const btn = root.querySelector("#help-btn") as HTMLButtonElement;
    expect(btn).not.toBeNull();
    btn.click();
    expect(store.get().helpOpen).toBe(true);
    expect(root.querySelector("#help-modal")).not.toBeNull();
    expect(root.querySelector("#help-title")?.textContent).toContain("Kurzanleitung");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(store.get().helpOpen).toBe(false);
    expect(root.querySelector("#help-modal")).toBeNull();
    unmount();
    root.remove();
  });

  it("formats codebook sources as standardized APA citations (C4)", () => {
    const line = apaCitation({
      id: "src_1",
      type: "article",
      title: "Perceived Stress Scale",
      authors: ["Cohen, S.", "Kamarck, T."],
      year: 1983,
      doi: "10.2307/2136404",
    });
    expect(line).toBe("Cohen, S., & Kamarck, T. (1983). *Perceived Stress Scale* [article]. https://doi.org/10.2307/2136404");

    const c = clone(example040());
    const cb = buildCodebook(c, allOf(c), { language: "de-CH" });
    expect(cb.markdown).toContain("## Quellen");
  });
});
