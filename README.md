# VibePalette

**VibePalette 2.1.0** is a Chrome/Edge extension for capturing the current tab
and extracting polished, export-ready color palettes.

![VibePalette logo](icons/icon128.png)

## Features

- 📸 **Instant Capture**: Takes a screenshot of your current tab instantly.
- 🎨 **Real-image palette extraction**: Uses single-buffer bounded analysis,
  stratified anti-aliasing sampling, 12-bit quantized RGB bins, perceptual OKLab
  distance ranking, corner sampling, and support-checked sky sampling.
- 🧭 **Balanced palette selection**: Preserves meaningful color diversity without
  forcing irrelevant hue families.
- 🎬 **Cinematic Export**: Save palettes as framed image exports with balanced
  rows, readable labels, and optional color codes.
- 💻 **Dev-Friendly Exports**:
  - Copy palette colors
  - Share as a Coolors URL
  - Export as PNG, CSS custom properties, Tailwind v4 `@theme`, JSON, or W3C DTCG 2025.10 JSON
- 🔧 **Customizable**:
  - Adjust color count (5-10)
  - Choose formats (HEX, RGB, HSL, OKLCH)
  - Auto, dark, and light themes
- ⌨️ **Keyboard Shortcuts**:
  - `Alt+R`: Recapture
  - `Alt+C`: Copy all colors
  - `Alt+E`: Export
  - `Alt+S`: Settings

## Installation

1. Clone this repository.
2. Open Chrome or Edge and navigate to `chrome://extensions/` or
   `edge://extensions/`.
3. Enable **Developer mode** (top right toggle).
4. Click **Load unpacked**.
5. Select the `VibePalette` folder.

## Technologies

- **Vanilla JavaScript** (No heavy frameworks)
- **Custom palette heuristics** (candidate extraction and ranking)
- **HTML5 Canvas** (for image processing)
- **Vitest & JSDOM** (for automated testing)
- **ImageMagick** (optional locally and required by CI for real-image regressions)

## Project Structure

- `background.js`: Extension background logic.
- `popup.*`: Main extension interface and capture flow.
- `settings.js`: Settings persistence and theme state.
- `export.js`: PNG, CSS, JSON, and share export helpers.
- `fonts/`: Bundled export/UI fonts.
- `icons/`: Extension assets.
- `tests/`: Automated unit, popup, manifest, simulation, and real-image tests.
- `docs/`: Development logs and planning.

## Development

To run tests (Node.js 24+ recommended; ImageMagick required for real-image regression tests):

```bash
npm ci
npm run check
```

To create a validated unpacked-store ZIP in `dist/`:

```bash
npm run package:extension
```

The packaging command uses an explicit runtime allowlist and verifies the
archive, manifest references, permissions, icons, and distribution notices.
The full check also enforces measured statement/line, branch, and function
coverage thresholds for the runtime modules.

## Privacy

Screenshots are processed in the popup and are not stored or transmitted.
VibePalette stores only user preferences in `chrome.storage.sync`. See
[PRIVACY.md](PRIVACY.md) for the complete data and permission disclosure.

## Release

Current release: **2.1.0**.

See [CHANGELOG.md](CHANGELOG.md) for release notes.

MIT License.
