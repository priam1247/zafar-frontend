#!/usr/bin/env node
/**
 * Snapshot / compare the WHOLE committed ./web tree.
 *
 * CI used to strip every /_next/static/... path and compare only 14 HTML files,
 * so a PR that changed client logic without rebuilding ./web passed green while
 * the old JavaScript shipped (H1/V8). The build ID is fixed in next.config.ts,
 * which makes a fresh build byte-comparable with the committed tree.
 *
 *   node scripts/verify-web-freshness.mjs --snapshot   # before npm run build:next
 *   node scripts/verify-web-freshness.mjs --compare    # after the rebuild
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const WEB = path.join(ROOT, "web");
const SNAPSHOT = "/tmp/committed-web-tree.json";

function tree() {
  if (!fs.existsSync(WEB)) throw new Error("Missing ./web export");
  const out = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const rel = path.relative(WEB, full).split(path.sep).join("/");
        out[rel] = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
      }
    }
  };
  walk(WEB);
  return out;
}

const mode = process.argv[2];
const current = tree();

if (mode === "--snapshot") {
  fs.writeFileSync(SNAPSHOT, JSON.stringify(current, null, 2));
  console.log(`Snapshot: ${Object.keys(current).length} files in ./web`);
} else if (mode === "--compare") {
  if (!fs.existsSync(SNAPSHOT)) throw new Error("No snapshot — run --snapshot first");
  const committed = JSON.parse(fs.readFileSync(SNAPSHOT, "utf8"));
  const names = new Set([...Object.keys(committed), ...Object.keys(current)]);
  const problems = [];
  for (const name of [...names].sort()) {
    if (!(name in committed)) problems.push(`extra in rebuild: ${name}`);
    else if (!(name in current)) problems.push(`missing from rebuild: ${name}`);
    else if (committed[name] !== current[name]) problems.push(`stale: ${name}`);
  }
  if (problems.length) {
    console.error(problems.map((p) => `  ${p}`).join("\n"));
    console.error(`Stale ./web: ${problems.length} differences. Run "npm run build:next" and commit ./web!`);
    process.exit(1);
  }
  console.log(`Freshness check passed: all ${Object.keys(current).length} files in ./web match a clean rebuild.`);
} else {
  console.error("Usage: verify-web-freshness.mjs --snapshot | --compare");
  process.exit(2);
}
