/* ============================================
   VIBEPALETTE - BACKGROUND SERVICE WORKER
   Handles screenshot capture on extension click
   ============================================ */

/**
 * Captures the visible area of the current tab.
 * Called from the popup to get a screenshot.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.action !== "captureScreen") return undefined;

  try {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        sendResponse({
          error: chrome.runtime.lastError.message || "Screen capture failed",
        });
      } else if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image")) {
        sendResponse({ error: "Screen capture returned no image" });
      } else {
        sendResponse({ dataUrl });
      }
    });
  } catch (error) {
    sendResponse({ error: error?.message || "Screen capture failed" });
  }

  // Keep the message channel open for the asynchronous capture callback.
  return true;
});
