# Changelog

## 2.1.0 - 2026-12-08

- **Color extraction engine (`color-utils.js`)**:
  - Reduced screenshot readbacks from 92 synchronous `getImageData` calls to a single bounded analysis buffer while keeping full-resolution eyedropper sampling.
  - Replaced fixed-stride sampling with deterministic 2D stratified sampling and phase-safe downscaling so high-frequency stripe patterns (including 1920px and 2160px RGB stripes) preserve all dominant colors.
  - Optimized hot quantization loops with packed 12-bit RGB keys, reusable typed arrays, immutable integer-keyed HSL caching with decimal precision, and precomputed ranking scores.
  - Added perceptual OKLab/OKLCH conversion (`rgbToOklab`, `rgbToOklch`, `oklabDistance`), CSS Color 4 `oklch()` formatting with `none` for powerless hue, population-preserving deduplication, and three-pixel support checks for sky candidates.
- **Export engine (`export.js`)**:
  - Added Tailwind v4 `@theme` and W3C Design Tokens (DTCG 2025.10) JSON exports, plus OKLCH support across CSS, JSON, Tailwind, and clipboard outputs.
  - Hardened PNG auto-crop to require symmetric letterbox/pillarbox bars or a uniform frame (preserving multi-band page layouts and flat images), fitted full compositions within the 12 MP pixel budget, scaled small-image swatch layouts safely, and propagated encoding/preview errors accurately.
- **Popup UI, accessibility & MV3 hardening (`popup.*`, `style.css`, `settings.js`, `background.js`)**:
  - Made tab capture single-flight, gated copy/share/export actions on ready palettes, and added a keyboard-accessible Retry button.
  - Migrated Settings to native `<dialog>` with proper focus management, commit-only slider persistence, visible storage error feedback, and WCAG 1.4.11 focus rings (8.60:1 light / 10.98:1 dark).
  - Removed the preview CSS filter so eyedropper output matches displayed pixels 1:1, aligned marker coordinates to image bounds, added ARIA live announcements, reused cached candidates for consistent slider counts, and stopped silent automatic history writes on capture.
  - Validated MV3 capture senders (`sender.id` and popup URL) and forwarded explicit window IDs.
- **Tooling, CI & test coverage**:
  - Migrated to Vitest 4 (`vitest.config.mjs`) and Node 24 CI, validated staged ZIP payloads before archiving, and expanded the test suite to 241 tests with >95% statement/line coverage and 100% coverage on `background.js` and `settings.js`.

## 2.0.1 - 2026-07-10

- Refined soft neutral color naming to keep pale blue and warm beige tones in
  their expected families.
- Hardened persisted settings and palette history against malformed data and
  concurrent saves.
- Fixed stale screenshot races, cropped-preview eyedropper coordinates, toast
  timing, clipboard failure feedback, and focus continuity during recapture.
- Added complete keyboard control for the eyedropper and modifier-based global
  shortcuts, improved modal semantics, reflow, contrast, live status messages,
  and reduced-motion behavior.
- Bounded PNG export dimensions and switched encoding from a base64 data URL to
  a Blob URL to reduce peak memory use.
- Removed the unused ColorThief runtime, corrected icon file formats, added font
  notices and a privacy policy, and introduced deterministic packaging plus CI.
- Expanded regression coverage for the background worker, storage validation,
  races, export errors, accessibility contracts, image edge cases, and real
  eyedropper coordinate mapping.
- Added an explicit runtime coverage gate to local checks and CI.

## 2.0.0 - 2026-06-21

- Improved palette extraction with dominance-aware real-image sampling.
- Replaced family-first palette selection with weighted, distance-aware ranking.
- Added settings persistence, export helpers, bundled fonts, and MIT license.
- Added manifest, popup, simulation, and real-image regression coverage.
- Documented scikit-image fixture provenance for public test assets.
- Addressed PR review feedback for optional ImageMagick tests, settings overlay
  timing, PNG code-toggle behavior, dark-theme override, and Coolors share URLs.
- Tightened poster export quality by capping palettes at 10 colors, clamping
  saved color-count settings, filtering near-white artifacts, and cropping
  uniform image borders before rendering the collection.
- Improved real-photo palettes by prioritizing center-subject color bins and
  preserving pure grayscale names before fuzzy named-color matching.
- Verified with `npm test`, `npm audit --audit-level=moderate`, and an Edge
  unpacked-extension smoke test.

## 1.2.0

- Previous packaged extension version archived under `archives/`.
