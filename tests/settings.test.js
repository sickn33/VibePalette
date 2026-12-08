import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const Settings = require("../settings.js");
const popupHtml = readFileSync(join(__dirname, "..", "popup.html"), "utf8");
const { SETTINGS, DEFAULT_SETTINGS } = Settings;
const fullPalette = Array.from({ length: 10 }, (_, index) => [index, 20, 30]);

describe("Settings", () => {
  beforeEach(async () => {
    vi.stubGlobal("chrome", {
      storage: {
        sync: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    });
    await Settings.loadSettings();
    await Settings.loadPaletteHistory();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    document.body.className = "";
  });

  it("exposes settings in both classic-script and CommonJS environments", () => {
    const filename = require.resolve("../settings.js");
    const source = readFileSync(filename, "utf8");
    const browser = { window: {} };
    const commonJs = { module: { exports: {} } };

    runInNewContext(source, browser, { filename });
    runInNewContext(source, commonJs, { filename });

    expect(browser.window.Settings.SETTINGS).toEqual(DEFAULT_SETTINGS);
    expect(browser.window.Settings.getPaletteHistory()).toEqual([]);
    expect(commonJs.module.exports.DEFAULT_SETTINGS).toEqual(DEFAULT_SETTINGS);
  });

  it("uses the documented defaults when storage has no preferences", async () => {
    chrome.storage.sync.get.mockResolvedValue(undefined);
    await Settings.loadSettings();

    expect(chrome.storage.sync.get).toHaveBeenLastCalledWith(["vibepaletteSettings"]);
    expect(SETTINGS).toEqual({
      colorCount: 10,
      colorFormat: "hex",
      exportFormat: "png",
      showHexInExport: true,
      theme: "system",
    });
  });

  it.each([
    ["hex", "png", "system"],
    ["rgb", "css", "light"],
    ["hsl", "json", "dark"],
    ["oklch", "tailwind", "system"],
    ["hex", "dtcg", "light"],
  ])("hydrates and applies %s, %s and %s", async (colorFormat, exportFormat, theme) => {
    const preferences = { colorCount: 8, colorFormat, exportFormat, showHexInExport: false, theme };
    chrome.storage.sync.get.mockResolvedValue({ vibepaletteSettings: preferences });
    const markup = new DOMParser().parseFromString(popupHtml, "text/html");
    document.body.append(markup.querySelector(".settings-content"));
    const DOM = {
      colorCountSlider: document.getElementById("color-count-slider"),
      colorCountValue: document.getElementById("color-count-value"),
      showHexInExport: document.getElementById("show-hex-in-export"),
    };

    await Settings.loadSettings();
    Settings.applySettingsToUI(DOM);

    expect(SETTINGS).toEqual(preferences);
    expect(DOM.colorCountSlider.value).toBe("8");
    expect(DOM.colorCountValue.textContent).toBe("8");
    expect(DOM.showHexInExport.checked).toBe(false);
    expect(document.querySelector('input[name="color-format"]:checked').value).toBe(colorFormat);
    expect(document.querySelector('input[name="export-format"]:checked').value).toBe(exportFormat);
    expect(document.querySelector('input[name="theme"]:checked').value).toBe(theme);
    expect(document.getElementById("image-export-options").hidden).toBe(exportFormat !== "png");
  });

  it("sanitizes corrupt preferences and tolerates missing controls", async () => {
    chrome.storage.sync.get.mockResolvedValue({
      vibepaletteSettings: {
        colorCount: "not-a-number",
        colorFormat: '"] broken selector',
        exportFormat: "exe",
        showHexInExport: "yes",
        theme: "neon",
      },
    });

    await Settings.loadSettings();

    expect(SETTINGS).toEqual(DEFAULT_SETTINGS);
    expect(Settings.normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(Settings.normalizeSettings("bad")).toEqual(DEFAULT_SETTINGS);
    expect(() => Settings.applySettingsToUI({})).not.toThrow();
  });

  it.each([[15, 10], [2, 5], ["7.6", 8]])("clamps count %s to %d", (input, expected) => {
    SETTINGS.colorCount = input;
    Settings.clampSettings();
    expect(SETTINGS.colorCount).toBe(expected);
  });

  it("writes ordered settings snapshots and skips identical writes", async () => {
    const { set } = chrome.storage.sync;
    SETTINGS.colorCount = 2;
    const firstSave = Settings.saveSettings();
    SETTINGS.colorCount = 7.6;
    const secondSave = Settings.saveSettings();
    const duplicateSave = Settings.saveSettings();

    await expect(Promise.all([firstSave, secondSave, duplicateSave]))
      .resolves.toEqual([true, true, true]);
    expect(set.mock.calls).toEqual([
      [{ vibepaletteSettings: { ...DEFAULT_SETTINGS, colorCount: 5 } }],
      [{ vibepaletteSettings: { ...DEFAULT_SETTINGS, colorCount: 8 } }],
    ]);
  });

  it("warns on rejected settings reads and writes and permits a retry", async () => {
    const logger = { warn: vi.fn() };
    const error = new Error("sync unavailable");
    chrome.storage.sync.get.mockRejectedValueOnce(error);
    chrome.storage.sync.set.mockRejectedValueOnce(error);
    SETTINGS.theme = "dark";

    await Settings.loadSettings(logger);
    expect(SETTINGS).toEqual(DEFAULT_SETTINGS);
    expect(logger.warn).toHaveBeenCalledWith(
      "Could not load settings - using defaults:", error,
    );

    SETTINGS.theme = "light";
    await expect(Settings.saveSettings(logger)).resolves.toBe(false);
    expect(logger.warn).toHaveBeenCalledWith("Could not save settings:", error);
    await expect(Settings.saveSettings(logger)).resolves.toBe(true);
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(2);
  });

  it("falls back silently without storage or a warning method", async () => {
    delete chrome.storage;
    const logger = {};
    SETTINGS.theme = "dark";

    await Settings.loadSettings(logger);
    expect(SETTINGS).toEqual(DEFAULT_SETTINGS);
    await expect(Settings.saveSettings(logger)).resolves.toBe(false);
    await expect(Settings.loadPaletteHistory(logger)).resolves.toBeUndefined();
    await expect(Settings.savePaletteToHistory(fullPalette, logger)).resolves.toBeUndefined();
    expect(Settings.getPaletteHistory()).toEqual([]);
  });

  it("sanitizes malformed history and keeps at most five valid entries", async () => {
    chrome.storage.local.get.mockResolvedValue({
      vibepaletteHistory: [
        null,
        "bad entry",
        { colors: null },
        { colors: [null, [1, 2], ["bad", 2, 3]] },
        { timestamp: "4", colors: [[300, -2, 10.4, 99], ["1", 2, 3]] },
        { timestamp: -1, colors: [[4, 5, 6]] },
        { timestamp: "bad", colors: [[7, 8, 9]] },
        ...Array.from({ length: 6 }, (_, index) => ({
          timestamp: index + 10,
          colors: [[index, index, index]],
        })),
      ],
    });

    await Settings.loadPaletteHistory();

    expect(chrome.storage.local.get).toHaveBeenLastCalledWith(["vibepaletteHistory"]);
    expect(Settings.getPaletteHistory()).toEqual([
      { timestamp: 4, colors: [[255, 0, 10], [1, 2, 3]] },
      { timestamp: 0, colors: [[4, 5, 6]] },
      { timestamp: 0, colors: [[7, 8, 9]] },
      { timestamp: 10, colors: [[0, 0, 0]] },
      { timestamp: 11, colors: [[1, 1, 1]] },
    ]);
  });

  it("round-trips a ten-color palette and clears in-memory history if storage is emptied", async () => {
    const { get, set } = chrome.storage.local;
    await Settings.savePaletteToHistory(fullPalette);
    const entry = { timestamp: expect.any(Number), colors: fullPalette };

    expect(set).toHaveBeenCalledWith({ vibepaletteHistory: [entry] });
    get.mockResolvedValueOnce(set.mock.lastCall[0]).mockResolvedValueOnce(undefined);
    await Settings.loadPaletteHistory();
    expect(Settings.getPaletteHistory()).toEqual([entry]);

    await Settings.loadPaletteHistory();
    expect(Settings.getPaletteHistory()).toEqual([]);
  });

  it("ignores empty, non-array and entirely invalid palettes", async () => {
    for (const palette of [null, [], [null, [1, 2], [Infinity, 2, 3]]]) {
      await Settings.savePaletteToHistory(palette);
    }

    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(Settings.getPaletteHistory()).toEqual([]);
  });

  it("serializes concurrent history saves and evicts the oldest entry", async () => {
    const palettes = Array.from({ length: 6 }, (_, index) => [[index, 0, 0]]);
    await Promise.all(palettes.map((palette) => Settings.savePaletteToHistory(palette)));

    const history = Settings.getPaletteHistory();
    expect(history.map((entry) => entry.colors)).toEqual(palettes.slice(1).reverse());
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(6);
    expect(chrome.storage.local.set).toHaveBeenLastCalledWith({ vibepaletteHistory: history });
  });

  it("preserves history on a failed write and resets it on a failed read", async () => {
    const { get, set } = chrome.storage.local;
    const error = new Error("local unavailable");
    const logger = { warn: vi.fn() };
    await Settings.savePaletteToHistory(fullPalette);
    set.mockRejectedValueOnce(error);

    await Settings.savePaletteToHistory([[255, 0, 0]], logger);
    expect(Settings.getPaletteHistory()).toEqual([
      { timestamp: expect.any(Number), colors: fullPalette },
    ]);
    expect(logger.warn).toHaveBeenCalledWith("Could not save palette history:", error);

    get.mockRejectedValueOnce(error);
    await Settings.loadPaletteHistory(logger);
    expect(Settings.getPaletteHistory()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      "Could not load palette history - using empty history:", error,
    );
  });
});
