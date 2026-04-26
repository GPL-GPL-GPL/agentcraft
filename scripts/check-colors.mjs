import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const allowedFiles = new Set([
  "src/renderer/styles/tokens.css",
]);
const scannedRoots = ["src", "tests"];
const colorPattern = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g;
const failures = [];

for (const scannedRoot of scannedRoots) {
  walk(join(root, scannedRoot));
}

if (failures.length > 0) {
  console.error("Hardcoded colors found outside design-token definitions:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

function walk(path) {
  const info = statSync(path);
  if (info.isDirectory()) {
    for (const entry of readdirSync(path)) {
      if (entry === "node_modules" || entry === "out" || entry === "dist") {
        continue;
      }
      walk(join(path, entry));
    }
    return;
  }

  if (!/\.(css|ts|tsx|js|jsx)$/.test(path)) {
    return;
  }

  const rel = relative(root, path).replaceAll("\\", "/");
  if (allowedFiles.has(rel)) {
    return;
  }
  const text = readFileSync(path, "utf-8");
  const matches = text.match(colorPattern);
  if (matches) {
    failures.push(`${rel}: ${[...new Set(matches)].join(", ")}`);
  }
}
