/* ============================================
   VIBEPALETTE - POPUP SCRIPT (Orchestrator)
   Chrome Extension for Screen Color Extraction
   ============================================ */

/**
 * ============================================
 * CONFIGURATION & CONSTANTS
 * ============================================
 */
const CONFIG = {
  // Number of colors to extract from the screenshot
  COLOR_COUNT: 10,

  // Toast notification display duration (ms)
  TOAST_DURATION: 2000,

  // Thresholds for filtering out near-white/black colors
  WHITE_THRESHOLD: 240,
  BLACK_THRESHOLD: 20,

  // Minimum saturation to be considered a "colorful" color (0-1)
  MIN_SATURATION_COLORFUL: 0.08,

  // Minimum distance between selected colors (lower = more similar colors allowed)
  MIN_COLOR_DISTANCE: 35,

  // Enable debug logging (set to false for production)
  DEBUG: false,

  // Grid sampling configuration
  GRID_COLS: 10,
  GRID_ROWS: 8,
  // Sky sampling configuration
  SKY_START_Y_RATIO: 0.15,
  SKY_END_Y_RATIO: 0.35,
};

/**
 * Debug logger
 */
const logger = {
  log: (...args) => CONFIG.DEBUG && console.log("[VibePalette]", ...args),
  warn: (...args) => CONFIG.DEBUG && console.warn("[VibePalette]", ...args),
  error: (...args) => console.error("[VibePalette]", ...args),
};

/**
 * ============================================
 * DOM ELEMENT REFERENCES
 * ============================================
 */
const DOM = {
  imageContainer: document.getElementById("image-container"),
  previewImage: document.getElementById("preview-image"),
  recaptureButton: document.getElementById("recapture-button"),
  paletteContainer: document.getElementById("palette-container"),
  colorGrid: document.getElementById("color-grid"),
  exportButton: document.getElementById("export-button"),
  copyPaletteButton: document.getElementById("copy-palette-button"),
  shareButton: document.getElementById("share-button"),
  loading: document.getElementById("loading"),
  errorState: document.getElementById("error-state"),
  toast: document.getElementById("toast"),
  // Settings elements
  settingsButton: document.getElementById("settings-button"),
  settingsOverlay: document.getElementById("settings-overlay"),
  settingsClose: document.getElementById("settings-close"),
  colorCountSlider: document.getElementById("color-count-slider"),
  colorCountValue: document.getElementById("color-count-value"),
  showHexInExport: document.getElementById("show-hex-in-export"),
  eyedropperCursor: document.getElementById("eyedropper-cursor"),
  statusAnnouncer: document.getElementById("status-announcer"),
};

/**
 * ============================================
 * SHARED RESOURCES
 * ============================================
 */
const sharedCanvas =
  typeof document !== "undefined" ? document.createElement("canvas") : null;
const sharedCtx = sharedCanvas
  ? sharedCanvas.getContext("2d", { willReadFrequently: true })
  : null;

/**
 * ============================================
 * STATE - Current extracted palette
 * ============================================
 */
let currentPalette = [];
let cachedFilteredPalette = [];
let settingsHideTimer = null;
let toastHideTimer = null;
let captureRequestId = 0;
let lastFocusedElement = null;
const keyboardPickerPosition = { x: 0.5, y: 0.5 };

/**
 * ============================================
 * UI UTILITIES
 * ============================================
 */

function showToast(message = "Palette Updated") {
  if (!DOM.toast) return;
  if (toastHideTimer) clearTimeout(toastHideTimer);
  const toastText = DOM.toast.querySelector(".toast-text");
  if (toastText) toastText.textContent = message;

  DOM.toast.classList.add("show");

  toastHideTimer = setTimeout(() => {
    DOM.toast.classList.remove("show");
    toastHideTimer = null;
  }, CONFIG.TOAST_DURATION);
}

function announceStatus(message) {
  if (DOM.statusAnnouncer) DOM.statusAnnouncer.textContent = message;
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    logger.error("Failed to copy to clipboard:", err);
    return false;
  }
}

