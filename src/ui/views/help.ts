/**
 * Built-in quick help dialog (IDEEN.md B10), summarizing docs/BENUTZERHANDBUCH.md directly inside the
 * single-file app. Accessible via keyboard (Escape closes, Tab trapped inside, focus returns to trigger).
 */

import { h } from "../dom";
import { t, TextKey } from "../i18n";
import { closeHelp, Store } from "../state";
import type { AppState } from "../state";

const SECTIONS: Array<{ h: TextKey; p: TextKey }> = [
  { h: "help.s1.h", p: "help.s1.p" },
  { h: "help.s2.h", p: "help.s2.p" },
  { h: "help.s3.h", p: "help.s3.p" },
  { h: "help.s4.h", p: "help.s4.p" },
  { h: "help.s5.h", p: "help.s5.p" },
  { h: "help.s6.h", p: "help.s6.p" },
];

export function renderHelpDialog(s: AppState, store: Store): HTMLElement | null {
  if (!s.helpOpen) return null;
  return h(
    "div",
    {
      class: "modal-backdrop",
      on: {
        click: (ev) => {
          if (ev.target === ev.currentTarget) closeHelp(store);
        },
      },
    },
    h(
      "div",
      { class: "modal", id: "help-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "help-title" },
      h(
        "div",
        { class: "modal-head" },
        h("h2", { id: "help-title" }, t("help.title")),
        h("button", { type: "button", class: "btn", id: "help-close", "data-focus": "help-close", on: { click: () => closeHelp(store) } }, t("info.close")),
      ),
      h(
        "div",
        { class: "modal-body" },
        h("p", { class: "muted" }, t("help.intro")),
        ...SECTIONS.map((sec) => h("section", { class: "info-section" }, h("h3", null, t(sec.h)), h("p", null, t(sec.p)))),
      ),
    ),
  );
}
