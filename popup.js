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
  MAX_ANALYSIS_DIMENSION: 720,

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
  retryButton: document.getElementById("retry-button"),
  toast: document.getElementById("toast"),
  // Settings elements
  settingsButton: document.getElementById("settings-button"),
  settingsOverlay: document.getElementById("settings-overlay"),
  settingsClose: document.getElementById("settings-close"),
  settingsSaveStatus: document.getElementById("settings-save-status"),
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
let cachedCandidates = null;
let toastHideTimer = null;
let captureState = "idle";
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

function hasReadyPalette() {
  return captureState === "ready" && currentPalette.length > 0;
}

function setCaptureState(state) {
  captureState = state;
  for (const button of [DOM.copyPaletteButton, DOM.exportButton, DOM.shareButton]) {
    if (button) button.disabled = !hasReadyPalette();
  }
}

function showLoadingState() {
  const shouldMoveFocus =
    DOM.imageContainer?.contains(document.activeElement) ||
    DOM.paletteContainer?.contains(document.activeElement) ||
    DOM.errorState?.contains(document.activeElement);
  setCaptureState("loading");
  cachedCandidates = null;
  renderPalette([]);
  keyboardPickerPosition.x = 0.5;
  keyboardPickerPosition.y = 0.5;
  if (DOM.eyedropperCursor) DOM.eyedropperCursor.hidden = true;
  DOM.imageContainer.classList.add("hidden");
  DOM.paletteContainer.classList.add("hidden");
  DOM.errorState.classList.add("hidden");
  DOM.loading.classList.remove("hidden");
  announceStatus("Capturing colors");
  if (shouldMoveFocus) DOM.loading.focus();
}

function showResultState() {
  const shouldMoveFocus = document.activeElement === DOM.loading;
  setCaptureState("ready");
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
  setCaptureState("error");
  cachedCandidates = null;
  renderPalette([]);
  DOM.loading.classList.add("hidden");
  DOM.imageContainer.classList.add("hidden");
  DOM.paletteContainer.classList.add("hidden");
  DOM.errorState.classList.remove("hidden");
  const errorText = DOM.errorState.querySelector(".error-text");
  if (errorText) errorText.textContent = message;
  announceStatus(message);
  if (shouldMoveFocus) (DOM.retryButton || DOM.errorState).focus();
}

function openSettings() {
  const dialog = DOM.settingsOverlay;
  if (isSettingsOpen()) return;
  lastFocusedElement = document.activeElement;
  dialog.hidden = false;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  DOM.settingsClose?.focus();
}

function closeSettings() {
  if (!isSettingsOpen()) return;
  const dialog = DOM.settingsOverlay;
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
  dialog.hidden = true;
  if (lastFocusedElement?.isConnected) lastFocusedElement.focus();
  lastFocusedElement = null;
}

function isSettingsOpen() {
  return DOM.settingsOverlay?.hasAttribute("open") ?? false;
}

