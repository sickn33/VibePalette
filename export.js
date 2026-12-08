/**
 * VIBEPALETTE - EXPORT & SHARING
 * Handles palette exports to images, stylesheets, and JSON.
 */

/**
 * Main export function - dispatches to appropriate format
 */
async function exportPalette(currentPalette, SETTINGS, DOM, showToast) {
  if (!Array.isArray(currentPalette) || currentPalette.length === 0) {
    showToast("No palette to export");
    return false;
  }

  try {
    switch (SETTINGS.exportFormat) {
      case "css":
        await exportAsCSS(currentPalette, SETTINGS, showToast);
        break;
      case "json":
        exportAsJSON(currentPalette, showToast, SETTINGS);
        break;
      case "tailwind":
        await exportAsTailwind(currentPalette, SETTINGS, showToast);
        break;
      case "dtcg":
        exportAsDTCG(currentPalette, showToast);
        break;
      case "png":
      default:
        return await exportPaletteImage(currentPalette, DOM, showToast, SETTINGS);
    }
    return true;
  } catch (error) {
    console.error("[VibePalette] Export failed:", error);
    showToast("Could not export palette");
    return false;
  }
}

/**
 * Generate a shareable URL for the current palette
 */
async function sharePalette(
  currentPalette,
  ColorUtils,
  copyToClipboard,
  showToast,
) {
  if (currentPalette.length === 0) {
    showToast("No palette to share");
    return;
  }

  const hexColors = currentPalette.slice(0, 10).map((rgb) =>
    ColorUtils.rgbToHex(rgb[0], rgb[1], rgb[2]).replace("#", ""),
  );
  const coolorsUrl = `https://coolors.co/${hexColors.join("-")}`;

  let success = false;
  try {
    success = await copyToClipboard(coolorsUrl);
  } catch {
    success = false;
  }
  if (success) {
    showToast("Palette URL copied!");
  } else {
    showToast("Could not copy palette URL");
  }

  return coolorsUrl;
}

/**
 * Export palette as CSS custom properties
 */
async function exportAsCSS(currentPalette, SETTINGS, showToast) {
  const ColorUtils = window.ColorUtils;
  const varNames = ColorUtils.generateCSSVarNames(currentPalette);
  const values = currentPalette.map((rgb) => ColorUtils.formatColor(rgb, SETTINGS.colorFormat));
  const lines = ["/* VibePalette - Extracted Colors */"];
  lines.push(":root {");

  values.forEach((value, index) => {
    lines.push(`  --${varNames[index]}: ${value};`);
  });

  lines.push("}");

  lines.push("");
  lines.push("/* Numbered aliases for programmatic access */");
  lines.push(":root {");
  values.forEach((value, index) => {
    lines.push(`  --palette-${index + 1}: ${value};`);
  });
  lines.push("}");

  await exportStylesheet(lines.join("\n"), `vibepalette-${Date.now()}.css`, "CSS", showToast);
}

async function exportAsTailwind(currentPalette, SETTINGS, showToast) {
  const declarations = currentPalette.map((rgb, index) => {
    const color = window.ColorUtils.formatColor(rgb, SETTINGS.colorFormat);
    return `  --color-palette-${index + 1}: ${color};`;
  });
  const css = ["@theme {", ...declarations, "}"].join("\n");
  await exportStylesheet(css, `vibepalette-${Date.now()}.tailwind.css`, "Tailwind CSS", showToast);
}

async function exportStylesheet(css, filename, label, showToast) {
  let copied = false;
  try {
    copied = await window.copyToClipboard(css);
  } catch {
    // The download can still succeed when clipboard access is denied.
  }
  downloadTextFile(css, filename, "text/css");
  showToast(copied ? `${label} copied & downloaded!` : `${label} exported!`);
}

/**
 * Export palette as JSON
 */
function exportAsJSON(currentPalette, showToast, SETTINGS = {}) {
  const ColorUtils = window.ColorUtils;
  const colors = currentPalette.map((rgb, index) => {
    const [r, g, b] = rgb;
    const color = {
      index: index + 1,
      hex: ColorUtils.rgbToHex(r, g, b),
      rgb: { r, g, b },
      hsl: ColorUtils.rgbToHsl(r, g, b),
    };
    if (SETTINGS.colorFormat === "oklch") {
      color.oklch = ColorUtils.formatColor(rgb, "oklch");
    }
    return color;
  });

  const json = JSON.stringify(
    { colors, exportedAt: new Date().toISOString() },
    null,
    2,
  );
  downloadTextFile(json, `vibepalette-${Date.now()}.json`, "application/json");
  showToast("JSON exported!");
}

