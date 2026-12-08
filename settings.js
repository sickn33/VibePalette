/**
 * VIBEPALETTE - SETTINGS & PERSISTENCE
 * Handles user preferences and palette history
 */

/**
 * ============================================
 * SETTINGS STATE - User preferences
 * ============================================
 */
const DEFAULT_SETTINGS = Object.freeze({
  colorCount: 10,
  colorFormat: "hex",
  exportFormat: "png",
  showHexInExport: true,
  theme: "system", // 'system', 'light', or 'dark'
});

const SETTINGS = { ...DEFAULT_SETTINGS };

const MAX_HISTORY_SIZE = 5;
const MIN_COLOR_COUNT = 5;
const MAX_COLOR_COUNT = 10;
let paletteHistory = [];
let historySaveQueue = Promise.resolve();
let savedSettings;
let settingsSaveQueue = Promise.resolve();

const VALID_COLOR_FORMATS = new Set(["hex", "rgb", "hsl", "oklch"]);
const VALID_EXPORT_FORMATS = new Set(["png", "css", "json", "tailwind", "dtcg"]);
const VALID_THEMES = new Set(["system", "light", "dark"]);

function normalizeSettings(candidate = {}) {
  const value = candidate && typeof candidate === "object" ? candidate : {};
  const requestedCount = Number(value.colorCount);
  const colorCount = Number.isFinite(requestedCount)
    ? Math.max(
        MIN_COLOR_COUNT,
        Math.min(MAX_COLOR_COUNT, Math.round(requestedCount)),
      )
    : DEFAULT_SETTINGS.colorCount;

  return {
    colorCount,
    colorFormat: VALID_COLOR_FORMATS.has(value.colorFormat)
      ? value.colorFormat
      : DEFAULT_SETTINGS.colorFormat,
    exportFormat: VALID_EXPORT_FORMATS.has(value.exportFormat)
      ? value.exportFormat
      : DEFAULT_SETTINGS.exportFormat,
    showHexInExport:
      typeof value.showHexInExport === "boolean"
        ? value.showHexInExport
        : DEFAULT_SETTINGS.showHexInExport,
    theme: VALID_THEMES.has(value.theme) ? value.theme : DEFAULT_SETTINGS.theme,
  };
}

function normalizeColor(color) {
  if (!Array.isArray(color) || color.length < 3) return null;
  const normalized = color.slice(0, 3).map(Number);
  if (normalized.some((channel) => !Number.isFinite(channel))) return null;
  return normalized.map((channel) =>
    Math.max(0, Math.min(255, Math.round(channel))),
  );
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .slice(0, MAX_HISTORY_SIZE * 4)
    .map((entry) => {
      if (!entry || typeof entry !== "object" || !Array.isArray(entry.colors)) {
        return null;
      }
      const colors = entry.colors.map(normalizeColor).filter(Boolean);
      if (colors.length === 0) return null;
      const timestamp = Number(entry.timestamp);
      return {
        timestamp: Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : 0,
        colors,
      };
    })
    .filter(Boolean)
    .slice(0, MAX_HISTORY_SIZE);
}

function clampSettings() {
  Object.assign(SETTINGS, normalizeSettings(SETTINGS));
}

/**
 * Load settings from Chrome storage
 */
async function loadSettings(logger = console) {
  Object.assign(SETTINGS, DEFAULT_SETTINGS);
  savedSettings = undefined;
  try {
    const stored = await chrome.storage.sync.get(["vibepaletteSettings"]);
    savedSettings = normalizeSettings(stored?.vibepaletteSettings);
    Object.assign(SETTINGS, savedSettings);
  } catch (error) {
    if (logger.warn)
      logger.warn("Could not load settings - using defaults:", error);
  }
}

/**
 * Save settings to Chrome storage
 */