function trapSettingsFocus(event) {
  if (event.key !== "Tab" || !isSettingsOpen()) return;
  const controls = Array.from(
    DOM.settingsOverlay.querySelectorAll(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => !element.disabled && !element.closest("[hidden]"));
  if (controls.length === 0) {
    event.preventDefault();
    return;
  }
  // A radio group has one Tab stop. Arrow keys move within the group.
  const first = controls[0];
  const last = controls.at(-1);
  const active = document.activeElement;
  const atLastStop = active === last ||
    (last.type === "radio" && active.type === "radio" && active.name === last.name);
  if (event.shiftKey && active === first) {
    event.preventDefault();
    const checked = last.type === "radio" && controls.find(
      (control) => control.type === "radio" && control.name === last.name && control.checked,
    );
    (checked || last).focus();
  } else if (!event.shiftKey && atLastStop) {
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
    if (!hasReadyPalette() || !DOM.colorGrid.contains(block)) return;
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
  DOM.colorGrid.replaceChildren(...palette.map(createColorBlock));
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

function samplePixel(clientX, clientY) {
  if (
    !hasReadyPalette() ||
    !DOM.previewImage?.complete ||
    !sharedCanvas?.width ||
    !sharedCtx
  ) {
    return null;
  }

  const objectFit = getComputedStyle(DOM.previewImage).objectFit || "cover";
  const point = mapPointerToImagePixel(
    DOM.previewImage,
    clientX,
    clientY,
    objectFit,
  );
  if (!point) return null;

  const { data } = sharedCtx.getImageData(point.x, point.y, 1, 1);
  const rgb = [data[0], data[1], data[2]];
  const { formatColor, getColorName } = window.ColorUtils;
  return {
    name: getColorName(rgb),
    value: formatColor(rgb, window.Settings.SETTINGS.colorFormat),
  };
}

async function sampleAndCopyPixel(clientX, clientY) {
  try {
    const color = samplePixel(clientX, clientY);
    if (!color) return false;
    if (await copyToClipboard(color.value)) {
      showToast(`${color.name}: ${color.value} copied!`);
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
    const { naturalWidth: width, naturalHeight: height } = img;
    if (!sharedCanvas || !sharedCtx || !width || !height) {
      throw new Error("The captured image is not ready for color extraction");
    }

    sharedCanvas.width = width;
    sharedCanvas.height = height;
    sharedCtx.drawImage(img, 0, 0);

    const ColorUtils = window.ColorUtils;
    const dimensions = ColorUtils.getAnalysisDimensions(width, height, CONFIG.MAX_ANALYSIS_DIMENSION);
    const canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    const candidates = ColorUtils.extractPaletteCandidates(imageData, CONFIG);
    const fallback = ColorUtils.deduplicateColors(candidates, 20);
    const primary = ColorUtils.filterExtremeColors(
      fallback,
      CONFIG.WHITE_THRESHOLD,
      CONFIG.BLACK_THRESHOLD,
    );
    cachedCandidates = { primary, fallback };
    reselectFromCache();
    if (currentPalette.length === 0) throw new Error("No palette colors found");
    showResultState();
  } catch (error) {
    logger.error("Error extracting colors:", error);
    showErrorState("Error extracting colors");
  }
}

function reselectFromCache() {
  if (!cachedCandidates) return;
  const { primary, fallback } = cachedCandidates;
  const count = Number(DOM.colorCountSlider?.value || window.Settings.SETTINGS.colorCount);
  const palette = window.ColorUtils.selectDiversePalette(
    primary.length >= count ? primary : fallback,
    count,
    {
      minSaturationColorful: CONFIG.MIN_SATURATION_COLORFUL,
      minColorDistance: CONFIG.MIN_COLOR_DISTANCE,
      logger,
    },
  );
  renderPalette(palette);
}

function captureScreenshot() {
  if (captureState === "loading") return;

  showLoadingState();
  try {
    chrome.runtime.sendMessage({ action: "captureScreen" }, (response) => {
      const runtimeError = chrome.runtime.lastError;
      if (
        runtimeError ||
        response?.error ||
        typeof response?.dataUrl !== "string" ||
        !response.dataUrl.startsWith("data:image/png;")
      ) {
        logger.warn("Capture error:", runtimeError?.message || response?.error);
        showErrorState();
        return;
      }

      const image = DOM.previewImage;
      if (image.src === response.dataUrl && image.complete && image.naturalWidth > 0) {
        extractAndRenderColors(image);
        return;
      }
      image.onload = () => {
        image.onload = image.onerror = null;
        extractAndRenderColors(image);
      };
      image.onerror = () => {
        image.onload = image.onerror = null;
        showErrorState("Error loading screenshot");
      };
      image.src = response.dataUrl;
    });
  } catch (error) {
    logger.warn("Capture error:", error);
    showErrorState();
  }
}

/**
 * ============================================
 * ORCHESTRATION & EVENT HANDLERS
 * ============================================
 */

async function init() {
  const Settings = window.Settings;
  const Export = window.Export;
  await Settings.loadSettings(logger);
  Settings.applySettingsToUI(DOM);
  setCaptureState(captureState);

  async function persistSettings() {
    const saved = await Settings.saveSettings(logger);
    const message = saved ? "" : "Could not save settings.";
    if (DOM.settingsSaveStatus) {
      DOM.settingsSaveStatus.textContent = message;
    }
    if (!saved && !isSettingsOpen()) showToast(message);
  }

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
    DOM.settingsOverlay.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeSettings();
    });
  }
  if (DOM.colorCountSlider) {
    DOM.colorCountSlider.addEventListener("input", (e) => {
      if (DOM.colorCountValue) DOM.colorCountValue.textContent = e.target.value;
      if (hasReadyPalette()) reselectFromCache();
    });
    DOM.colorCountSlider.addEventListener("change", (e) => {
      Settings.SETTINGS.colorCount = Number(e.target.value);
      persistSettings();
    });
  }
  document.querySelectorAll('input[name="color-format"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.colorFormat = e.target.value;
      persistSettings();
      updateColorLabels();
    });
  });
  document.querySelectorAll('input[name="export-format"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.exportFormat = e.target.value;
      persistSettings();
      const opt = document.getElementById("image-export-options");
      if (opt) opt.hidden = e.target.value !== "png";
    });
  });
  if (DOM.showHexInExport) {
    DOM.showHexInExport.addEventListener("change", (e) => {
      Settings.SETTINGS.showHexInExport = e.target.checked;
      persistSettings();
    });
  }
  document.querySelectorAll('input[name="theme"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      Settings.SETTINGS.theme = e.target.value;
      persistSettings();
      Settings.applyTheme();
    });
  });

  // 2. Action buttons
  DOM.recaptureButton.addEventListener("click", captureScreenshot);
  DOM.retryButton?.addEventListener("click", captureScreenshot);
  DOM.exportButton.addEventListener("click", () => {
    if (hasReadyPalette()) {
      Export.exportPalette(currentPalette, { ...Settings.SETTINGS }, DOM, showToast);
    }
  });
  if (DOM.copyPaletteButton) {
    DOM.copyPaletteButton.addEventListener("click", async () => {
      if (!hasReadyPalette()) return;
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
      if (!hasReadyPalette()) return;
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
    if (!hasReadyPalette()) return;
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
    if (!hasReadyPalette()) return;
    const movementKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
    const isMovement = movementKeys.has(e.key);
    if (!isMovement && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (isMovement) {
      const step = e.shiftKey ? 0.1 : 0.02;
      if (e.key === "ArrowLeft") keyboardPickerPosition.x -= step;
      if (e.key === "ArrowRight") keyboardPickerPosition.x += step;
      if (e.key === "ArrowUp") keyboardPickerPosition.y -= step;
      if (e.key === "ArrowDown") keyboardPickerPosition.y += step;
      keyboardPickerPosition.x = Math.max(0, Math.min(1, keyboardPickerPosition.x));
      keyboardPickerPosition.y = Math.max(0, Math.min(1, keyboardPickerPosition.y));
      updateKeyboardPickerCursor();
    }
    const rect = DOM.previewImage.getBoundingClientRect();
    const x = rect.left + rect.width * keyboardPickerPosition.x;
    const y = rect.top + rect.height * keyboardPickerPosition.y;
    if (isMovement) {
      try {
        const color = samplePixel(x, y);
        if (color) announceStatus(`${color.name}, ${color.value}`);
      } catch (error) {
        logger.error("Could not sample image pixel:", error);
        announceStatus("Could not sample this pixel");
      }
    } else {
      await sampleAndCopyPixel(x, y);
    }
  });

  // 4. Keyboard Shortcuts
  document.addEventListener("keydown", (e) => {
    trapSettingsFocus(e);
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") {
      if (isSettingsOpen()) {
        e.preventDefault();
        closeSettings();
      }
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
        if (hasReadyPalette()) DOM.copyPaletteButton?.click();
        break;
      case "KeyE":
        e.preventDefault();
        e.stopPropagation();
        if (hasReadyPalette()) DOM.exportButton.click();
        break;
      case "KeyS":
        e.preventDefault();
        e.stopPropagation();
        openSettings();
        break;
    }
  });

  captureScreenshot();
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