// Make copyToClipboard global for other modules
window.copyToClipboard = copyToClipboard;

function showLoadingState() {
  const shouldMoveFocus =
    DOM.imageContainer?.contains(document.activeElement) ||
    DOM.paletteContainer?.contains(document.activeElement);
  DOM.imageContainer.classList.add("hidden");
  DOM.paletteContainer.classList.add("hidden");
  DOM.errorState.classList.add("hidden");
  DOM.loading.classList.remove("hidden");
  announceStatus("Capturing colors");
  if (shouldMoveFocus) DOM.loading.focus();
}

function showResultState() {
  const shouldMoveFocus = document.activeElement === DOM.loading;
  DOM.loading.classList.add("hidden");
  DOM.errorState.classList.add("hidden");
  DOM.imageContainer.classList.remove("hidden");
  DOM.paletteContainer.classList.remove("hidden");
  announceStatus(`${currentPalette.length} colors ready`);
  if (shouldMoveFocus) {
    (DOM.colorGrid.querySelector(".color-block") || DOM.recaptureButton)?.focus();
  }
}

function showErrorState(message = "Cannot capture this page") {
  const shouldMoveFocus = document.activeElement === DOM.loading;
  DOM.loading.classList.add("hidden");
  DOM.imageContainer.classList.add("hidden");
  DOM.paletteContainer.classList.add("hidden");
  DOM.errorState.classList.remove("hidden");
  const errorText = DOM.errorState.querySelector(".error-text");
  if (errorText) errorText.textContent = message;
  const errorHint = DOM.errorState.querySelector(".error-hint");
  if (errorHint)
    errorHint.textContent =
      "Open a standard webpage, then click VibePalette again.";
  announceStatus(message);
  if (shouldMoveFocus) DOM.errorState.focus();
}

function openSettings() {
  if (settingsHideTimer) {
    clearTimeout(settingsHideTimer);
    settingsHideTimer = null;
  }
  lastFocusedElement = document.activeElement;
  DOM.settingsOverlay.hidden = false;
  DOM.settingsOverlay.classList.remove("hidden");
  DOM.settingsOverlay.classList.add("show");
  DOM.settingsOverlay.setAttribute("aria-hidden", "false");
  DOM.settingsClose?.focus();
}

function closeSettings() {
  if (!DOM.settingsOverlay || DOM.settingsOverlay.classList.contains("hidden")) {
    return;
  }
  DOM.settingsOverlay.classList.remove("show");
  DOM.settingsOverlay.setAttribute("aria-hidden", "true");
  if (settingsHideTimer) clearTimeout(settingsHideTimer);
  settingsHideTimer = setTimeout(() => {
    DOM.settingsOverlay.hidden = true;
    DOM.settingsOverlay.classList.add("hidden");
    settingsHideTimer = null;
  }, 100);
  if (lastFocusedElement?.isConnected) lastFocusedElement.focus();
  lastFocusedElement = null;
}

function isSettingsOpen() {
  return Boolean(
    DOM.settingsOverlay &&
      !DOM.settingsOverlay.classList.contains("hidden") &&
      DOM.settingsOverlay.classList.contains("show"),
  );
}

