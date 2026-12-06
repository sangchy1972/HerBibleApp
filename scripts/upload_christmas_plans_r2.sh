#!/usr/bin/env bash
# Upload 20 Christmas & Advent plan covers + Home banner (.webp) and
# 140 localized seasonal plan JSONs (20 plans × 7 languages) to Cloudflare R2
# bucket `herbible-plans-7languages` (served at https://covers.everlandapps.com/).
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

BUCKET="herbible-plans-7languages"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COVERS_DIR="${ROOT}/_cdn_ready/christmas_covers_v1"
PLANS_DIR="${ROOT}/_cdn_ready/christmas_plans_v1"

# Refresh wrangler OAuth token once synchronously before fanning out uploads
# so parallel workers never race on default.toml token refresh.
npx --yes wrangler whoami >/dev/null

echo ">>> Uploading Christmas & Advent covers + seasonal plan JSONs..."
node -e '
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const bucket = process.argv[1];
const coversDir = process.argv[2];
const plansDir = process.argv[3];

const jobs = [];
for (const f of fs.readdirSync(coversDir).filter(x => x.endsWith(".webp")).sort()) {
  jobs.push({ key: `v1/covers/${f}`, file: path.join(coversDir, f), ctype: "image/webp" });
}
for (const lang of ["en", "zh-Hans", "zh-Hant", "de", "fr", "es", "pt"]) {
  const dir = path.join(plansDir, lang);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".json")).sort()) {
    jobs.push({ key: `seasonal-plans/v1/${lang}/${f}`, file: path.join(dir, f), ctype: "application/json" });
  }
}

console.log(`Total R2 objects to upload: ${jobs.length}`);
const CONCURRENCY = 4;
let idx = 0;
let done = 0;
let failed = 0;

function uploadJob(job, attempt = 1) {
  return new Promise((resolve, reject) => {
    execFile("npx", [
      "--yes", "wrangler", "r2", "object", "put", `${bucket}/${job.key}`,
      "--file", job.file,
      "--content-type", job.ctype,
      "--cache-control", "public, max-age=31536000, immutable",
      "--remote",
    ], { maxBuffer: 4 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (!err) return resolve();
      if (attempt < 3) return resolve(uploadJob(job, attempt + 1));
      reject(new Error(`${job.key}: ${stderr || err.message}`));
    });
  });
}

async function worker() {
  while (idx < jobs.length) {
    const job = jobs[idx++];
    try {
      await uploadJob(job);
      done++;
      if (done % 15 === 0 || done === jobs.length) {
        console.log(`  Uploaded ${done}/${jobs.length} (latest: ${job.key})`);
      }
    } catch (e) {
      failed++;
      console.error("  FAIL:", e.message);
    }
  }
}

Promise.all(Array.from({ length: CONCURRENCY }, () => worker())).then(() => {
  if (failed > 0) process.exit(1);
  console.log(`All ${done} objects uploaded cleanly!`);
});
' "${BUCKET}" "${COVERS_DIR}" "${PLANS_DIR}"
