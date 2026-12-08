import { describe, it, expect, vi, beforeEach } from "vitest";
const Export = require("../export.js");
const ColorUtils = require("../color-utils.js");

const palette = [[255, 0, 0], [0, 128, 255]];
const pngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1sAAAAASUVORK5CYII=";
const pngUrl = `data:image/png;base64,${pngBase64}`;

function preview(naturalWidth, naturalHeight) {
  return { previewImage: { src: pngUrl, naturalWidth, naturalHeight } };
}

function mockCanvases(pixelAt) {
  const ctx = {
    fillText: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  };
  const canvas = {
    getContext: () => ctx,
    toBlob: vi.fn((callback) =>
      callback(new Blob([Uint8Array.from(atob(pngBase64), (byte) => byte.charCodeAt(0))], {
        type: "image/png",
      })),
    ),
  };
  const probeContext = {
    drawImage: vi.fn(),
    getImageData: pixelAt && vi.fn((_x, _y, width, height) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          data.set(pixelAt(x, y, width, height), (y * width + x) * 4);
        }
      }
      return { data };
    }),
  };
  const probe = { getContext: () => probeContext };
  const createElement = document.createElement.bind(document);
  let firstCanvas = true;
  vi.spyOn(document, "createElement").mockImplementation((tag) => {
    if (tag !== "canvas") return createElement(tag);
    if (!firstCanvas) return probe;
    firstCanvas = false;
    return canvas;
  });
  return { canvas, ctx, probe, probeContext };
}

function readDownloadedBlob(method = "readAsText") {
  const [blob] = URL.createObjectURL.mock.lastCall;
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader[method](blob);
  });
}

