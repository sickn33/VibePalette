import { beforeEach, describe, expect, it, vi } from "vitest";

describe("background capture worker", () => {
  let listener;

  beforeEach(() => {
    vi.resetModules();
    globalThis.chrome = {
      runtime: {
        lastError: null,
        onMessage: {
          addListener: vi.fn((callback) => {
            listener = callback;
          }),
        },
      },
      tabs: {
        captureVisibleTab: vi.fn(),
      },
    };
    require("../background.js");
  });

  it("ignores unrelated and malformed messages", () => {
    expect(listener(null, {}, vi.fn())).toBeUndefined();
    expect(listener({ action: "other" }, {}, vi.fn())).toBeUndefined();
    expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });

  it("returns a validated PNG capture asynchronously", () => {
    chrome.tabs.captureVisibleTab.mockImplementation((windowId, options, done) =>
      done("data:image/png;base64,AA=="),
    );
    const sendResponse = vi.fn();

    expect(listener({ action: "captureScreen" }, {}, sendResponse)).toBe(true);
    expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(
      null,
      { format: "png" },
      expect.any(Function),
    );
    expect(sendResponse).toHaveBeenCalledWith({
      dataUrl: "data:image/png;base64,AA==",
    });
  });

  it("turns missing capture data into an explicit error", () => {
    chrome.tabs.captureVisibleTab.mockImplementation((windowId, options, done) =>
      done(undefined),
    );
    const sendResponse = vi.fn();

    listener({ action: "captureScreen" }, {}, sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({
      error: "Screen capture returned no image",
    });
  });
});
