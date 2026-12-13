#!/usr/bin/env node
/*
 * Zet de afbeeldingen uit dashboard/assets/ als base64 in dashboard/worker.js
 * (tussen de markers ASSETS:BEGIN en ASSETS:END), zodat de Worker één bestand
 * blijft dat je ook in de Cloudflare-editor kunt plakken.
 *
 * Gebruik: node tools/embed-assets.js
 */

"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const workerPath = path.join(root, "dashboard", "worker.js");
const assetDir = path.join(root, "dashboard", "assets");

const types = { ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };

const entries = fs.readdirSync(assetDir)
  .filter(name => types[path.extname(name)])
  .sort()
  .map(name => {
    const b64 = fs.readFileSync(path.join(assetDir, name)).toString("base64");
    return `  "${name}": {\n    type: "${types[path.extname(name)]}",\n    data: "${b64}"\n  }`;
  });

const block =
  "// ASSETS:BEGIN (gegenereerd door tools/embed-assets.js, niet met de hand aanpassen)\n" +
  "const EMBEDDED_ASSETS = {\n" + entries.join(",\n") + "\n};\n" +
  "// ASSETS:END";

const source = fs.readFileSync(workerPath, "utf8");
const pattern = /\/\/ ASSETS:BEGIN[\s\S]*?\/\/ ASSETS:END/;

if (!pattern.test(source)) {
  console.error("Markers ASSETS:BEGIN / ASSETS:END niet gevonden in dashboard/worker.js");
  process.exit(1);
}

fs.writeFileSync(workerPath, source.replace(pattern, block));
console.log(`${entries.length} afbeelding(en) ingesloten in dashboard/worker.js`);
