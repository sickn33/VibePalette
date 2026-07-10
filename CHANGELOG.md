# Changelog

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
