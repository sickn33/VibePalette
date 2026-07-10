import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const html = fs.readFileSync(path.join(__dirname, "..", "popup.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");

function popupDocument() {
  return new JSDOM(html).window.document;
}

describe("popup accessibility contract", () => {
  it("gives every control an accessible name", () => {
    const doc = popupDocument();
    for (const control of doc.querySelectorAll("button, input")) {
      const label =
        (control.id
          ? doc.querySelector(`label[for="${control.id}"]`)?.textContent
          : "") || control.closest("label")?.textContent;
      const name =
        control.getAttribute("aria-label") || label || control.textContent;
      expect(name?.trim(), control.outerHTML).toBeTruthy();
    }
  });

  it("groups each radio set with a fieldset and legend", () => {
    const doc = popupDocument();
    for (const radio of doc.querySelectorAll('input[type="radio"]')) {
      const fieldset = radio.closest("fieldset");
      expect(fieldset).not.toBeNull();
      expect(fieldset.querySelector(":scope > legend")?.textContent.trim()).toBeTruthy();
    }
  });

  it("keeps dialog and status semantics explicit", () => {
    const doc = popupDocument();
    const dialog = doc.getElementById("settings-overlay");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.hidden).toBe(true);

    const status = doc.getElementById("status-announcer");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.classList.contains("hidden")).toBe(false);
  });

  it("documents modifier-based shortcuts and responsive motion-safe CSS", () => {
    const doc = popupDocument();
    expect(doc.querySelector(".shortcuts-list").textContent).toContain("Alt");
    expect(css).toContain("--popup-width: min(400px, 100vw)");
    expect(css).toContain("@media (max-width: 360px)");
    expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(css).toContain("grid-template-columns: repeat(3, minmax(0, 1fr))");
    expect(css).toContain("overflow-x: auto");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
