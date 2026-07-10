import { beforeEach, describe, expect, it, vi } from "vitest";

const Settings = require("../settings.js");

describe("Settings", () => {
  beforeEach(() => {
    Object.assign(Settings.SETTINGS, Settings.DEFAULT_SETTINGS);
    globalThis.chrome = {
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
    };
  });

  it("clamps saved color count to the supported integer range", () => {
    Settings.SETTINGS.colorCount = 15;
    Settings.clampSettings();
    expect(Settings.SETTINGS.colorCount).toBe(10);

    Settings.SETTINGS.colorCount = 2;
    Settings.clampSettings();
    expect(Settings.SETTINGS.colorCount).toBe(5);

    Settings.SETTINGS.colorCount = 7.6;
    Settings.clampSettings();
    expect(Settings.SETTINGS.colorCount).toBe(8);
  });

  it("rejects corrupted persisted enums and values", async () => {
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

    expect(Settings.SETTINGS).toEqual(Settings.DEFAULT_SETTINGS);
    expect(() =>
      Settings.applySettingsToUI({ colorCountSlider: null }),
    ).not.toThrow();
  });

  it("sanitizes malformed and oversized palette history", async () => {
    chrome.storage.local.get.mockResolvedValue({
      vibepaletteHistory: [
        { timestamp: 4, colors: [[300, -2, 10.4], ["bad", 2, 3]] },
        null,
        ...Array.from({ length: 8 }, (_, index) => ({
          timestamp: index,
          colors: [[index, index, index]],
        })),
      ],
    });

    await Settings.loadPaletteHistory();

    expect(Settings.getPaletteHistory()).toHaveLength(5);
    expect(Settings.getPaletteHistory()[0]).toEqual({
      timestamp: 4,
      colors: [[255, 0, 10]],
    });
  });

  it("serializes concurrent history saves without losing an entry", async () => {
    await Settings.loadPaletteHistory();

    await Promise.all([
      Settings.savePaletteToHistory([[255, 0, 0]]),
      Settings.savePaletteToHistory([[0, 0, 255]]),
    ]);

    expect(Settings.getPaletteHistory().map((entry) => entry.colors[0])).toEqual([
      [0, 0, 255],
      [255, 0, 0],
    ]);
    expect(chrome.storage.local.set).toHaveBeenCalledTimes(2);
  });
});
