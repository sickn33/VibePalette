import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const markup = readFileSync(path.join(__dirname, "..", "popup.html"), "utf8");
const SCREENSHOT = "data:image/png;base64,TkVX";
const NEW_SCREENSHOT = "data:image/png;base64,T0xE";
const PIXEL = [255, 0, 0, 255];
const STRIPES = [
  [221, 37, 45], [230, 114, 30], [235, 208, 34], [146, 206, 54],
  [27, 128, 40], [28, 183, 166], [29, 100, 222], [84, 37, 152],
  [201, 60, 173], [105, 68, 42], [244, 171, 183], [125, 131, 142],
];

const byId = (id) => document.getElementById(id);
const swatches = () => [...document.querySelectorAll(".color-block")];
const colors = () => swatches().map((button) => button.querySelector(".color-hex").textContent);
const toast = () => byId("toast").querySelector(".toast-text").textContent;
const announcement = () => byId("status-announcer").textContent;
const isHidden = (id) => byId(id).classList.contains("hidden");
const radio = (name, value) =>
  document.querySelector(`input[name="${name}"][value="${value}"]`);

let popup;
let image;
let context;
let clipboard;
let storage;
let runtime;
let pendingCapture;
let download;
let objectUrl;
let documentListener;

function press(target, key, options = {}) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}

function shortcut(letter, target = document.body, options = {}) {
  return press(target, letter.toLowerCase(), {
    altKey: true,
    code: `Key${letter}`,
    ...options,
  });
}

function pointer(type, clientX, clientY) {
  image.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }));
}

function reply(response) {
  const callback = pendingCapture.shift();
  expect(callback).toBeTypeOf("function");
  callback(response);
}

function decode({ width = 1440, height = 900, event = "load" } = {}) {
  Object.defineProperties(image, {
    naturalWidth: { value: width, configurable: true },
    naturalHeight: { value: height, configurable: true },
    complete: { value: event === "load", configurable: true },
  });
  image.dispatchEvent(new Event(event));
}

function ready(dimensions) {
  reply({ dataUrl: SCREENSHOT });
  decode(dimensions);
  expect(isHidden("palette-container")).toBe(false);
}

function slide(value, event) {
  const slider = byId("color-count-slider");
  slider.value = String(value);
  slider.dispatchEvent(new Event(event, { bubbles: true }));
}

function expectUnavailable() {
  for (const id of ["copy-palette-button", "share-button", "export-button"]) {
    const button = byId(id);
    expect(button.disabled).toBe(true);
    button.click();
    // Exercise listener guards as well as native disabled-button gating.
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }
  expect(shortcut("C").defaultPrevented).toBe(true);
  expect(shortcut("E").defaultPrevented).toBe(true);
  pointer("click", 210, 45);
  press(image, "Enter");
  expect(clipboard).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
}

beforeEach(async () => {
  const parsed = new DOMParser().parseFromString(markup, "text/html");
  document.body.className = parsed.body.className;
  document.body.replaceChildren(...parsed.body.childNodes);
  documentListener = vi.spyOn(document, "addEventListener");

  pendingCapture = [];
  storage = { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) };
  runtime = {
    lastError: null,
    sendMessage: vi.fn((_message, callback) => pendingCapture.push(callback)),
  };
  vi.stubGlobal("chrome", { runtime, storage: { sync: storage } });

  clipboard = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.create(window.navigator, {
    clipboard: { value: { writeText: clipboard } },
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});

  image = byId("preview-image");
  vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
    left: 10, top: 20, width: 400, height: 225,
  });
  context = {
    drawImage: vi.fn(),
    getImageData: vi.fn((_x, _y, width, height) => {
      const data = new Uint8ClampedArray(width * height * 4);
      if (width === 1 && height === 1) {
        data.set(PIXEL);
      } else {
        const row = new Uint8ClampedArray(width * 4);
        for (let x = 0; x < width; x++) {
          row.set([...STRIPES[Math.floor(x * STRIPES.length / width)], 255], x * 4);
        }
        for (let y = 0; y < height; y++) data.set(row, y * row.length);
      }
      return { data, width, height };
    }),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) => {
    callback(new Blob(["encoded image"], { type }));
  });

  objectUrl = vi.fn().mockReturnValue("blob:https://example.test/palette");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = objectUrl;
    static revokeObjectURL = vi.fn();
  });
  download = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    download(this.download, this.href);
  });

  // Popup state and settings queues belong to one popup lifetime.
  for (const file of ["../settings.js", "../popup.js"]) {
    delete require.cache[require.resolve(file)];
  }
  window.ColorUtils = require("../color-utils.js");
  window.Settings = require("../settings.js");
  window.Export = require("../export.js");
  popup = require("../popup.js");
  await popup.init();
});