function exportAsDTCG(currentPalette, showToast) {
  const tokens = Object.fromEntries(currentPalette.map(([r, g, b], index) => [
    `palette-${index + 1}`,
    {
      $type: "color",
      $value: {
        colorSpace: "srgb",
        components: [r / 255, g / 255, b / 255],
        hex: window.ColorUtils.rgbToHex(r, g, b),
      },
    },
  ]));
  downloadTextFile(
    JSON.stringify(tokens, null, 2),
    `vibepalette-${Date.now()}.tokens.json`,
    "application/json",
  );
  showToast("Design tokens exported!");
}

/**
 * Download a text file
 */
function downloadTextFile(content, filename, mimeType) {
  downloadBlob(new Blob([content], { type: mimeType }), filename);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    downloadUrl(url, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downloadUrl(url, filename) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  document.body.appendChild(link); // Append for cross-browser safety
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
  }
}

function getImageDrawRegion(img) {
  const width = Math.floor(Number(img?.naturalWidth));
  const height = Math.floor(Number(img?.naturalHeight));
  if (!(width > 0 && height > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 };

  const fullFrame = { sx: 0, sy: 0, sw: width, sh: height };
  const maxProbeDimension = 360;
  const scale = Math.min(1, maxProbeDimension / width, maxProbeDimension / height);
  const probeWidth = Math.max(1, Math.round(width * scale));
  const probeHeight = Math.max(1, Math.round(height * scale));
  const probe = document.createElement("canvas");
  probe.width = probeWidth;
  probe.height = probeHeight;

  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  if (!probeCtx?.getImageData) return fullFrame;

  try {
    probeCtx.drawImage(img, 0, 0, probeWidth, probeHeight);
    const { data } = probeCtx.getImageData(0, 0, probeWidth, probeHeight);
    const matches = (offset, reference) => {
      if (data[offset + 3] < 128 || data[reference + 3] < 128) {
        return data[offset + 3] < 128 && data[reference + 3] < 128;
      }
      const dr = data[offset] - data[reference];
      const dg = data[offset + 1] - data[reference + 1];
      const db = data[offset + 2] - data[reference + 2];
      return dr * dr + dg * dg + db * db < 28 ** 2;
    };

    const borderDepth = (start, lineStep, pixelStep, lineCount, lineLength, reference) => {
      if (lineLength < 3) return 0;
      // Check points along each edge against the candidate border color.
      const sampleCount = Math.min(5, lineLength);
      for (let sample = 0; sample < sampleCount; sample++) {
        const pixel = Math.floor((sample + 0.5) * lineLength / sampleCount);
        if (!matches(start + pixel * pixelStep, reference)) return 0;
      }

      for (let line = 0; line < lineCount; line++) {
        let differentPixels = 0;
        for (let pixel = 0; pixel < lineLength; pixel++) {
          const offset = start + line * lineStep + pixel * pixelStep;
          if (!matches(offset, reference)) differentPixels++;
        }
        if (differentPixels / lineLength > 0.08) return line;
      }
      // This edge color extends across the image, so no content boundary was found.
      return 0;
    };

    const stride = probeWidth * 4;
    const horizontalColor = Math.floor(probeWidth / 2) * 4;
    const verticalColor = Math.floor(probeHeight / 2) * stride;
    const topDepth = borderDepth(0, stride, 4, probeHeight, probeWidth, horizontalColor);
    const bottomDepth = borderDepth(
      (probeHeight - 1) * stride, -stride, 4, probeHeight, probeWidth, horizontalColor,
    );
    const leftDepth = borderDepth(0, 4, stride, probeWidth, probeHeight, verticalColor);
    const rightDepth = borderDepth(
      (probeWidth - 1) * 4, -4, stride, probeWidth, probeHeight, verticalColor,
    );

    const hasHorizontalPair = topDepth > 0 && bottomDepth > 0;
    const hasVerticalPair = leftDepth > 0 && rightDepth > 0;
    if (hasHorizontalPair && hasVerticalPair) {
      if (!matches(horizontalColor, verticalColor)) return fullFrame;
    } else {
      // Allow one probe pixel of rounding for centered bars.
      const hasLetterbox = hasHorizontalPair && Math.abs(topDepth - bottomDepth) <= 1;
      const hasPillarbox = hasVerticalPair && Math.abs(leftDepth - rightDepth) <= 1;
      if (!hasLetterbox && !hasPillarbox) return fullFrame;
    }

    const top = hasHorizontalPair ? topDepth : 0;
    const bottom = probeHeight - (hasHorizontalPair ? bottomDepth : 0);
    const left = hasVerticalPair ? leftDepth : 0;
    const right = probeWidth - (hasVerticalPair ? rightDepth : 0);
    const retainedArea = (right - left) * (bottom - top) / (probeWidth * probeHeight);
    if (left >= right || top >= bottom ||
        retainedArea < 0.25 || retainedArea > 0.92) {
      return fullFrame;
    }

    const sx = Math.floor(left * width / probeWidth);
    const sy = Math.floor(top * height / probeHeight);
    return {
      sx,
      sy,
      sw: Math.ceil(right * width / probeWidth) - sx,
      sh: Math.ceil(bottom * height / probeHeight) - sy,
    };
  } catch {
    return fullFrame;
  }
}

function getExportLayout({ sw, sh }, numColors, showHex) {
  const maxDimension = 2400;
  const maxPixels = 12_000_000;
  const aspect = sh / sw;
  const maxWidth = Math.max(1, Math.floor(Math.min(sw, maxDimension, maxDimension / aspect)));
  const numRows = Math.ceil(numColors / Math.min(7, maxWidth));
  const colsPerRow = Math.ceil(numColors / numRows);

  const layoutAtWidth = (drawW) => {
    const drawH = Math.max(1, Math.min(maxDimension, Math.round(drawW * aspect)));
    const blockGap = Math.min(12, (drawW - colsPerRow) * 0.08 / colsPerRow);
    const blockWidth = Math.floor((drawW - (colsPerRow - 1) * blockGap) / colsPerRow);
    const blockHeight = Math.floor(blockWidth * 1.2);
    const padding = Math.max(1, Math.floor(drawW * 0.06));
    const titleSpace = Math.max(3, Math.floor(drawW * 0.12));
    const nameFontSize = Math.max(1, Math.min(48, Math.floor(blockWidth * 0.22)));
    const hexFontSize = Math.max(1, Math.min(36, Math.floor(blockWidth * 0.18)));
    const nameBaseline = Math.ceil(nameFontSize * 1.25);
    const hexBaseline = nameBaseline + Math.ceil(hexFontSize * 1.4);
    const rowHeight = blockHeight + (showHex ? hexBaseline : nameBaseline) + nameFontSize;
    const footerSpace = Math.max(3, Math.min(60, Math.floor(drawW * 0.12)));
    return {
      drawW, drawH, padding, titleSpace, colsPerRow, blockGap, blockWidth,
      blockHeight, nameFontSize, hexFontSize, nameBaseline, hexBaseline,
      rowHeight, footerSpace,
      canvasWidth: drawW + padding * 2,
      canvasHeight: drawH + padding + titleSpace + numRows * rowHeight + footerSpace,
    };
  };

  let layout = layoutAtWidth(maxWidth);
  if (layout.canvasWidth * layout.canvasHeight <= maxPixels) return layout;

  // Fit the complete composition, including the swatch rows and their labels.
  let low = colsPerRow;
  let high = maxWidth - 1;
  while (low <= high) {
    const width = Math.floor((low + high) / 2);
    const candidate = layoutAtWidth(width);
    if (candidate.canvasWidth * candidate.canvasHeight <= maxPixels) {
      layout = candidate;
      low = width + 1;
    } else {
      high = width - 1;
    }
  }
  if (layout.canvasWidth * layout.canvasHeight > maxPixels) {
    throw new Error("The generated image exceeds the safe export size");
  }
  return layout;
}

/**
 * Generates and downloads a cinematic palette image.
 */
async function exportPaletteImage(
  currentPalette,
  DOM,
  showToast,
  SETTINGS = { showHexInExport: true },
) {
  const img = DOM?.previewImage;
  if (!img?.src?.trim() || currentPalette.length === 0) {
    showToast("No collection to export");
    return false;
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Font loading failure should not block an otherwise valid export.
    }
  }

  const ColorUtils = window.ColorUtils;
  const WA_CREAM = "#FDF5E6";
  const WA_BROWN = "#5D4037";
  const numColors = currentPalette.length;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || img.complete === false || !(img.naturalWidth > 0 && img.naturalHeight > 0)) {
    throw new Error("The preview image is not ready to export");
  }
  const imageRegion = getImageDrawRegion(img);
  const {
    drawW, drawH, padding, titleSpace, colsPerRow, blockGap, blockWidth,
    blockHeight, nameFontSize, hexFontSize, nameBaseline, hexBaseline,
    rowHeight, footerSpace, canvasWidth, canvasHeight,
  } = getExportLayout(imageRegion, numColors, SETTINGS.showHexInExport);

  canvas.width = canvasWidth;
  canvas.height = canvasHeight;

  ctx.fillStyle = WA_CREAM;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = WA_BROWN;
  ctx.lineWidth = 1;
  const borderInset = Math.min(5, padding / 3);
  ctx.strokeRect(borderInset, borderInset, canvas.width - 2 * borderInset, canvas.height - 2 * borderInset);
  const innerInset = borderInset * 3;
  ctx.lineWidth = Math.min(3, padding / 3);
  ctx.strokeRect(innerInset, innerInset, canvas.width - 2 * innerInset, canvas.height - 2 * innerInset);

  ctx.drawImage(
    img,
    imageRegion.sx,
    imageRegion.sy,
    imageRegion.sw,
    imageRegion.sh,
    padding,
    padding,
    drawW,
    drawH,
  );
  ctx.lineWidth = 1;
  ctx.strokeRect(padding, padding, drawW, drawH);

  ctx.fillStyle = WA_BROWN;
  ctx.textAlign = "center";
  const titleFontSize = Math.max(1, Math.floor(drawW * 0.04));
  ctx.font = `italic ${titleFontSize}px "Poiret One", cursive, serif`;
  ctx.fillText(
    "A VibePalette Collection",
    canvas.width / 2,
    padding + drawH + titleSpace * 0.5,
    drawW,
  );

  ctx.beginPath();
  ctx.moveTo(canvas.width * 0.3, padding + drawH + titleSpace * 0.7);
  ctx.lineTo(canvas.width * 0.7, padding + drawH + titleSpace * 0.7);
  ctx.stroke();

  const paletteStartY = padding + drawH + titleSpace;

  currentPalette.forEach((rgb, i) => {
    const row = Math.floor(i / colsPerRow);
    const col = i % colsPerRow;
    const itemsInThisRow = Math.min(colsPerRow, numColors - row * colsPerRow);
    const rowWidth =
      itemsInThisRow * blockWidth + (itemsInThisRow - 1) * blockGap;
    const rowStartX = (canvasWidth - rowWidth) / 2;

    const x = rowStartX + col * (blockWidth + blockGap);
    const y = paletteStartY + row * rowHeight;

    const hex = ColorUtils.rgbToHex(rgb[0], rgb[1], rgb[2]);
    const colorName = ColorUtils.getColorName(rgb);

    ctx.fillStyle = hex;
    ctx.fillRect(x, y, blockWidth, blockHeight);
    ctx.strokeStyle = WA_BROWN;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, blockWidth, blockHeight);

    ctx.fillStyle = WA_BROWN;
    ctx.font = `bold ${nameFontSize}px "Didact Gothic", sans-serif`;
    ctx.fillText(colorName.toUpperCase(), x + blockWidth / 2, y + blockHeight + nameBaseline, blockWidth);

    if (SETTINGS.showHexInExport) {
      ctx.font = `${hexFontSize}px "Courier New", monospace`;
      ctx.fillText(hex, x + blockWidth / 2, y + blockHeight + hexBaseline, blockWidth);
    }
  });

  const footerFontSize = Math.max(1, Math.floor(footerSpace / 5));
  ctx.font = `bold ${footerFontSize}px "Didact Gothic", sans-serif`;
  ctx.fillText(
    `EXTRACTED ${new Date().toLocaleDateString().toUpperCase()} \u2022 POS. ${Math.floor(Math.random() * 9000 + 1000)}`,
    canvas.width / 2,
    canvas.height - footerSpace * 0.4,
    drawW,
  );

  const filename = `vibepalette-collector-no${Date.now()}.png`;
  if (typeof canvas.toBlob === "function") {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error("PNG encoding failed")),
        "image/png",
      );
    });
    downloadBlob(blob, filename);
  } else {
    const url = canvas.toDataURL("image/png");
    if (!/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(url)) {
      throw new Error("PNG encoding failed");
    }
    downloadUrl(url, filename);
  }
  showToast("Collection Exported!");
  return true;
}

// Global namespace for extension use
if (typeof window !== "undefined") {
  window.Export = {
    exportPalette,
    sharePalette,
    exportAsCSS,
    exportAsJSON,
    exportPaletteImage,
    downloadTextFile,
    getImageDrawRegion,
  };
}

// Export for Vitest
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    exportPalette,
    sharePalette,
    exportAsCSS,
    exportAsJSON,
    exportPaletteImage,
    downloadTextFile,
    getImageDrawRegion,
  };
}
