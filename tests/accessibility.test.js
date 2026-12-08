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
    expect(dialog.tagName).toBe("DIALOG");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.hidden).toBe(true);
    expect(dialog.open).toBe(false);
    expect(doc.getElementById(dialog.getAttribute("aria-labelledby")).textContent.trim())
      .toBe("Settings");
    expect(dialog.querySelector("[autofocus]").id).toBe("settings-close");
    expect(dialog.querySelector("#settings-save-status").getAttribute("role")).toBe("status");

    for (const id of ["status-announcer", "toast"]) {
      const status = doc.getElementById(id);
      expect(status.getAttribute("role")).toBe("status");
      expect(status.getAttribute("aria-live")).toBe("polite");
      expect(status.getAttribute("aria-atomic")).toBe("true");
      expect(status.hidden || status.classList.contains("hidden")).toBe(false);
    }
    const loading = doc.getElementById("loading");
    expect(loading.getAttribute("role")).toBe("status");
    expect(loading.tabIndex).toBe(-1);
    expect(loading.querySelector(".spinner").getAttribute("aria-hidden")).toBe("true");
    const error = doc.getElementById("error-state");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.querySelector("#retry-button").tabIndex).toBe(0);
  });

  it("makes the preview picker focusable and describes keyboard and pointer input", () => {
    const doc = popupDocument();
    const preview = doc.getElementById("preview-image");
    expect(preview.getAttribute("role")).toBe("button");
    expect(preview.tabIndex).toBe(0);
    expect(preview.getAttribute("aria-label")).toContain("color picker");
    expect(preview.getAttribute("aria-keyshortcuts").split(/\s+/)).toEqual(["Enter", "Space"]);
    const help = doc.getElementById(preview.getAttribute("aria-describedby"));
    expect(help.textContent).toMatch(/click a point/i);
    expect(help.textContent).toMatch(/arrow\s+keys/i);
    expect(help.textContent).toMatch(/press Enter/i);
    expect(doc.getElementById("eyedropper-cursor").hidden).toBe(true);
  });

  it("documents modifier-based shortcuts and responsive motion-safe CSS", () => {
    const doc = popupDocument();
    expect([...doc.querySelectorAll(".shortcut")].map((item) => item.textContent.trim()))
      .toEqual(["Alt+R Capture", "Alt+C Copy", "Alt+E Export", "Alt+S Settings"]);
    expect(css).toContain("--popup-width: min(400px, 100vw)");
    expect(css).toContain("@media (max-width: 360px)");
    expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(css).toContain("grid-template-columns: repeat(3, minmax(0, 1fr))");
    expect(css).toContain("overflow-x: auto");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