afterEach(() => {
  for (const [type, listener] of documentListener.mock.calls) {
    if (type === "keydown") document.removeEventListener(type, listener);
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("capture", () => {
  it("uses a bounded canvas for analysis, a full-size canvas for picking, and renders swatches", () => {
    expect(runtime.sendMessage).toHaveBeenCalledWith(
      { action: "captureScreen" }, expect.any(Function),
    );
    expect(announcement()).toBe("Capturing colors");
    ready({ width: 2880, height: 1800 });
    expect(context.drawImage.mock.calls.slice(0, 2)).toEqual([
      [image, 0, 0], [image, 0, 0, 719, 449],
    ]);
    expect(context.getImageData).toHaveBeenCalledExactlyOnceWith(0, 0, 719, 449);
    expect(context.imageSmoothingEnabled).toBe(false);
    expect(isHidden("loading")).toBe(true);
    expect(isHidden("image-container")).toBe(false);
    expect(isHidden("error-state")).toBe(true);
    expect(swatches()).toHaveLength(10);
    expect(new Set(colors()).size).toBe(10);
    expect(announcement()).toBe("10 colors ready");
    expect(swatches()[0].querySelector(".color-swatch").style.backgroundColor).toMatch(/^rgb/);
    expect(swatches()[0].getAttribute("aria-label")).toContain(colors()[0]);
    expect(["copy-palette-button", "share-button", "export-button"]
      .map((id) => byId(id).disabled)).toEqual([false, false, false]);
  });

  it("keeps refresh single-flight through decode, then reuses an already decoded screenshot", () => {
    expect(shortcut("R").defaultPrevented).toBe(true);
    byId("recapture-button").click();
    reply({ dataUrl: SCREENSHOT });
    expect(image.src).toBe(SCREENSHOT);
    shortcut("R");
    byId("recapture-button").click();
    expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
    decode();
    expect(isHidden("loading")).toBe(true);

    byId("recapture-button").focus();
    byId("recapture-button").click();
    expect(document.activeElement).toBe(byId("loading"));
    reply({ dataUrl: SCREENSHOT });
    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
    expect(context.getImageData).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(swatches()[0]);
  });

  it("clears stale palette actions on refresh and restores focus after an image error and Retry", () => {
    ready();
    const stale = swatches()[0];
    byId("copy-palette-button").focus();
    shortcut("R");
    expect(document.activeElement).toBe(byId("loading"));
    expect(swatches()).toHaveLength(0);
    expectUnavailable();

    reply({ dataUrl: NEW_SCREENSHOT });
    decode({ event: "error" });
    expect(announcement()).toBe("Error loading screenshot");
    expect(byId("error-state").querySelector(".error-text").textContent)
      .toBe("Error loading screenshot");
    expect(isHidden("error-state")).toBe(false);
    expect(isHidden("image-container")).toBe(true);
    expect(document.activeElement).toBe(byId("retry-button"));
    expectUnavailable();

    byId("retry-button").click();
    ready();
    expect(document.activeElement).toBe(swatches()[0]);
    stale.click();
    expect(clipboard).not.toHaveBeenCalled();
  });

  it("shows a runtime lastError and retries even if the response carries a valid image", () => {
    runtime.lastError = { message: "Capture denied" };
    reply({ dataUrl: SCREENSHOT });
    runtime.lastError = null;
    expect(announcement()).toBe("Cannot capture this page");
    expect(image.getAttribute("src")).toBeNull();
    expectUnavailable();
    byId("retry-button").click();
    ready();
    expect(isHidden("error-state")).toBe(true);
    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a background error", { error: "Capture denied" }],
    ["an absent response", undefined],
    ["a non-PNG response", { dataUrl: "data:image/jpeg;base64,TkVX" }],
  ])("rejects %s", (_label, response) => {
    reply(response);
    expect(announcement()).toBe("Cannot capture this page");
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("recovers when the runtime call throws synchronously", () => {
    ready();
    runtime.sendMessage.mockImplementationOnce(() => { throw new Error("Disconnected"); });
    shortcut("R");
    expect(announcement()).toBe("Cannot capture this page");
    byId("retry-button").click();
    ready();
  });

  it.each(["zero image dimensions", "an empty palette"])("reports extraction failure for %s", (failure) => {
    reply({ dataUrl: SCREENSHOT });
    if (failure === "zero image dimensions") {
      decode({ width: 0 });
    } else {
      context.getImageData.mockReturnValueOnce({
        width: 720, height: 450, data: new Uint8ClampedArray(720 * 450 * 4),
      });
      decode();
    }
    expect(announcement()).toBe("Error extracting colors");
    expect(swatches()).toHaveLength(0);
    expectUnavailable();
  });
});

describe("copy, share, and export", () => {
  it("gates actions on startup and supports click and Alt+C once ready", async () => {
    expectUnavailable();
    ready();
    byId("copy-palette-button").click();
    expect(clipboard).toHaveBeenLastCalledWith(colors().join("\n"));
    await vi.waitFor(() => expect(toast()).toBe("10 colors copied!"));
    clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
    expect(shortcut("C").defaultPrevented).toBe(true);
    expect(clipboard).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(toast()).toBe("Could not copy palette"));
  });

  it("updates swatch labels and copies the selected color format with failure feedback", async () => {
    ready();
    const first = swatches()[0];
    byId("settings-button").click();
    radio("color-format", "oklch").click();
    byId("settings-close").click();
    const value = colors()[0];
    expect(value).toMatch(/^oklch\(/);
    expect(swatches()[0]).toBe(first);
    expect(first.getAttribute("aria-label")).toContain(value);
    expect(first.title).toBe(`Click to copy ${value}`);
    first.click();
    expect(clipboard).toHaveBeenLastCalledWith(value);
    await vi.waitFor(() => expect(toast()).toBe(`${value} copied!`));
    clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
    first.click();
    await vi.waitFor(() => expect(toast()).toBe("Could not copy color"));
  });

  it("copies a Coolors URL and reports clipboard rejection", async () => {
    ready();
    const url = `https://coolors.co/${colors().map((color) => color.slice(1)).join("-")}`;
    byId("share-button").click();
    expect(clipboard).toHaveBeenLastCalledWith(url);
    await vi.waitFor(() => expect(toast()).toBe("Palette URL copied!"));
    clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
    byId("share-button").click();
    await vi.waitFor(() => expect(toast()).toBe("Could not copy palette URL"));
  });

  it.each([
    ["css", /\.css$/, "text/css", "CSS copied & downloaded!"],
    ["json", /\.json$/, "application/json", "JSON exported!"],
    ["tailwind", /\.tailwind\.css$/, "text/css", "Tailwind CSS copied & downloaded!"],
    ["dtcg", /\.tokens\.json$/, "application/json", "Design tokens exported!"],
    ["png", /\.png$/, "image/png", "Collection Exported!"],
  ])("exports %s from the actual settings and action controls", async (format, suffix, mime, feedback) => {
    ready();
    byId("settings-button").click();
    radio("export-format", "json").click();
    radio("export-format", format).click();
    expect(byId("image-export-options").hidden).toBe(format !== "png");
    if (format === "png") byId("show-hex-in-export").click();
    byId("settings-close").click();

    if (format === "css") expect(shortcut("E").defaultPrevented).toBe(true);
    else byId("export-button").click();

    await vi.waitFor(() => expect(toast()).toBe(feedback));
    expect(download).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(suffix), "blob:https://example.test/palette",
    );
    const [blob] = objectUrl.mock.calls[0];
    expect(blob.type).toBe(mime);
    if (format === "png") {
      expect(blob.size).toBeGreaterThan(0);
      expect(context.fillText).toHaveBeenCalledWith("A VibePalette Collection",
        expect.any(Number), expect.any(Number), expect.any(Number));
      expect(context.fillText.mock.calls.map(([label]) => label)).not.toContain(colors()[0]);
    } else {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
      const first = colors()[0];
      if (format === "css") expect(data).toContain(`--palette-1: ${first};`);
      if (format === "tailwind") expect(data).toContain(`@theme {\n  --color-palette-1: ${first};`);
      if (format === "json") expect(JSON.parse(data).colors[0].hex).toBe(first);
      if (format === "dtcg") expect(JSON.parse(data)["palette-1"].$value.hex).toBe(first);
    }
  });

  it("downloads CSS even if the clipboard is denied", async () => {
    ready();
    byId("settings-button").click();
    radio("export-format", "css").click();
    byId("settings-close").click();
    clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
    byId("export-button").click();
    await vi.waitFor(() => expect(toast()).toBe("CSS exported!"));
    expect(download).toHaveBeenCalledOnce();
  });

  it("reports a PNG encoding failure without downloading", async () => {
    ready();
    HTMLCanvasElement.prototype.toBlob.mockImplementationOnce((callback) => callback(null));
    byId("export-button").click();
    await vi.waitFor(() => expect(toast()).toBe("Could not export palette"));
    expect(download).not.toHaveBeenCalled();
  });
});

describe("settings", () => {
  it("reselects cached candidates while dragging and only saves on change", async () => {
    slide(5, "input");
    expect(byId("color-count-value").textContent).toBe("5");
    expect(swatches()).toHaveLength(0);
    ready();
    const low = colors();
    expect(low).toHaveLength(5);

    byId("settings-button").click();
    slide(10, "input");
    const high = colors();
    expect(high).toHaveLength(10);
    expect(high).toEqual(expect.arrayContaining(low));
    slide(5, "input");
    expect(colors()).toEqual(low);
    slide(10, "input");
    expect(colors()).toEqual(high);
    expect(context.getImageData).toHaveBeenCalledTimes(1);
    expect(runtime.sendMessage).toHaveBeenCalledOnce();
    expect(storage.set).not.toHaveBeenCalled();
    slide(7, "input");
    slide(7, "change");
    await vi.waitFor(() => expect(storage.set).toHaveBeenCalledExactlyOnceWith({
      vibepaletteSettings: expect.objectContaining({ colorCount: 7 }),
    }));
  });

  it("reports save failure in the open dialog, toasts when closed, and clears status after recovery", async () => {
    storage.set.mockRejectedValueOnce(new Error("Storage unavailable"));
    byId("settings-button").click();
    slide(5, "change");
    const status = byId("settings-save-status");
    await vi.waitFor(() => expect(status.textContent).toBe("Could not save settings."));
    expect(byId("toast").classList.contains("show")).toBe(false);

    storage.set.mockRejectedValueOnce(new Error("Storage unavailable"));
    slide(6, "change");
    byId("settings-close").click();
    await vi.waitFor(() => expect(toast()).toBe("Could not save settings."));
    byId("settings-button").click();
    slide(7, "change");
    await vi.waitFor(() => expect(status.textContent).toBe(""));
  });

  it("updates and persists light, dark, and Auto themes", async () => {
    byId("settings-button").click();
    for (const theme of ["light", "dark", "system"]) {
      radio("theme", theme).click();
      expect(radio("theme", theme).checked).toBe(true);
      expect(document.body.classList.contains("theme-light")).toBe(theme === "light");
      expect(document.body.classList.contains("theme-dark")).toBe(theme === "dark");
      await vi.waitFor(() => expect(storage.set).toHaveBeenLastCalledWith({
        vibepaletteSettings: expect.objectContaining({ theme }),
      }));
    }
    expect(storage.set).toHaveBeenCalledTimes(3);
  });

  it("handles button, Escape, cancel event, backdrop and shortcut dismissal with focus restoration", () => {
    const dialog = byId("settings-overlay");
    const trigger = byId("settings-button");
    const close = byId("settings-close");
    const showModal = vi.fn(() => dialog.setAttribute("open", ""));
    const closeModal = vi.fn(() => dialog.removeAttribute("open"));
    Object.assign(dialog, { showModal, close: closeModal });

    const cancel = new Event("cancel", { cancelable: true });
    const dismissals = [
      () => close.click(),
      () => expect(press(close, "Escape").defaultPrevented).toBe(true),
      () => { dialog.dispatchEvent(cancel); expect(cancel.defaultPrevented).toBe(true); },
      () => dialog.click(),
      () => shortcut("S", close),
    ];
    trigger.focus();
    for (const dismiss of dismissals) {
      trigger.click();
      trigger.click(); // Reopening retains the original focus return target.
      expect(dialog.open).toBe(true);
      expect(dialog.hidden).toBe(false);
      expect(document.activeElement).toBe(close);
      dialog.querySelector(".settings-panel").click();
      expect(dialog.open).toBe(true);
      dismiss();
      expect(dialog.open).toBe(false);
      expect(dialog.hidden).toBe(true);
      expect(document.activeElement).toBe(trigger);
    }
    expect(showModal).toHaveBeenCalledTimes(dismissals.length);
    expect(closeModal).toHaveBeenCalledTimes(dismissals.length);
  });

  it("wraps keyboard focus to the selected theme radio and ignores action shortcuts in settings", () => {
    const close = byId("settings-close");
    const auto = radio("theme", "system");
    ready();
    swatches()[0].focus();
    shortcut("S", document.activeElement);
    expect(document.activeElement).toBe(close);
    expect(press(close, "Tab", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(auto);
    expect(press(auto, "Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    expect(press(close, "Tab").defaultPrevented).toBe(false);
    shortcut("R", close);
    shortcut("C", close);
    shortcut("E", close);
    expect(runtime.sendMessage).toHaveBeenCalledOnce();
    expect(clipboard).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    press(close, "Escape");
    expect(document.activeElement).toBe(swatches()[0]);
  });

  it("leaves unmodified, browser-modified, and editing-field shortcuts alone", () => {
    for (const [target, options] of [
      [document.body, { altKey: false }],
      [document.body, { ctrlKey: true }],
      [document.body, { metaKey: true }],
      [byId("color-count-slider"), {}],
      [document.createElement("textarea"), {}],
      [document.createElement("select"), {}],
    ]) {
      if (!target.isConnected) document.body.append(target);
      expect(shortcut("R", target, options).defaultPrevented).toBe(false);
    }
    expect(shortcut("X").defaultPrevented).toBe(false);
    expect(press(document.body, "Escape").defaultPrevented).toBe(false);
    expect(runtime.sendMessage).toHaveBeenCalledOnce();
  });
});

describe("preview color picker", () => {
  it("leaves mouse movement idle and maps clicks to full-resolution pixels", async () => {
    ready();
    const cursor = byId("eyedropper-cursor");
    expect(cursor.hidden).toBe(true);
    expect(image.style.cursor).toBe("crosshair");
    pointer("mousemove", 210, 20);
    expect(context.getImageData).toHaveBeenCalledTimes(1);
    expect(clipboard).not.toHaveBeenCalled();

    pointer("click", 210, 20);
    expect(context.getImageData).toHaveBeenLastCalledWith(720, 45, 1, 1);
    expect(cursor.hidden).toBe(false);
    expect(cursor.style.left).toBe("50%");
    expect(cursor.style.top).toBe("0%");
    expect(clipboard).toHaveBeenLastCalledWith("#FF0000");
    await vi.waitFor(() => expect(toast()).toMatch(/#FF0000 copied!/));

    pointer("click", 410, 245);
    expect(context.getImageData).toHaveBeenLastCalledWith(1439, 855, 1, 1);
    shortcut("R", image);
    expect(cursor.hidden).toBe(true);
    reply({ dataUrl: SCREENSHOT });
    press(image, "ArrowRight");
    expect(cursor.style.left).toBe("52%");
    expect(cursor.style.top).toBe("50%");
  });

  it("moves by arrow and Shift+arrow, announces the sample, and copies on Enter or Space", async () => {
    ready();
    image.focus();
    const cursor = byId("eyedropper-cursor");
    expect(press(image, "a").defaultPrevented).toBe(false);
    expect(press(image, "ArrowRight").defaultPrevented).toBe(true);
    expect(cursor.style.left).toBe("52%");
    press(image, "ArrowLeft");
    expect(cursor.style.left).toBe("50%");
    press(image, "ArrowUp", { shiftKey: true });
    expect(cursor.style.top).toBe("40%");
    press(image, "ArrowDown", { shiftKey: true });
    expect(cursor.style.top).toBe("50%");
    expect(announcement()).toMatch(/, #FF0000$/);
    expect(clipboard).not.toHaveBeenCalled();

    expect(press(image, "Enter").defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(toast()).toMatch(/#FF0000 copied!/));
    clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
    expect(press(image, " ").defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(toast()).toBe("Could not copy color"));
    expect(clipboard.mock.calls).toEqual([["#FF0000"], ["#FF0000"]]);
  });

  it("ignores incomplete, out-of-bounds, and letterboxed samples", () => {
    ready();
    Object.defineProperty(image, "complete", { configurable: true, value: false });
    pointer("click", 210, 20);
    Object.defineProperty(image, "complete", { configurable: true, value: true });
    pointer("click", 0, 20);
    image.style.objectFit = "contain";
    pointer("click", 10, 20);
    image.getBoundingClientRect.mockReturnValue({ left: 10, top: 20, width: 0, height: 0 });
    pointer("click", 10, 20);
    expect(context.getImageData).toHaveBeenCalledTimes(1);
    expect(clipboard).not.toHaveBeenCalled();
  });

  it("announces keyboard sampling errors and shows pointer sampling errors", () => {
    ready();
    context.getImageData
      .mockImplementationOnce(() => { throw new Error("Sampling blocked"); })
      .mockImplementationOnce(() => { throw new Error("Sampling blocked"); });
    press(image, "ArrowRight");
    expect(announcement()).toBe("Could not sample this pixel");
    pointer("click", 210, 20);
    expect(toast()).toBe("Could not sample this pixel");
    expect(clipboard).not.toHaveBeenCalled();
  });
});

it("keeps a newer toast visible for its full duration", () => {
  vi.useFakeTimers();
  popup.showToast();
  expect(toast()).toBe("Palette Updated");
  vi.advanceTimersByTime(1500);
  popup.showToast("newer");
  vi.advanceTimersByTime(600);
  expect(byId("toast").classList.contains("show")).toBe(true);
  expect(toast()).toBe("newer");
  vi.advanceTimersByTime(1400);
  expect(byId("toast").classList.contains("show")).toBe(false);
});
