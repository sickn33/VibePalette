import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file));
const exists = (file) => fs.existsSync(path.join(root, file));
const manifest = JSON.parse(read("manifest.json"));
const pkg = JSON.parse(read("package.json"));
const popup = read(manifest.action.default_popup).toString("utf8");
const stylesheet = read("style.css").toString("utf8");

const failures = [];
const requireCondition = (condition, message) => {
  if (!condition) failures.push(message);
};

requireCondition(manifest.manifest_version === 3, "manifest_version must be 3");
requireCondition(manifest.version === pkg.version, "manifest/package version mismatch");
requireCondition(exists(manifest.background.service_worker), "missing service worker");
requireCondition(
  JSON.stringify([...manifest.permissions].sort()) ===
    JSON.stringify(["activeTab", "storage"].sort()),
  "permissions must stay limited to activeTab and storage",
);

const localReferences = [
  ...popup.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"]+)"/g),
  ...stylesheet.matchAll(/url\(["']?([^"')]+)["']?\)/g),
].map((match) => match[1]);
for (const reference of localReferences) {
  if (/^(?:https?:|data:)/.test(reference)) {
    requireCondition(false, `remote or embedded popup asset is not allowed: ${reference}`);
    continue;
  }
  requireCondition(exists(reference), `popup references missing file: ${reference}`);
}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const iconPaths = new Set([
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
]);
for (const icon of iconPaths) {
  requireCondition(exists(icon), `missing icon: ${icon}`);
  if (exists(icon)) {
    requireCondition(
      read(icon).subarray(0, 8).equals(pngSignature),
      `icon is not a real PNG: ${icon}`,
    );
  }
}

for (const required of [
  "LICENSE",
  "PRIVACY.md",
  "THIRD_PARTY_NOTICES.md",
  "fonts/OFL.txt",
]) {
  requireCondition(exists(required), `missing distribution notice: ${required}`);
}

requireCondition(!popup.includes("color-thief"), "unused ColorThief is still loaded");

if (failures.length > 0) {
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Validated VibePalette ${manifest.version}: ${localReferences.length} local popup assets, minimal permissions, PNG icons, and distribution notices.`,
  );
}
