import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock chrome API
global.chrome = {
  storage: {
    sync: {
      get: vi.fn(),
      set: vi.fn(),
    },
    local: {
      get: vi.fn(),
      set: vi.fn(),
    },
  },
  runtime: {
    lastError: null,
    onMessage: { addListener: vi.fn() },
    sendMessage: vi.fn(),
  },
};

// Mock Navigator Clipboard
Object.defineProperty(global.navigator, "clipboard", {
  value: { writeText: vi.fn().mockResolvedValue(true) },
  configurable: true,
});

// Mock Canvas
HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
  drawImage: vi.fn(),
  getImageData: vi.fn().mockReturnValue({
    data: new Uint8ClampedArray([255, 0, 0, 255]),
  }),
  putImageData: vi.fn(),
});

// Mock DOM
document.body.innerHTML = `
  <div id="image-container">
    <img id="preview-image" />
    <span id="eyedropper-cursor" hidden></span>
    <button id="recapture-button"></button>
  </div>
  <div id="palette-container"></div>
  <div id="color-grid"></div>
  <button id="export-button"></button>
  <button id="copy-palette-button"></button>
  <button id="share-button"></button>
  <div id="loading" tabindex="-1"></div>
  <div id="error-state" tabindex="-1"><p class="error-text"></p><p class="error-hint"></p></div>
  <div id="toast"><span class="toast-text"></span></div>
  <div id="status-announcer"></div>
  <button id="settings-button"></button>
  <div id="settings-overlay" class="hidden" hidden></div>
  <button id="settings-close"></button>
  <div id="image-export-options"></div>
  <input id="color-count-slider" />
  <span id="color-count-value"></span>
  <input id="show-hex-in-export" type="checkbox" />
  <input type="radio" name="color-format" value="hex" />
  <input type="radio" name="export-format" value="png" />
  <input type="radio" name="theme" value="system" />
`;

// Helper to load or mock globals
global.ColorUtils = require("../color-utils.js");
global.Settings = require("../settings.js");
global.Export = require("../export.js");
global.copyToClipboard = vi.fn();

const Popup = require("../popup.js");
const { CONFIG, SETTINGS } = Popup;

describe("VibePalette Core", () => {
  it("ColorUtils.rgbToHex should convert correctly", () => {
    expect(global.ColorUtils.rgbToHex(255, 255, 255)).toBe("#FFFFFF");
    expect(global.ColorUtils.rgbToHex(0, 0, 0)).toBe("#000000");
    expect(global.ColorUtils.rgbToHex(255, 0, 0)).toBe("#FF0000");
  });

  it("ColorUtils.getColorFamily should identify families correctly", () => {
    // Red: 0-15, 345-360
    expect(global.ColorUtils.getColorFamily({ h: 0, s: 1, l: 0.5 })).toBe(
      "red",
    );
    expect(global.ColorUtils.getColorFamily({ h: 350, s: 1, l: 0.5 })).toBe(
      "red",
    );

    // Teal: 150-200
    expect(global.ColorUtils.getColorFamily({ h: 180, s: 1, l: 0.5 })).toBe(
      "teal",
    );

    // Neutral: low saturation
    expect(global.ColorUtils.getColorFamily({ h: 180, s: 0.05, l: 0.5 })).toBe(
      "neutral",
    );
  });

  it("maps cover-cropped preview coordinates to the correct source pixel", () => {
    const img = document.getElementById("preview-image");
    Object.defineProperty(img, "naturalWidth", {
      value: 1440,
      configurable: true,
    });
    Object.defineProperty(img, "naturalHeight", {
      value: 900,
      configurable: true,
    });
    img.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 400,
      height: 225,
    });

    expect(Popup.mapPointerToImagePixel(img, 200, 0, "cover")).toEqual({
      x: 720,
      y: 45,
    });
    expect(Popup.mapPointerToImagePixel(img, 400, 225, "cover")).toEqual({
      x: 1439,
      y: 855,
    });
  });

  it("returns focus to the settings trigger after closing the modal", () => {
    const trigger = document.getElementById("settings-button");
    const close = document.getElementById("settings-close");
    trigger.focus();

    Popup.openSettings();
    expect(document.activeElement).toBe(close);
    expect(Popup.isSettingsOpen()).toBe(true);

    Popup.closeSettings();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps a newer toast visible for its full duration", () => {
    vi.useFakeTimers();
    const toast = document.getElementById("toast");

    Popup.showToast("first");
    vi.advanceTimersByTime(1500);
    Popup.showToast("second");
    vi.advanceTimersByTime(600);
    expect(toast.classList.contains("show")).toBe(true);

    vi.advanceTimersByTime(1400);
    expect(toast.classList.contains("show")).toBe(false);
    vi.useRealTimers();
  });

  it("ignores an older capture response that arrives last", () => {
    const callbacks = [];
    chrome.runtime.sendMessage.mockImplementation((message, callback) => {
      callbacks.push(callback);
    });

    Popup.captureScreenshot();
    Popup.captureScreenshot();
    callbacks[1]({ dataUrl: "data:image/png;base64,TkVX" });
    const latest = document.getElementById("preview-image").src;
    callbacks[0]({ dataUrl: "data:image/png;base64,T0xE" });

    expect(document.getElementById("preview-image").src).toBe(latest);
    expect(latest).toContain("TkVX");
  });

  it("initializes modifier shortcuts, keyboard picker, and focus-safe recapture", async () => {
    chrome.runtime.sendMessage.mockReset();
    chrome.storage.sync.get.mockResolvedValue({});
    chrome.storage.local.get.mockResolvedValue({});
    const overlay = document.getElementById("settings-overlay");
    overlay.hidden = true;
    overlay.className = "hidden";

    Popup.init();
    await Promise.resolve();
    await Promise.resolve();
    chrome.runtime.sendMessage.mockClear();

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "r", code: "KeyR", bubbles: true }),
    );
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();

    const shortcut = new KeyboardEvent("keydown", {
      key: "r",
      code: "KeyR",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(shortcut);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledOnce();
    expect(shortcut.defaultPrevented).toBe(true);

    const image = document.getElementById("preview-image");
    image.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        code: "ArrowRight",
        bubbles: true,
      }),
    );
    expect(document.getElementById("eyedropper-cursor").style.left).toBe("52%");

    const recapture = document.getElementById("recapture-button");
    recapture.focus();
    recapture.click();
    expect(document.activeElement).toBe(document.getElementById("loading"));
  });
});
