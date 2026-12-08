import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: [
        "background.js",
        "color-utils.js",
        "export.js",
        "popup.js",
        "settings.js",
      ],
      reporter: ["text", "json-summary"],
      thresholds: {
        statements: 80,
        branches: 75,
        functions: 65,
        lines: 80,
        "popup.js": {
          statements: 55,
          branches: 45,
          functions: 35,
          lines: 55,
        },
      },
    },
  },
});