describe("Palette exports", () => {
  let showToast;
  let downloads;

  beforeEach(() => {
    document.body.innerHTML = "";
    window.ColorUtils = ColorUtils;
    window.copyToClipboard = vi.fn().mockResolvedValue(true);
    showToast = vi.fn();
    downloads = [];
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
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      downloads.push({ filename: this.download, url: this.href });
    });
  });

  function dispatch(format, settings = {}, dom = {}, colors = palette) {
    return Export.exportPalette(colors, { exportFormat: format, ...settings }, dom, showToast);
  }

  it("rejects an empty palette", async () => {
    await expect(dispatch("png", {}, {}, [])).resolves.toBe(false);
    expect(showToast).toHaveBeenCalledWith("No palette to export");
  });

  it.each(["hex", "rgb", "hsl", "oklch"])("copies and downloads CSS in %s", async (colorFormat) => {
    await expect(dispatch("css", { colorFormat })).resolves.toBe(true);
    const css = await readDownloadedBlob();
    const [name] = ColorUtils.generateCSSVarNames(palette);
    const color = ColorUtils.formatColor(palette[0], colorFormat);
    expect(css).toContain(":root {");
    expect(css).toContain(`--${name}: ${color};`);
    expect(css).toContain(`--palette-1: ${color};`);
    expect(window.copyToClipboard).toHaveBeenCalledWith(css);
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "text/css" }));
    expect(downloads).toEqual([{ filename: expect.stringMatching(/^vibepalette-\d+\.css$/), url: "blob:vibepalette-test" }]);
    expect(showToast).toHaveBeenCalledWith("CSS copied & downloaded!");
  });

  it.each(["hex", "rgb", "hsl", "oklch"])("copies and downloads Tailwind v4 tokens in %s", async (colorFormat) => {
    await expect(dispatch("tailwind", { colorFormat })).resolves.toBe(true);
    const css = await readDownloadedBlob();
    const [first, second] = palette.map((rgb) => ColorUtils.formatColor(rgb, colorFormat));
    expect(css).toBe(`@theme {\n  --color-palette-1: ${first};\n  --color-palette-2: ${second};\n}`);
    expect(window.copyToClipboard).toHaveBeenCalledWith(css);
    expect(downloads[0].filename).toMatch(/\.tailwind\.css$/);
  });

  it.each([undefined, "rgb", "hsl", "oklch"])("preserves the JSON fields with color format %s", async (colorFormat) => {
    await expect(dispatch("json", { colorFormat })).resolves.toBe(true);
    const json = JSON.parse(await readDownloadedBlob());
    expect(json.colors).toEqual(palette.map(([r, g, b], index) => ({
      index: index + 1,
      hex: ColorUtils.rgbToHex(r, g, b),
      rgb: { r, g, b },
      hsl: ColorUtils.rgbToHsl(r, g, b),
      ...(colorFormat === "oklch" ? { oklch: ColorUtils.formatColor([r, g, b], "oklch") } : {}),
    })));
    expect(new Date(json.exportedAt).toISOString()).toBe(json.exportedAt);
    expect(downloads[0].filename).toMatch(/^vibepalette-\d+\.json$/);
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: "application/json" }));
  });

  it("downloads DTCG color tokens with normalized sRGB components and hex", async () => {
    await expect(dispatch("dtcg", { colorFormat: "oklch" })).resolves.toBe(true);
    expect(JSON.parse(await readDownloadedBlob())).toEqual({
      "palette-1": {
        $type: "color",
        $value: { colorSpace: "srgb", components: [1, 0, 0], hex: "#FF0000" },
      },
      "palette-2": {
        $type: "color",
        $value: { colorSpace: "srgb", components: [0, 128 / 255, 1], hex: "#0080FF" },
      },
    });
    expect(downloads[0].filename).toMatch(/\.tokens\.json$/);
  });

  it.each(["css", "tailwind"])("still downloads %s when clipboard access throws", async (format) => {
    window.copyToClipboard.mockRejectedValue(new Error("denied"));
    await expect(dispatch(format)).resolves.toBe(true);
    expect(downloads).toHaveLength(1);
    expect(showToast).toHaveBeenCalledWith(format === "css" ? "CSS exported!" : "Tailwind CSS exported!");
  });

  it("caps Coolors share URLs at 10 colors", async () => {
    const colors = Array.from({ length: 12 }, (_, i) => [i * 10, 20, 30]);
    const url = await Export.sharePalette(colors, ColorUtils, window.copyToClipboard, showToast);
    expect(url.split("/").pop().split("-")).toHaveLength(10);
    expect(showToast).toHaveBeenCalledWith("Palette URL copied!");
  });

  it("reports clipboard denial when sharing", async () => {
    window.copyToClipboard.mockRejectedValue(new Error("denied"));
    const url = await Export.sharePalette([palette[0]], ColorUtils, window.copyToClipboard, showToast);
    expect(url).toBe("https://coolors.co/FF0000");
    expect(showToast).toHaveBeenCalledWith("Could not copy palette URL");
  });

  it("reports an empty share palette", async () => {
    await Export.sharePalette([], ColorUtils, window.copyToClipboard, showToast);
    expect(showToast).toHaveBeenCalledWith("No palette to share");
    expect(window.copyToClipboard).not.toHaveBeenCalled();
  });

  it.each([false, true])("downloads the encoded PNG Blob with hex labels set to %s", async (showHexInExport) => {
    const { ctx } = mockCanvases();
    await expect(dispatch("png", { showHexInExport }, preview(400, 300))).resolves.toBe(true);
    const labels = ctx.fillText.mock.calls.map(([label]) => label);
    expect(labels.includes("#FF0000")).toBe(showHexInExport);
    expect(await readDownloadedBlob("readAsDataURL")).toBe(pngUrl);
    expect(downloads[0].filename).toMatch(/^vibepalette-collector-no\d+\.png$/);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:vibepalette-test");
    expect(document.querySelector("a")).toBeNull();
    expect(showToast).toHaveBeenCalledWith("Collection Exported!");
  });

  it.each([{}, { previewImage: { src: "" } }])("reports a missing PNG preview", async (dom) => {
    await expect(dispatch("png", {}, dom)).resolves.toBe(false);
    expect(downloads).toHaveLength(0);
    expect(showToast).toHaveBeenCalledWith("No collection to export");
  });

  it.each(["image load", "pending image", "null Blob", "throwing toBlob", "empty data URL", "null data URL", "throwing toDataURL"])(
    "reports a PNG failure for %s",
    async (failure) => {
      const { canvas } = mockCanvases();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const dom = preview(400, 300);
      const encodingError = () => { throw new Error("encoding failed"); };
      switch (failure) {
        case "image load":
          dom.previewImage.naturalWidth = 0;
          break;
        case "pending image":
          dom.previewImage.complete = false;
          break;
        case "null Blob":
          canvas.toBlob.mockImplementation((callback) => callback(null));
          break;
        case "throwing toBlob":
          canvas.toBlob.mockImplementation(encodingError);
          break;
        default:
          delete canvas.toBlob;
          canvas.toDataURL = vi.fn(failure === "throwing toDataURL" ? encodingError :
            () => failure === "empty data URL" ? "data:," : null);
      }

      await expect(dispatch("png", {}, dom)).resolves.toBe(false);
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(downloads).toHaveLength(0);
      expect(showToast.mock.calls).toEqual([["Could not export palette"]]);
    },
  );

  it("uses a PNG data URL when toBlob is unavailable", async () => {
    const { canvas } = mockCanvases();
    delete canvas.toBlob;
    canvas.toDataURL = vi.fn(() => pngUrl);
    await expect(dispatch("png", {}, preview(400, 300))).resolves.toBe(true);
    expect(canvas.toDataURL).toHaveBeenCalledWith("image/png");
    expect(downloads[0].url).toBe(pngUrl);
  });

  it.each([[7680, 4320, 10], [2400, 2400, 1]])(
    "fits a %ix%i preview and %i swatches within the PNG pixel budget",
    async (width, height, count) => {
      const { canvas, ctx } = mockCanvases();
      const colors = Array.from({ length: count }, (_, index) => [index * 20, 40, 80]);
      await expect(dispatch("png", { showHexInExport: true }, preview(width, height), colors)).resolves.toBe(true);
      const [, sx, sy, sw, sh, dx, dy, dw, dh] = ctx.drawImage.mock.lastCall;
      expect([sx, sy, sw, sh]).toEqual([0, 0, width, height]);
      expect(Math.abs(dh - dw * height / width)).toBeLessThanOrEqual(1);
      expect(canvas.width).toBeGreaterThan(dw + dx);
      expect(canvas.height).toBeGreaterThan(dh + dy);
      expect(canvas.width * canvas.height).toBeLessThanOrEqual(12_000_000);
    },
  );

  it("fits five positive-width swatches and their labels into a 32px preview layout", async () => {
    const { canvas, ctx } = mockCanvases();
    const colors = Array.from({ length: 5 }, (_, index) => [index * 20, 40, 80]);
    await expect(dispatch("png", { showHexInExport: true }, preview(32, 24), colors)).resolves.toBe(true);
    const swatches = ctx.fillRect.mock.calls.slice(1);
    expect(swatches).toHaveLength(5);
    for (const [x, y, width, height] of swatches) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(x + width).toBeLessThanOrEqual(canvas.width);
      expect(y + height).toBeLessThanOrEqual(canvas.height);
    }
    const labels = ctx.fillText.mock.calls.slice(1, -1);
    expect(labels).toHaveLength(10);
    for (const [, , baseline, maxWidth] of labels) {
      expect(baseline).toBeLessThan(canvas.height);
      expect(maxWidth).toBe(swatches[0][2]);
    }
  });

  it("crops a uniform four-sided frame and preserves the preview aspect ratio", async () => {
    const { ctx } = mockCanvases((x, y) => x >= 3 && x < 8 && y >= 2 && y < 6
      ? [120, 100, 80, 255] : [0, 0, 0, 255]);
    await expect(dispatch("png", {}, preview(10, 8), [palette[0]])).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1)).toEqual([3, 2, 5, 4, 1, 1, 5, 4]);
  });

  it.each([
    ["letterbox", (_x, y) => y < 2 || y >= 8, [0, 2, 10, 6]],
    ["pillarbox", (x) => x < 2 || x >= 8, [2, 0, 6, 10]],
  ])("crops matching %s bars", async (_name, isBorder, region) => {
    const { ctx } = mockCanvases((x, y) => isBorder(x, y)
      ? [0, 0, 0, 255] : [120, 100, 80, 255]);
    await expect(dispatch("png", {}, preview(10, 10))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual(region);
  });

  it.each([
    ["horizontal", (_x, y) => y],
    ["vertical", (x) => x],
  ])("keeps all three distinct %s bands in the exported PNG", async (_direction, getPosition) => {
    const bands = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]];
    const { ctx } = mockCanvases((x, y) => bands[Math.floor(getPosition(x, y) / 10)]);
    await expect(dispatch("png", {}, preview(30, 30))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, 30, 30]);
  });

  it.each([[2, 5], [9, 9]])("keeps the full preview with ambiguous %i and %i pixel bars", async (top, bottom) => {
    const { ctx } = mockCanvases((_x, y) => y < top || y >= 20 - bottom
      ? [0, 0, 0, 255] : [120, 100, 80, 255]);
    await expect(dispatch("png", {}, preview(20, 20))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, 20, 20]);
  });

  it.each([
    [360, 500, [140, 80, 50, 255]],
    [100, 4000, [8, 8, 8, 255]],
    [4000, 100, [0, 0, 0, 0]],
  ])("keeps a flat %ix%i preview in full and caps both probe axes", async (width, height, rgba) => {
    const { ctx, probe } = mockCanvases(() => rgba);
    await expect(dispatch("png", {}, preview(width, height), [palette[0]])).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, width, height]);
    expect(Math.max(probe.width, probe.height)).toBe(360);
    expect(Math.min(probe.width, probe.height)).toBeGreaterThan(0);
  });

  it("keeps dark content that is too similar to its border to locate reliably", async () => {
    const { ctx } = mockCanvases((x, y) => x >= 8 && x < 56 && y >= 8 && y < 56
      ? [15, 15, 15, 255] : [4, 4, 4, 255]);
    await expect(dispatch("png", {}, preview(64, 64))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, 64, 64]);
  });

  it("retains a one-pixel-wide probe and lays out multiple swatch rows", async () => {
    const { ctx, probe } = mockCanvases(() => [10, 10, 10, 255]);
    await expect(dispatch("png", {}, preview(1, 4000))).resolves.toBe(true);
    expect([probe.width, probe.height]).toEqual([1, 360]);
    const [, first, second] = ctx.fillRect.mock.calls;
    expect(first[2]).toBe(1);
    expect(second[2]).toBe(1);
    expect(second[1]).toBeGreaterThan(first[1]);
  });

  it("preserves both edges when one has inconsistent samples", async () => {
    const { ctx } = mockCanvases((x, y, _width, height) =>
      (y === 0 && x === 6) || (y >= 12 && y < height - 12)
        ? [40, 40, 40, 255]
        : [4, 4, 4, 255]);
    await expect(dispatch("png", {}, preview(64, 64))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, 64, 64]);
  });

  it("keeps the full preview when reading probe pixels fails", async () => {
    const { ctx, probeContext } = mockCanvases(() => [0, 0, 0, 255]);
    probeContext.getImageData.mockImplementation(() => { throw new Error("tainted probe"); });
    await expect(dispatch("png", {}, preview(80, 60))).resolves.toBe(true);
    expect(ctx.drawImage.mock.lastCall.slice(1, 5)).toEqual([0, 0, 80, 60]);
  });

  it("handles images with no drawable dimensions", () => {
    expect(Export.getImageDrawRegion({ naturalWidth: 0, naturalHeight: 0 }))
      .toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
  });
});