function trapSettingsFocus(event) {
  if (event.key !== "Tab" || !isSettingsOpen()) return;
  const focusable = Array.from(
    DOM.settingsOverlay.querySelectorAll(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => !element.disabled && !element.hidden);
  if (focusable.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * ============================================
 * PALETTE RENDERING
 * ============================================
 */

function createColorBlock(rgb) {
  const ColorUtils = window.ColorUtils;
  const Settings = window.Settings;
  const hex = ColorUtils.rgbToHex(rgb[0], rgb[1], rgb[2]);
  const displayValue = ColorUtils.formatColor(
    rgb,
    Settings.SETTINGS.colorFormat,
  );
  const colorName = ColorUtils.getColorName(rgb);

  const block = document.createElement("button");
  block.type = "button";
  block.className = "color-block";
  block.setAttribute("data-rgb", JSON.stringify(rgb));
  block.setAttribute("title", `${colorName}\n${displayValue}\nClick to copy`);
  block.setAttribute("aria-label", `Copy ${colorName} ${displayValue}`);

  const swatch = document.createElement("div");
  swatch.className = "color-swatch";
  swatch.style.backgroundColor = hex;

  const nameLabel = document.createElement("span");
  nameLabel.className = "color-name";
  nameLabel.textContent = colorName;

  const valueLabel = document.createElement("span");
  valueLabel.className = "color-hex";
  valueLabel.textContent = displayValue;

  block.appendChild(nameLabel);
  block.appendChild(swatch);
  block.appendChild(valueLabel);

  block.addEventListener("click", async () => {
    const ColorUtils = window.ColorUtils;
    const Settings = window.Settings;
    const currentDisplayValue = ColorUtils.formatColor(
      rgb,
      Settings.SETTINGS.colorFormat,
    );
    const success = await copyToClipboard(currentDisplayValue);
    if (success) showToast(`${currentDisplayValue} copied!`);
    else showToast("Could not copy color");
  });

  return block;
}

function renderPalette(palette) {
  currentPalette = palette;
  DOM.colorGrid.innerHTML = "";
  palette.forEach((color) => {
    const block = createColorBlock(color);
    DOM.colorGrid.appendChild(block);
  });
}

function updateColorLabels() {
  const ColorUtils = window.ColorUtils;
  const Settings = window.Settings;
  const blocks = document.querySelectorAll(".color-block");
  blocks.forEach((block) => {
    const rgbData = block.getAttribute("data-rgb");
    if (rgbData) {
      try {
        const rgb = JSON.parse(rgbData);
        const label = block.querySelector(".color-hex");
        if (label) {
          const displayValue = ColorUtils.formatColor(
            rgb,
            Settings.SETTINGS.colorFormat,
          );
          label.textContent = displayValue;
          const colorName = ColorUtils.getColorName(rgb);
          block.setAttribute("title", `Click to copy ${displayValue}`);
          block.setAttribute("aria-label", `Copy ${colorName} ${displayValue}`);
        }
      } catch (err) {
        logger.error("Failed to parse RGB data:", err);
      }
    }
  });
}

/**
 * ============================================
 * IMAGE PROCESSING
 * ============================================
 */

function mapPointerToImagePixel(
  img,
  clientX,
  clientY,
  objectFit = "cover",
) {
  const rect = img?.getBoundingClientRect?.();
  const naturalWidth = Number(img?.naturalWidth);
  const naturalHeight = Number(img?.naturalHeight);
  if (
    !rect ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return null;
  }

  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  if (localX < 0 || localY < 0 || localX > rect.width || localY > rect.height) {
    return null;
  }

  let scaleX = rect.width / naturalWidth;
  let scaleY = rect.height / naturalHeight;
  let offsetX = 0;
  let offsetY = 0;
  if (objectFit === "cover" || objectFit === "contain") {
    const scale =
      objectFit === "cover"
        ? Math.max(scaleX, scaleY)
        : Math.min(scaleX, scaleY);
    const renderedWidth = naturalWidth * scale;
    const renderedHeight = naturalHeight * scale;
    offsetX = (rect.width - renderedWidth) / 2;
    offsetY = (rect.height - renderedHeight) / 2;
    scaleX = scale;
    scaleY = scale;
    if (
      localX < offsetX ||
      localY < offsetY ||
      localX > offsetX + renderedWidth ||
      localY > offsetY + renderedHeight
    ) {
      return null;
    }
  }

  return {
    x: Math.max(
      0,
      Math.min(naturalWidth - 1, Math.floor((localX - offsetX) / scaleX)),
    ),
    y: Math.max(
      0,
      Math.min(naturalHeight - 1, Math.floor((localY - offsetY) / scaleY)),
    ),
  };
}

async function sampleAndCopyPixel(clientX, clientY) {
  if (
    !DOM.previewImage?.src ||
    !DOM.previewImage.complete ||
    !sharedCanvas ||
    !sharedCtx ||
    sharedCanvas.width === 0
  ) {
    return false;
  }

  const objectFit = getComputedStyle(DOM.previewImage).objectFit || "fill";
  const point = mapPointerToImagePixel(
    DOM.previewImage,
    clientX,
    clientY,
    objectFit,
  );
  if (!point) return false;

  try {
    const pixel = sharedCtx.getImageData(point.x, point.y, 1, 1).data;
    const rgb = [pixel[0], pixel[1], pixel[2]];
    const ColorUtils = window.ColorUtils;
    const Settings = window.Settings;
    const value = ColorUtils.formatColor(rgb, Settings.SETTINGS.colorFormat);
    if (await copyToClipboard(value)) {
      showToast(`${ColorUtils.getColorName(rgb)}: ${value} copied!`);
      return true;
    }
    showToast("Could not copy color");
  } catch (error) {
    logger.error("Could not sample image pixel:", error);
    showToast("Could not sample this pixel");
  }
  return false;
}

function updateKeyboardPickerCursor() {
  if (!DOM.eyedropperCursor) return;
  DOM.eyedropperCursor.hidden = false;
  DOM.eyedropperCursor.style.left = `${keyboardPickerPosition.x * 100}%`;
  DOM.eyedropperCursor.style.top = `${keyboardPickerPosition.y * 100}%`;
}

function extractAndRenderColors(img) {
  try {
    const ColorUtils = window.ColorUtils;
    const Settings = window.Settings;
    const imgWidth = img.naturalWidth;
    const imgHeight = img.naturalHeight;

    if (!sharedCanvas || !sharedCtx || imgWidth < 1 || imgHeight < 1) {
      throw new Error("The captured image is not ready for color extraction");
    }

    sharedCanvas.width = imgWidth;
    sharedCanvas.height = imgHeight;
    sharedCtx.drawImage(img, 0, 0);

    // DELEGATE EXTRACTION TO COLOR-UTILS
    // This allows simulation testing (without browser).
    const allColors = ColorUtils.extractPalette(
      sharedCtx,
      imgWidth,
      imgHeight,
      CONFIG,
    );

    const deduplicated = ColorUtils.deduplicateColors(allColors, 20);
    let filtered = ColorUtils.filterExtremeColors(
      deduplicated,
      CONFIG.WHITE_THRESHOLD,
      CONFIG.BLACK_THRESHOLD,
    );
    if (filtered.length < Settings.SETTINGS.colorCount) filtered = deduplicated;

    cachedFilteredPalette = filtered;
    const finalPalette = ColorUtils.selectDiversePalette(
      filtered,
      Settings.SETTINGS.colorCount,
      {
        minSaturationColorful: CONFIG.MIN_SATURATION_COLORFUL,
        minColorDistance: CONFIG.MIN_COLOR_DISTANCE,
        logger,
      },
    );

    renderPalette(finalPalette);
    Settings.savePaletteToHistory(finalPalette, logger);
    showResultState();
  } catch (error) {
    logger.error("Error extracting colors:", error);
    showErrorState("Error extracting colors");
  }
}

function reselectFromCache() {
  const ColorUtils = window.ColorUtils;
  const Settings = window.Settings;
  if (cachedFilteredPalette.length === 0) return;
  const finalPalette = ColorUtils.selectDiversePalette(
    cachedFilteredPalette,
    Settings.SETTINGS.colorCount,
    {
      minSaturationColorful: CONFIG.MIN_SATURATION_COLORFUL,
      minColorDistance: CONFIG.MIN_COLOR_DISTANCE,
      logger,
    },
  );
  renderPalette(finalPalette);
}

function captureScreenshot() {
  const requestId = ++captureRequestId;
  showLoadingState();
  chrome.runtime.sendMessage({ action: "captureScreen" }, (response) => {
    if (requestId !== captureRequestId) return;
    if (chrome.runtime.lastError) {
      logger.warn("Runtime error:", chrome.runtime.lastError.message);
      showErrorState("Cannot capture this page");
      return;
    }
    if (
      !response ||
      response.error ||
      typeof response.dataUrl !== "string" ||
      !response.dataUrl.startsWith("data:image/png")
    ) {
      logger.warn(
        "Capture error:",
        response ? response.error : "No response from background",
      );
      showErrorState("Cannot capture this page");
      return;
    }
    let handled = false;
    const handleLoad = () => {
      if (handled || requestId !== captureRequestId) return;
      handled = true;
      setTimeout(() => {
        if (requestId === captureRequestId) {
          extractAndRenderColors(DOM.previewImage);
        }
      }, 0);
    };
    DOM.previewImage.onload = () => {
      handleLoad();
    };
    DOM.previewImage.onerror = () => {
      if (requestId !== captureRequestId) return;
      handled = true;
      logger.error("Error loading screenshot");
      showErrorState("Error loading screenshot");
    };
    DOM.previewImage.src = response.dataUrl;
    if (DOM.previewImage.complete && DOM.previewImage.naturalWidth > 0) {
      handleLoad();
    }
  });
}

/**
 * ============================================
 * ORCHESTRATION & EVENT HANDLERS
 * ============================================
 */

function init() {
  const Settings = window.Settings;
  const Export = window.Export;

  // 1. Settings listeners
  if (DOM.settingsButton) {
    DOM.settingsButton.addEventListener("click", openSettings);
  }
  if (DOM.settingsClose) {
    DOM.settingsClose.addEventListener("click", closeSettings);
  }
  if (DOM.settingsOverlay) {
    DOM.settingsOverlay.addEventListener("click", (e) => {
      if (e.target === DOM.settingsOverlay) closeSettings();
    });
  }
  if (DOM.colorCountSlider) {
    DOM.colorCountSlider.addEventListener("input", (e) => {
      const val = parseInt(e.target.value, 10);
      Settings.SETTINGS.colorCount = val;
      Settings.clampSettings?.();
      if (DOM.colorCountValue)
        DOM.colorCountValue.textContent = Settings.SETTINGS.colorCount;
      Settings.saveSettings(logger);
      reselectFromCache();
    });
  }
  document.querySelectorAll('input[name="color-format"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.colorFormat = e.target.value;
      Settings.saveSettings(logger);
      updateColorLabels();
    });
  });
  document.querySelectorAll('input[name="export-format"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.exportFormat = e.target.value;
      Settings.saveSettings(logger);
      const opt = document.getElementById("image-export-options");
      if (opt) opt.hidden = e.target.value !== "png";
    });
  });
  if (DOM.showHexInExport) {
    DOM.showHexInExport.addEventListener("change", (e) => {
      Settings.SETTINGS.showHexInExport = e.target.checked;
      Settings.saveSettings(logger);
    });
  }
  document.querySelectorAll('input[name="theme"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.theme = e.target.value;
      Settings.saveSettings(logger);
      Settings.applyTheme();
    });
  });

  // 2. Action buttons
  DOM.recaptureButton.addEventListener("click", (e) => {
    e.stopPropagation();
    captureScreenshot();
  });
  DOM.exportButton.addEventListener("click", () =>
    Export.exportPalette(currentPalette, Settings.SETTINGS, DOM, showToast),
  );
  if (DOM.copyPaletteButton) {
    DOM.copyPaletteButton.addEventListener("click", async () => {
      if (currentPalette.length === 0) {
        showToast("No palette to copy");
        return;
      }
      const ColorUtils = window.ColorUtils;
      const colors = currentPalette.map((rgb) =>
        ColorUtils.formatColor(rgb, Settings.SETTINGS.colorFormat),
      );
      if (await copyToClipboard(colors.join("\n"))) {
        showToast(`${colors.length} colors copied!`);
      } else {
        showToast("Could not copy palette");
      }
    });
  }
  if (DOM.shareButton) {
    DOM.shareButton.addEventListener("click", async () => {
      const ColorUtils = window.ColorUtils;
      await Export.sharePalette(
        currentPalette,
        ColorUtils,
        copyToClipboard,
        showToast,
      );
    });
  }

  // 3. Eyedropper
  DOM.previewImage.style.cursor = "crosshair";
  DOM.previewImage.addEventListener("click", async (e) => {
    const rect = DOM.previewImage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      keyboardPickerPosition.x = Math.max(
        0,
        Math.min(1, (e.clientX - rect.left) / rect.width),
      );
      keyboardPickerPosition.y = Math.max(
        0,
        Math.min(1, (e.clientY - rect.top) / rect.height),
      );
      updateKeyboardPickerCursor();
    }
    await sampleAndCopyPixel(e.clientX, e.clientY);
  });
  DOM.previewImage.addEventListener("keydown", async (e) => {
    const movementKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
    if (movementKeys.has(e.key)) {
      e.preventDefault();
      const step = e.shiftKey ? 0.1 : 0.02;
      if (e.key === "ArrowLeft") keyboardPickerPosition.x -= step;
      if (e.key === "ArrowRight") keyboardPickerPosition.x += step;
      if (e.key === "ArrowUp") keyboardPickerPosition.y -= step;
      if (e.key === "ArrowDown") keyboardPickerPosition.y += step;
      keyboardPickerPosition.x = Math.max(0, Math.min(1, keyboardPickerPosition.x));
      keyboardPickerPosition.y = Math.max(0, Math.min(1, keyboardPickerPosition.y));
      updateKeyboardPickerCursor();
      return;
    }
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    const rect = DOM.previewImage.getBoundingClientRect();
    await sampleAndCopyPixel(
      rect.left + rect.width * keyboardPickerPosition.x,
      rect.top + rect.height * keyboardPickerPosition.y,
    );
  });

  // 4. Keyboard Shortcuts
  document.addEventListener("keydown", (e) => {
    trapSettingsFocus(e);
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") {
      if (isSettingsOpen()) closeSettings();
      return;
    }
    if (isSettingsOpen()) {
      if (e.altKey && e.code === "KeyS") closeSettings();
      return;
    }
    if (
      e.target.tagName === "INPUT" ||
      e.target.tagName === "TEXTAREA" ||
      e.target.tagName === "SELECT" ||
      e.target.isContentEditable
    )
      return;
    if (!e.altKey) return;
    switch (e.code) {
      case "KeyR":
        e.preventDefault();
        e.stopPropagation();
        captureScreenshot();
        break;
      case "KeyC":
        e.preventDefault();
        e.stopPropagation();
        if (DOM.copyPaletteButton) DOM.copyPaletteButton.click();
        break;
      case "KeyE":
        e.preventDefault();
        e.stopPropagation();
        DOM.exportButton.click();
        break;
      case "KeyS":
        e.preventDefault();
        e.stopPropagation();
        if (DOM.settingsOverlay.classList.contains("hidden")) openSettings();
        else closeSettings();
        break;
    }
  });

  // 5. Initial Load
  Promise.all([
    Settings.loadSettings(logger),
    Settings.loadPaletteHistory(logger),
  ]).then(() => {
    Settings.applySettingsToUI(DOM);
    captureScreenshot();
  });
}

if (typeof document !== "undefined" && typeof process === "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
}

// Export for Vitest
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CONFIG,
    SETTINGS: typeof Settings !== "undefined" ? Settings.SETTINGS : {},
    currentPalette: () => currentPalette,
    init,
    showToast,
    openSettings,
    closeSettings,
    isSettingsOpen,
    mapPointerToImagePixel,
    sampleAndCopyPixel,
    captureScreenshot,
  };
}
