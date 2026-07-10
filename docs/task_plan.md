# Task Plan - VibePalette Enhancements

## Goal

Ship VibePalette 2.0.0 as a public-ready extension update.

## Phases

### Phase 1: Eyedropper Optimization [x]

- [x] Research current `initEyedropper` implementation.
- [x] Implement a more efficient way to sample a single pixel.
- [x] Verify performance improvement.

### Phase 2: Storage Resilience [x]

- [x] Add try/catch blocks and default value handling to `loadSettings` and `loadPaletteHistory`.
- [x] Test with corrupted or missing storage data.

### Phase 3: Final Verification & Cleanup [x]

- [x] Run overall functionality tests.
- [x] Update documentation if needed.

### Phase 4: TDD Verification [x]

- [x] Initialize `package.json` and install testing dependencies (Vitest + JSDOM).
- [x] Create test suite for storage resilience (`loadSettings`).
- [x] Create test suite for core color logic (`rgbToHex`, `getColorFamily`).
- [x] Verify everything passes and no regressions exist.

### Phase 5: Public v2.0.0 Delivery [x]

- [x] Improve palette extraction with dominance-aware real-image sampling.
- [x] Add settings persistence, export helpers, and bundled fonts.
- [x] Add manifest, popup, simulation, and real-image regression tests.
- [x] Update README, changelog, and docs for release 2.0.0.
- [x] Verify tests, audit, and unpacked browser smoke.

### Phase 6: Full Reliability and Compliance Audit [x]

- [x] Validate settings and palette-history schemas.
- [x] Serialize history writes and order initialization safely.
- [x] Prevent stale capture callbacks from overwriting newer captures.
- [x] Correct eyedropper crop coordinates and add keyboard parity.
- [x] Bound PNG export memory and handle async export failures.
- [x] Remediate WCAG AA semantics, contrast, focus, reflow, motion, and status.
- [x] Remove unused third-party runtime code and add font notices.
- [x] Add privacy disclosure, deterministic packaging, and CI.
- [x] Replace weak popup assertions with behavioral regression tests.

### Product Decision: Expense Tracking [ ]

- [ ] Confirm whether the expense-tracking request targets another repository or
  a new product. VibePalette has no financial domain model, so implementing
  transactions, accounts, budgets, categories, recurring expenses, import, and
  reports would be a separate product definition rather than a safe patch.

## Errors Encountered

| Error | Attempt | Resolution |
| ----- | ------- | ---------- |
|       |         |            |
