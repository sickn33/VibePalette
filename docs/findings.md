# Findings - VibePalette

## Research & Discoveries

### Eyedropper Performance

- The popup keeps a shared sampling canvas and refreshes it only after a
  screenshot is captured.
- Pointer coordinates account for preview cropping, and each selection performs
  a single-pixel `getImageData` read from the shared context.

### Storage Safety

- `chrome.storage.sync.get` can return empty objects if keys are missing.
- _Best Practice_: Always provide defaults.
- _Status_: Implemented resilience in `loadSettings` and `loadPaletteHistory`.

### Palette Extraction Quality

- The old hue-first sampling could overfit tiny saturated pixels.
- _Solution_: Use quantized RGB bins, global dominance scoring, cell winners,
  corner averages, and top-band sampling.
- _Status_: Covered by simulation tests and real-image fixtures
  (`coffee.png`, `astronaut.png`, `chelsea.png`, `rocket.jpg`).

### Release Hygiene

- Public release assets need explicit provenance and dependency checks.
- _Status_: v2.0.0 includes fixture license notes, `npm audit` verification,
  and an Edge unpacked-extension smoke test.

### Verification Results

- Eyedropper optimization: Verified that `sharedCtx` is reused. Sampling is now a single `getImageData` call per click.
- Storage resilience: Functions now gracefully handle `undefined` or null storage responses.
- Current palette extraction: `npm test` passes 125 tests, including real-image
  regression tests.
- v2.0.0 browser smoke: Extension popup loads unpacked in Edge, scripts load,
  settings open, action labels render, and console errors are zero.

### 2026-07-10 Full Audit

- Persisted settings/history now pass through explicit schemas and history
  writes are serialized.
- Screenshot callbacks are generation-checked so stale responses cannot replace
  a newer palette.
- Eyedropper coordinates account for `object-fit: cover` crop offsets and the
  same picker can be moved with the keyboard.
- PNG export is dimension-bounded and Blob-based to avoid large base64 copies.
- UI contrast, focus management, radio grouping, reflow, status announcements,
  reduced motion, and character shortcuts were remediated for WCAG AA.
- `npm run check`, deterministic ZIP packaging, and GitHub Actions are now
  reproducible project gates.
- The repository remains a color-palette extension. It contains no expense,
  budget, transaction, account, or financial-reporting functionality.
