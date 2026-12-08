# VibePalette Privacy Policy

Effective date: December 8, 2026

VibePalette processes color information locally in the browser. It does not
sell personal data, use analytics or advertising SDKs, or send captured page
content to the developer or to a remote service.

## Data the extension handles

- **Visible tab screenshot:** created only after the user opens VibePalette or
  requests another capture. The screenshot is held temporarily in the popup's
  memory to extract colors and is not written to extension storage.
- **Preferences:** color count, display/export format (HEX, RGB, HSL, OKLCH;
  PNG, CSS, Tailwind v4, JSON, DTCG), theme, and image-label preference are
  stored in `chrome.storage.sync`. If browser sync is enabled, the browser
  vendor may synchronize those preferences through the user's browser account.
  Tab captures do not write palette history automatically to extension storage.
- **Exports and clipboard:** an export is saved only when the user requests it.
  Copy and Share place user-requested text on the clipboard. Share creates a
  Coolors URL from hexadecimal colors but does not open it or send it over the
  network.

## Permissions

- `activeTab` is used to capture the currently visible tab after a user action.
- `storage` is used for the user preferences described above.

VibePalette does not request host permissions, run content scripts, or access
pages in the background.

## Retention and deletion

Users can delete VibePalette's stored data (including any legacy local data from
earlier versions) through their browser's extension/site-data controls or by
uninstalling the extension. Exported files and clipboard contents remain under
the user's control outside the extension.

## Changes and contact

Material changes will be recorded in this repository before a corresponding
extension release. Questions can be opened at
<https://github.com/sickn33/VibePalette/issues> without including sensitive page
content or screenshots.
