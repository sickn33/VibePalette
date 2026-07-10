# VibePalette Privacy Policy

Effective date: July 10, 2026

VibePalette processes color information locally in the browser. It does not
sell personal data, use analytics or advertising SDKs, or send captured page
content to the developer or to a remote service.

## Data the extension handles

- **Visible tab screenshot:** created only after the user opens VibePalette or
  requests another capture. The screenshot is held temporarily in the popup's
  memory to extract colors and is not written to extension storage.
- **Palette history:** up to five recent palettes, containing RGB color values
  and timestamps, are stored in `chrome.storage.local`. Page URLs, page titles,
  and screenshots are not included.
- **Preferences:** color count, display/export format, theme, and image-label
  preference are stored in `chrome.storage.sync`. If browser sync is enabled,
  the browser vendor may synchronize those preferences through the user's
  browser account.
- **Exports and clipboard:** an export is saved only when the user requests it.
  Copy and Share place user-requested text on the clipboard. Share creates a
  Coolors URL from hexadecimal colors but does not open it or send it over the
  network.

## Permissions

- `activeTab` is used to capture the currently visible tab after a user action.
- `storage` is used for the preferences and palette history described above.

VibePalette does not request host permissions, run content scripts, or access
pages in the background.

## Retention and deletion

Palette history is limited to five entries. Users can delete VibePalette's
stored data through their browser's extension/site-data controls or by
uninstalling the extension. Exported files and clipboard contents remain under
the user's control outside the extension.

## Changes and contact

Material changes will be recorded in this repository before a corresponding
extension release. Questions can be opened at
<https://github.com/sickn33/VibePalette/issues> without including sensitive page
content or screenshots.
