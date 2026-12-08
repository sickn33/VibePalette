import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const popupSender = { id: "vibepalette", url: "chrome-extension://vibepalette/popup.html" };
const captureMessage = { action: "captureScreen" };
const png = "data:image/png;base64,AA==";

describe("background capture worker", () => {
  let listener;

  beforeEach(() => {
    vi.stubGlobal("chrome", {
      runtime: {
        id: popupSender.id,
        getURL: (file) => `chrome-extension://${popupSender.id}/${file}`,
        onMessage: { addListener: vi.fn() },
      },
      tabs: { captureVisibleTab: vi.fn() },
    });
    delete require.cache[require.resolve("../background.js")];
    require("../background.js");
    [[listener]] = chrome.runtime.onMessage.addListener.mock.calls;
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["missing message", null, popupSender],
    ["unknown action", { action: "other" }, popupSender],
    ["missing sender", captureMessage, undefined],
    ["missing sender ID", captureMessage, {}],
    ["wrong sender ID", captureMessage, { ...popupSender, id: "other-extension" }],
    ["non-popup sender URL", captureMessage, { ...popupSender, url: "https://example.com" }],
  ])("ignores requests with %s", (_, message, sender) => {
    const sendResponse = vi.fn();

    expect(listener(message, sender, sendResponse)).toBeUndefined();
    expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it.each([
    ["explicit window", { ...captureMessage, windowId: 7 }, { ...popupSender, tab: { windowId: 3 } }, 7],
    ["sender tab window", captureMessage, { ...popupSender, tab: { windowId: 3 } }, 3],
    ["current window", captureMessage, popupSender, null],
    ["sender without a URL", captureMessage, { id: popupSender.id }, null],
  ])("returns an asynchronous PNG response using the %s", (_, message, sender, windowId) => {
    const sendResponse = vi.fn();

    expect(listener(message, sender, sendResponse)).toBe(true);
    expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledExactlyOnceWith(
      windowId, { format: "png" }, expect.any(Function),
    );
    expect(sendResponse).not.toHaveBeenCalled();

    const [, , respondToCapture] = chrome.tabs.captureVisibleTab.mock.lastCall;
    respondToCapture(png);
    expect(sendResponse).toHaveBeenCalledExactlyOnceWith({ dataUrl: png });
  });

  it.each([undefined, "data:image/jpeg;base64,AA=="])("rejects invalid capture data %s", (dataUrl) => {
    chrome.tabs.captureVisibleTab.mockImplementation((windowId, options, done) => done(dataUrl));
    const sendResponse = vi.fn();

    listener(captureMessage, popupSender, sendResponse);

    expect(sendResponse).toHaveBeenCalledExactlyOnceWith({ error: "Screen capture returned no image" });
  });

  it.each([
    [{ message: "Access denied" }, "Access denied"],
    [{}, "Screen capture failed"],
  ])("handles runtime.lastError %o", (lastError, expected) => {
    const sendResponse = vi.fn();
    expect(listener(captureMessage, popupSender, sendResponse)).toBe(true);

    chrome.runtime.lastError = lastError;
    const [, , respondToCapture] = chrome.tabs.captureVisibleTab.mock.lastCall;
    respondToCapture(png);

    expect(sendResponse).toHaveBeenCalledExactlyOnceWith({ error: expected });
  });

  it.each([
    [new Error("Capture API unavailable"), "Capture API unavailable"],
    [new Error(), "Screen capture failed"],
    [null, "Screen capture failed"],
  ])("handles capture API throws of %o", (error, expected) => {
    chrome.tabs.captureVisibleTab.mockImplementation(() => { throw error; });
    const sendResponse = vi.fn();

    expect(listener(captureMessage, popupSender, sendResponse)).toBe(true);
    expect(sendResponse).toHaveBeenCalledExactlyOnceWith({ error: expected });
  });
});