async function saveSettings(logger = console) {
  clampSettings();
  const snapshot = { ...SETTINGS };
  settingsSaveQueue = settingsSaveQueue.then(async () => {
    if (Object.keys(snapshot).every((key) => snapshot[key] === savedSettings?.[key])) {
      return true;
    }

    try {
      await chrome.storage.sync.set({ vibepaletteSettings: snapshot });
      savedSettings = snapshot;
      return true;
    } catch (error) {
      logger.warn?.("Could not save settings:", error);
      return false;
    }
  });
  return settingsSaveQueue;
}

/**
 * Apply current settings to UI elements
 */
function applySettingsToUI(DOM) {
  // Color count slider
  if (DOM.colorCountSlider) {
    DOM.colorCountSlider.value = SETTINGS.colorCount;
  }
  if (DOM.colorCountValue) {
    DOM.colorCountValue.textContent = SETTINGS.colorCount;
  }

  // Color format radio buttons
  const formatRadio = document.querySelector(
    `input[name="color-format"][value="${SETTINGS.colorFormat}"]`,
  );
  if (formatRadio) {
    formatRadio.checked = true;
  }

  // Export format radio buttons
  const exportRadio = document.querySelector(
    `input[name="export-format"][value="${SETTINGS.exportFormat}"]`,
  );
  if (exportRadio) {
    exportRadio.checked = true;
  }

  // Update image export options visibility
  const imageExportOptions = document.getElementById("image-export-options");
  if (imageExportOptions) {
    imageExportOptions.hidden = SETTINGS.exportFormat !== "png";
  }

  // Export options checkbox
  if (DOM.showHexInExport) {
    DOM.showHexInExport.checked = SETTINGS.showHexInExport;
  }

  // Theme radio buttons
  const themeRadio = document.querySelector(
    `input[name="theme"][value="${SETTINGS.theme}"]`,
  );
  if (themeRadio) {
    themeRadio.checked = true;
  }
  applyTheme();
}

/**
 * Apply theme to body
 */
function applyTheme() {
  document.body.classList.remove("theme-light", "theme-dark");
  if (SETTINGS.theme === "light") {
    document.body.classList.add("theme-light");
  } else if (SETTINGS.theme === "dark") {
    document.body.classList.add("theme-dark");
  }
}

/**
 * Load palette history from Chrome storage
 */
async function loadPaletteHistory(logger = console) {
  try {
    const stored = await chrome.storage.local.get(["vibepaletteHistory"]);
    paletteHistory = normalizeHistory(stored && stored.vibepaletteHistory);
  } catch (error) {
    if (logger.warn)
      logger.warn(
        "Could not load palette history - using empty history:",
        error,
      );
    paletteHistory = [];
  }
}

/**
 * Save current palette to history
 */
async function savePaletteToHistory(currentPalette, logger = console) {
  if (!Array.isArray(currentPalette) || currentPalette.length === 0) return;

  const colors = currentPalette.map(normalizeColor).filter(Boolean);
  if (colors.length === 0) return;

  const entry = { timestamp: Date.now(), colors };
  historySaveQueue = historySaveQueue.then(async () => {
    const nextHistory = [entry, ...normalizeHistory(paletteHistory)].slice(
      0,
      MAX_HISTORY_SIZE,
    );
    try {
      await chrome.storage.local.set({ vibepaletteHistory: nextHistory });
      paletteHistory = nextHistory;
    } catch (error) {
      if (logger.warn) logger.warn("Could not save palette history:", error);
    }
  });
  return historySaveQueue;
}

// Global namespace for extension use
if (typeof window !== "undefined") {
  window.Settings = {
    SETTINGS,
    loadSettings,
    saveSettings,
    applySettingsToUI,
    applyTheme,
    loadPaletteHistory,
    savePaletteToHistory,
    getPaletteHistory: () => paletteHistory,
    clampSettings,
    normalizeSettings,
    normalizeHistory,
  };
}

// Export for Vitest
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SETTINGS,
    loadSettings,
    saveSettings,
    applySettingsToUI,
    applyTheme,
    loadPaletteHistory,
    savePaletteToHistory,
    getPaletteHistory: () => paletteHistory,
    clampSettings,
    normalizeSettings,
    normalizeHistory,
    DEFAULT_SETTINGS,
  };
}
