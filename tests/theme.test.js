import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const { SETTINGS, DEFAULT_SETTINGS, applyTheme } = require("../settings.js");

describe("theme selection", () => {
  afterEach(() => {
    SETTINGS.theme = DEFAULT_SETTINGS.theme;
    document.body.className = "";
    document.head.replaceChildren();
  });

  it("switches between light, dark and Auto while preserving the base class", () => {
    document.body.className = "wes-anderson-mode theme-dark";

    for (const [theme, expectedClass] of [
      ["light", " theme-light"],
      ["dark", " theme-dark"],
      ["system", ""],
    ]) {
      SETTINGS.theme = theme;
      applyTheme();

      expect(document.body.className).toBe(`wes-anderson-mode${expectedClass}`);
    }
  });

  it("uses the OS media query for Auto and provides overrides for light and dark", () => {
    const style = document.createElement("style");
    style.textContent = readFileSync(join(__dirname, "..", "style.css"), "utf8");
    document.head.append(style);
    const rules = Array.from(style.sheet.cssRules);
    const darkQuery = rules.find((rule) => rule.conditionText === "(prefers-color-scheme: dark)");
    const systemDark = Array.from(darkQuery.cssRules).find(
      (rule) => rule.selectorText === ".wes-anderson-mode:not(.theme-light)",
    );
    const forcedDark = rules.find(
      (rule) => rule.selectorText === ".wes-anderson-mode.theme-dark",
    );
    document.body.className = "wes-anderson-mode";

    expect(document.body.matches(systemDark.selectorText)).toBe(true);
    expect(document.body.matches(forcedDark.selectorText)).toBe(false);
    expect(systemDark.style.getPropertyValue("--bg-primary")).toBe(
      forcedDark.style.getPropertyValue("--bg-primary"),
    );

    SETTINGS.theme = "light";
    applyTheme();
    expect(document.body.matches(systemDark.selectorText)).toBe(false);
    expect(document.body.matches(forcedDark.selectorText)).toBe(false);

    SETTINGS.theme = "dark";
    applyTheme();
    expect(document.body.matches(forcedDark.selectorText)).toBe(true);
  });
});
