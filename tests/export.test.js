import { describe, it, expect, vi, beforeEach } from "vitest";
const Export = require("../export.js");
const ColorUtils = require("../color-utils.js");

describe("Export helpers", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    window.ColorUtils = ColorUtils;
    window.copyToClipboard = vi.fn().mockResolvedValue(true);
    Object.defineProperty(document, "fonts", {
      value: { ready: Promise.resolve() },
      configurable: true,
    });
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn().mockReturnValue("blob:vibepalette-test"),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: vi.fn(),
      configurable: true,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  it("caps Coolors share URLs at 10 colors", async () => {
    const palette = Array.from({ length: 12 }, (_, i) => [i * 10, 20, 30]);
    const url = await Export.sharePalette(
      palette,
      ColorUtils,
      window.copyToClipboard,
      () => {},
    );

    expect(url.split("/").pop().split("-")).toHaveLength(10);
  });

  it("honors the PNG export color-code toggle", async () => {
    const fillText = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        fillText,
        measureText: (text) => ({ width: text.length * 8 }),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        drawImage: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        set fillStyle(value) {},
        set strokeStyle(value) {},
        set lineWidth(value) {},
        set textAlign(value) {},
        set font(value) {},
      }),
      toBlob: (callback) => callback(new Blob(["png"], { type: "image/png" })),
    };
    const realCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag) =>
      tag === "canvas" ? canvas : realCreateElement(tag),
    );

    await Export.exportPaletteImage(
      [[255, 0, 0]],
      {
        previewImage: {
          src: "data:image/png;base64,AA==",
          naturalWidth: 400,
          naturalHeight: 300,
        },
      },
      () => {},
      { showHexInExport: false },
    );

    expect(fillText.mock.calls.flat()).not.toContain("#FF0000");
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:vibepalette-test");
  });

  it("detects a centered image inside a flat border", () => {
    const width = 10;
    const height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 255;
    }
    for (let y = 2; y < 6; y++) {
      for (let x = 3; x < 8; x++) {
        const offset = (y * width + x) * 4;
        data[offset] = 120;
        data[offset + 1] = 100;
        data[offset + 2] = 80;
      }
    }

    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: vi.fn(),
        getImageData: () => ({ data }),
      }),
    };
    const realCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag) =>
      tag === "canvas" ? canvas : realCreateElement(tag),
    );

    expect(
      Export.getImageDrawRegion({ naturalWidth: width, naturalHeight: height }),
    ).toMatchObject({ sx: 3, sy: 2, sw: 5, sh: 4 });
  });

  it("reports clipboard failures when sharing", async () => {
    const showToast = vi.fn();
    const url = await Export.sharePalette(
      [[255, 0, 0]],
      ColorUtils,
      vi.fn().mockRejectedValue(new Error("denied")),
      showToast,
    );

    expect(url).toBe("https://coolors.co/FF0000");
    expect(showToast).toHaveBeenCalledWith("Could not copy palette URL");
  });

  it("bounds high-resolution PNG exports to a safe canvas budget", async () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        fillText: vi.fn(),
        measureText: () => ({ width: 20 }),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        drawImage: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
      }),
      toBlob: (callback) => callback(new Blob(["png"], { type: "image/png" })),
    };
    const realCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag) =>
      tag === "canvas" ? canvas : realCreateElement(tag),
    );

    await Export.exportPaletteImage(
      Array.from({ length: 10 }, (_, index) => [index * 20, 40, 80]),
      {
        previewImage: {
          src: "data:image/png;base64,AA==",
          naturalWidth: 7680,
          naturalHeight: 4320,
        },
      },
      () => {},
    );

    expect(canvas.width).toBeLessThan(3000);
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(12_000_000);
  });

  it("handles images with no drawable dimensions", () => {
    expect(
      Export.getImageDrawRegion({ naturalWidth: 0, naturalHeight: 0 }),
    ).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
  });
});
