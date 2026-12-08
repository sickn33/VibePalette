import { describe, it, expect, vi } from "vitest";
const {
  rgbToHex,
  rgbToHsl,
  rgbToOklab,
  rgbToOklch,
  oklabDistance,
  getColorName,
  getColorFamily,
  colorDistance,
  isNearWhite,
  isNearBlack,
  filterExtremeColors,
  deduplicateColors,
  selectDiversePalette,
  generateCSSVarNames,
  formatColor,
  extractPalette,
  extractPaletteCandidates,
  extractGridColors,
  extractCornerColors,
  extractSkyColors,
  memoize,
} = require("../color-utils.js");

describe("ColorUtils", () => {
  describe("perceptual conversions", () => {
    it("converts sRGB red to reference OKLab and OKLCH coordinates", () => {
      const lab = rgbToOklab(255, 0, 0);
      expect(lab.l).toBeCloseTo(0.627955, 6);
      expect(lab.a).toBeCloseTo(0.224863, 6);
      expect(lab.b).toBeCloseTo(0.125846, 6);
      const lch = rgbToOklch(255, 0, 0);
      expect(lch.l).toBe(lab.l);
      expect(lch.c).toBeCloseTo(0.257683, 6);
      expect(lch.h).toBeCloseTo(29.234, 3);
      expect(rgbToOklch(0, 0, 255).h).toBeCloseTo(264.052, 3);
    });

    it("identifies powerless hues and computes symmetric OKLab distances", () => {
      expect(rgbToOklch(128, 128, 128).h).toBeNull();
      expect(rgbToOklch(128, 128, 128).c).toBeLessThan(0.0005);
      const black = rgbToOklab(0, 0, 0);
      const white = rgbToOklab(255, 255, 255);
      expect(oklabDistance(black, white)).toBeCloseTo(1, 6);
      expect(oklabDistance(white, black)).toBe(oklabDistance(black, white));
      expect(oklabDistance(white, white)).toBe(0);
    });

    it("normalizes HSL cache keys and protects cached values from mutation", () => {
      const cached = rgbToHsl(254, 255, 255);
      expect(Object.isFrozen(cached)).toBe(true);
      expect(Reflect.set(cached, "l", 1)).toBe(false);
      expect(rgbToHsl(254.4, 300, 255)).toBe(cached);
      expect(cached.l).toBeLessThan(1);
    });
  });

  describe("rgbToHex", () => {
    it("converts white", () => expect(rgbToHex(255, 255, 255)).toBe("#FFFFFF"));
    it("converts black", () => expect(rgbToHex(0, 0, 0)).toBe("#000000"));
    it("converts red", () => expect(rgbToHex(255, 0, 0)).toBe("#FF0000"));
    it("pads small numbers", () => expect(rgbToHex(10, 15, 5)).toBe("#0A0F05"));
    it("normalizes invalid and out-of-range channels", () => {
      expect(rgbToHex(-10, 300, 10.6)).toBe("#00FF0B");
      expect(rgbToHex(Number.NaN, 0, 0)).toBe("#000000");
    });
  });

  describe("getColorName", () => {
    it("identifies Black", () => expect(getColorName([5, 5, 5])).toBe("Black"));
    it("identifies White", () =>
      expect(getColorName([250, 250, 250])).toBe("White"));
    it("identifies Red", () => expect(getColorName([255, 0, 0])).toBe("Red"));
    it("identifies Light Sky Blue", () =>
      expect(getColorName([135, 206, 250])).toBe("Light Sky Blue"));
    it("identifies Muted Green/Gray", () =>
      expect(getColorName([80, 100, 80])).toBe("Gray"));
    it("identifies pure mid gray before fuzzy named colors", () =>
      expect(getColorName([136, 136, 136])).toBe("Gray"));
    it("keeps pale sky blue from drifting to Lavender", () =>
      expect(getColorName([216, 234, 245])).toBe("Light Sky Blue"));
    it("keeps soft warm neutrals from drifting to Muted Vermilion", () => {
      expect(getColorName([199, 181, 169])).toBe("Tan");
      expect(getColorName([169, 151, 134])).toBe("Tan");
    });

    // Perceptual naming tests (Phase 3 TDD)
    it("identifies Pink", () =>
      expect(getColorName([255, 168, 169])).toBe("Pink"));
    it("identifies Salmon", () =>
      expect(getColorName([250, 128, 114])).toBe("Salmon"));
    it("identifies Coral", () =>
      expect(getColorName([255, 127, 80])).toBe("Coral"));
    it("identifies Peach", () =>
      expect(getColorName([255, 218, 185])).toBe("Peach"));
    it("identifies Gold", () =>
      expect(getColorName([255, 215, 0])).toBe("Gold"));
    it("identifies Violet", () =>
      expect(getColorName([238, 130, 238])).toBe("Violet"));
    it("identifies Lavender", () =>
      expect(getColorName([230, 230, 250])).toBe("Lavender"));
    it("identifies Beige", () =>
      expect(getColorName([245, 245, 220])).toBe("Beige"));
    it("identifies Steel Blue", () =>
      expect(getColorName([70, 130, 180])).toBe("Steel Blue"));

    // Brown Family (New Universal Fixes)
    it("identifies Brown (Saddlebrown)", () =>
      expect(getColorName([139, 69, 19])).toBe("Saddle Brown"));
    it("identifies Brown (Sienna)", () =>
      expect(getColorName([160, 82, 45])).toBe("Sienna"));
    it("identifies Dark Brown", () =>
      expect(getColorName([101, 67, 33])).toBe("Dark Brown"));
    it("identifies Tan", () =>
      expect(getColorName([210, 180, 140])).toBe("Tan"));

    // Refined Indigo vs Purple (Fixing overly broad Indigo)
    it("identifies Purple (previously Indigo)", () =>
      expect(getColorName([153, 50, 204])).toBe("Dark Orchid")); // DarkOrchid
    it("identifies Indigo (actual Indigo)", () =>
      expect(getColorName([75, 0, 130])).toBe("Indigo"));

    // Refined Cinematic Tones (Phase 4 TDD)
    it("identifies Mint", () =>
      expect(getColorName([226, 253, 253])).toBe("Mint"));
    it("identifies Sage", () =>
      expect(getColorName([126, 163, 138])).toBe("Sage"));
    it("identifies Terracotta", () =>
      expect(getColorName([139, 93, 79])).toBe("Terracotta"));
    it("identifies Olive", () =>
      expect(getColorName([83, 83, 22])).toBe("Olive"));

    // Expanded Vocabulary (Data-Driven TDD)
    describe("Expanded Vocabulary", () => {
      it("identifies Navy", () =>
        expect(getColorName([0, 0, 128])).toBe("Navy"));
      it("identifies Crimson", () =>
        expect(getColorName([220, 20, 60])).toBe("Crimson"));
      it("identifies Teal", () =>
        expect(getColorName([0, 128, 128])).toBe("Teal"));
      it("identifies Forest Green", () =>
        expect(getColorName([34, 139, 34])).toBe("Forest Green"));
      it("identifies Slate Gray", () =>
        expect(getColorName([112, 128, 144])).toBe("Slate Gray"));
      it("identifies Royal Blue", () =>
        expect(getColorName([65, 105, 225])).toBe("Royal Blue"));
      it("identifies Chocolate", () =>
        expect(getColorName([210, 105, 30])).toBe("Chocolate"));
      it("identifies Gold", () =>
        expect(getColorName([255, 215, 0])).toBe("Gold"));
      it("identifies Lavender", () =>
        expect(getColorName([230, 230, 250])).toBe("Lavender"));
      // Near matches (should verify fuzzy lookup)
      it("identifies near-Navy as Navy", () =>
        expect(getColorName([5, 5, 130])).toBe("Navy"));

      // Post-Palette Image Fixes
      it("identifies Old Mauve (was Terracotta bug)", () =>
        expect(getColorName([124, 79, 96])).toBe("Old Mauve"));
    });
  });

  describe("colorDistance", () => {
    it("is 0 for identical colors", () => {
      expect(colorDistance([100, 100, 100], [100, 100, 100])).toBe(0);
    });
    it("is large for opposite colors", () => {
      expect(colorDistance([0, 0, 0], [255, 255, 255])).toBeGreaterThan(400);
    });
  });

  describe("isNearWhite & isNearBlack", () => {
    it("detects white at threshold", () =>
      expect(isNearWhite([241, 241, 241], 240)).toBe(true));
    it("detects non-white", () =>
      expect(isNearWhite([200, 200, 200], 240)).toBe(false));
    it("detects black at threshold", () =>
      expect(isNearBlack([19, 19, 19], 20)).toBe(true));
  });

  describe("filterExtremeColors", () => {
    it("removes extreme colors", () => {
      const palette = [
        [255, 255, 255],
        [0, 0, 0],
        [128, 128, 128],
      ];
      const filtered = filterExtremeColors(palette, 240, 20);
      expect(filtered).toEqual([[128, 128, 128]]);
    });
  });

  describe("deduplicateColors", () => {
    it("removes near-duplicates", () => {
      const colors = [
        [100, 100, 100],
        [101, 101, 101],
        [200, 200, 200],
      ];
      const deduped = deduplicateColors(colors, 10);
      expect(deduped.length).toBe(2);
    });

    it("keeps the most sampled shade and carries merged population forward", () => {
      const shade = (value, count) => deduplicateColors(
        Array.from({ length: count }, () => [value, value, value]), 0.02,
      );
      const first = deduplicateColors([...shade(96, 2), ...shade(100, 3)], 0.02);
      expect(first).toEqual([[100, 100, 100]]);
      expect(deduplicateColors([...shade(104, 4), ...first], 0.02)).toEqual([[100, 100, 100]]);
    });
  });

  describe("selectDiversePalette", () => {
    it("returns all colors if count is greater than length", () => {
      const colors = [
        [255, 0, 0],
        [0, 255, 0],
      ];
      expect(selectDiversePalette(colors, 5).length).toBe(2);
    });

    it("picks diverse colors from different families", () => {
      const colors = [
        [255, 0, 0], // Red
        [254, 1, 1], // Also Red
        [0, 0, 255], // Blue
        [0, 1, 254], // Also Blue
      ];
      const selected = selectDiversePalette(colors, 2);
      expect(selected.length).toBe(2);
      // Should have one red and one blue
      const families = selected.map((c) =>
        getColorFamily(rgbToHsl(c[0], c[1], c[2])),
      );
      expect(families).toContain("red");
      expect(families).toContain("blue");
    });

    it("relaxes perceptual distance and still rejects duplicates on a short list", () => {
      const dark = [100, 100, 100];
      const light = [111, 111, 111];
      const distance = oklabDistance(dark, light);
      expect(distance).toBeGreaterThan(0.026);
      expect(distance).toBeLessThan(0.04);
      expect(selectDiversePalette([dark, light, [...dark]], 5, {
        minColorDistance: 0.04,
      })).toEqual([dark, light]);
    });
  });

  describe("generateCSSVarNames", () => {
    it("handles duplicates with suffixes", () => {
      const palette = [
        [255, 0, 0],
        [254, 0, 0],
        [0, 0, 255],
      ];
      // Both will be named "red" or "deep-red" depending on analysis
      const names = generateCSSVarNames(palette);
      expect(names[0]).toMatch(/red-1/);
      expect(names[1]).toMatch(/red-2/);
    });
  });

  describe("formatColor", () => {
    const rgb = [255, 200, 100];
    it("formats hex", () => expect(formatColor(rgb, "hex")).toBe("#FFC864"));
    it("formats rgb", () =>
      expect(formatColor(rgb, "rgb")).toBe("rgb(255, 200, 100)"));
    it("formats hsl", () =>
      expect(formatColor(rgb, "hsl")).toMatch(/hsl\(39, 100%, 70%\)/));
    it("keeps a nearly white HSL color distinct from white", () => {
      expect(formatColor([254, 255, 255], "hsl")).toBe("hsl(180, 100%, 99.8%)");
    });
    it("formats OKLCH with a missing hue for neutral colors", () => {
      expect(formatColor([255, 0, 0], "oklch")).toBe("oklch(62.8% 0.25768 29.23)");
      expect(formatColor([255, 255, 255], "oklch")).toBe("oklch(100% 0 none)");
    });
  });

  describe("defensive helpers", () => {
    it("memoizes structurally distinct argument lists independently", () => {
      const fn = memoize((...args) => JSON.stringify(args));
      expect(fn([1, 2], 3)).toBe("[[1,2],3]");
      expect(fn(1, [2, 3])).toBe("[1,[2,3]]");
    });

    it("extracts safely from images smaller than the default grid", () => {
      const getImageData = vi.fn((x, y, width, height) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(128),
      }));

      expect(() => extractPalette({ getImageData }, 3, 2)).not.toThrow();
      expect(
        getImageData.mock.calls.every(([, , width, height]) => width > 0 && height > 0),
      ).toBe(true);
      expect(extractPalette(null, 3, 2)).toEqual([]);
    });
  });

  describe("candidate extraction", () => {
    it.each([
      [1920, 2],
      [1920, 3],
      [2160, 2],
      [2160, 3],
      [2159, 3],
    ])("recovers exact colors from %ipx-wide repeating %i-color stripes", (width, colorCount) => {
      const stripes = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]]
        .slice(0, colorCount);
      const analysis = {
        drawImage: vi.fn(),
        getImageData: vi.fn((_x, _y, scaledWidth, scaledHeight) => {
          expect(analysis.imageSmoothingEnabled).toBe(false);
          const row = new Uint8ClampedArray(scaledWidth * 4);
          for (let x = 0; x < scaledWidth; x++) {
            const sourceX = Math.floor((x + 0.5) * width / scaledWidth);
            row.set(stripes[sourceX % colorCount], x * 4);
          }
          const data = new Uint8ClampedArray(row.length * scaledHeight);
          for (let y = 0; y < scaledHeight; y++) data.set(row, y * row.length);
          return { data };
        }),
      };
      const source = {
        canvas: {
          width,
          height: 1080,
          ownerDocument: { createElement: () => ({ getContext: () => analysis }) },
        },
        getImageData: vi.fn(),
      };

      const candidates = extractPaletteCandidates(source);
      const palette = selectDiversePalette(deduplicateColors(candidates, 20), colorCount);
      expect(new Set(palette.map((rgb) => rgbToHex(...rgb))))
        .toEqual(new Set(stripes.map(([r, g, b]) => rgbToHex(r, g, b))));
    });

    it("bounds and reads the analysis canvas once across all passes", () => {
      const data = new Uint8ClampedArray(719 * 399 * 4).fill(200);
      const readback = vi.fn(() => ({ data }));
      const analysis = { drawImage: vi.fn(), getImageData: readback };
      const canvas = {
        width: 1440,
        height: 800,
        ownerDocument: { createElement: () => ({ getContext: () => analysis }) },
      };
      const source = { canvas, getImageData: vi.fn() };
      const colors = extractPaletteCandidates(source);

      expect(analysis.drawImage).toHaveBeenCalledWith(canvas, 0, 0, 1440, 800, 0, 0, 719, 399);
      expect(source.getImageData).not.toHaveBeenCalled();
      expect(readback).toHaveBeenCalledExactlyOnceWith(0, 0, 719, 399);
      expect(colors).toEqual(extractPaletteCandidates({ data, width: 719, height: 399 }));
    });

    it.each([extractGridColors, extractCornerColors, extractSkyColors])(
      "%s accepts a context and reads it once",
      (extract) => {
        const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(8 * 8 * 4).fill(200) }));
        extract({ getImageData }, { width: 8, height: 8 });
        expect(getImageData).toHaveBeenCalledExactlyOnceWith(0, 0, 8, 8);
      },
    );

    it("requires three supporting pixels in a strip and uses light-color HSL saturation", () => {
      const width = 32;
      const height = 4;
      const data = new Uint8ClampedArray(width * height * 4);
      const lightBlue = [195, 220, 245];
      const mutedGreen = [68, 105, 68];
      const noisyRed = [255, 0, 0];
      for (let x = 0; x < 3; x++) {
        data.set([...lightBlue, 255], x * 4);
        data.set([...mutedGreen, 255], (width + x) * 4);
      }
      data.set([...noisyRed, 255], 3 * 4);
      data.set([...noisyRed, 255], (width + 3) * 4);
      const options = { SKY_START_Y_RATIO: 0, SKY_END_Y_RATIO: 1 };
      expect(extractSkyColors({ width, height, data }, options)).toEqual([lightBlue]);
      data.set([...noisyRed, 255], (2 * width + 3) * 4);
      expect(extractSkyColors({ width, height, data }, options)).toEqual([noisyRed]);
    });
  });
});
