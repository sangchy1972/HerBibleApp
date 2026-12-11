#!/usr/bin/env bash
# Upload 28 photorealistic serene nature prayer backgrounds (16 morning + 12 evening WebP)
# to Cloudflare R2 bucket `herbible-plans-7languages` (covers.everlandapps.com/backgrounds/)
# and update `backgrounds/manifest.json` to remove all cartoon `art-*` images while
# keeping curated nature Pexels photos and preserving all 26 BGM tracks untouched.
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

BUCKET="herbible-plans-7languages"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/_cdn_ready/prayer_scenic_v1"

for i in $(seq -w 1 16); do
  fn="scenic-morning-${i}.webp"
  echo ">>> Uploading backgrounds/morning/${fn}..."
  npx --yes wrangler r2 object put "${BUCKET}/backgrounds/morning/${fn}" \
    --file "${SRC_DIR}/morning/${fn}" \
    --content-type "image/webp" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

for i in $(seq -w 1 12); do
  fn="scenic-evening-${i}.webp"
  echo ">>> Uploading backgrounds/evening/${fn}..."
  npx --yes wrangler r2 object put "${BUCKET}/backgrounds/evening/${fn}" \
    --file "${SRC_DIR}/evening/${fn}" \
    --content-type "image/webp" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

TMP="$(mktemp -d)"
trap "rm -rf '$TMP'" EXIT

curl -fsSL "https://covers.everlandapps.com/backgrounds/manifest.json" -o "$TMP/old.json"

python3 - "$TMP/old.json" "$TMP/new.json" <<'PY'
import json, sys, datetime

old = json.load(open(sys.argv[1]))

# 16 bespoke photorealistic morning scenes + 3 curated Pexels nature photos = 19 total (0 cartoons)
morning_scenic = [f"scenic-morning-{i:02d}.webp" for i in range(1, 17)]
morning_pexels = [
    "pexels-soulofmurcidus-9812166.webp",
    "pexels-vi-t-anh-nguy-n-2150409023-31380465.webp",
    "pexels-metincengiz-29219702.webp",
]
# Spread the 3 curated Pexels evenly across the 16 bespoke scenes
morning_images = (
    morning_scenic[0:5] + [morning_pexels[0]]
    + morning_scenic[5:10] + [morning_pexels[1]]
    + morning_scenic[10:15] + [morning_pexels[2]]
    + morning_scenic[15:]
)

# 12 bespoke photorealistic evening scenes + 10 curated Pexels nature twilight photos = 22 total (0 cartoons)
evening_scenic = [f"scenic-evening-{i:02d}.webp" for i in range(1, 13)]
evening_pexels = [
    "pexels-adem-albayrak-383796555-28920409.webp",
    "pexels-ashok-sharma-78565317-11595461.webp",
    "pexels-ekaterina-shishkonakova-121008470-11915890.webp",
    "pexels-ekrulila-2127667.webp",
    "pexels-emre-bilgic-612391750-30616133.webp",
    "pexels-kemal-yildiz-479655819-17320208.webp",
    "pexels-larissa-g-759292236-25186193.webp",
    "pexels-leehee-8361795.webp",
    "pexels-mauroignaciotorres-8548919.webp",
    "pexels-simone-melis-374584734-21915186.webp",
]
evening_images = []
for i in range(max(len(evening_scenic), len(evening_pexels))):
    if i < len(evening_scenic):
        evening_images.append(evening_scenic[i])
    if i < len(evening_pexels):
        evening_images.append(evening_pexels[i])

assert len(morning_images) == 19
assert len(evening_images) == 22
assert not any(fn.startswith("art-") for fn in morning_images + evening_images)
assert old.get("version") == 1
assert len(old["audio"]["morning"]) == 13
assert len(old["audio"]["evening"]) == 13

old["generated_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
old["images"] = {
    "morning": morning_images,
    "evening": evening_images,
}

with open(sys.argv[2], "w") as f:
    json.dump(old, f, indent=2)
print(f"Prepared manifest.json: morning={len(morning_images)} evening={len(evening_images)} audio={len(old['audio']['morning'])}+{len(old['audio']['evening'])}")
PY

echo ">>> Uploading updated backgrounds/manifest.json..."
npx --yes wrangler r2 object put "${BUCKET}/backgrounds/manifest.json" \
  --file "$TMP/new.json" \
  --content-type "application/json" \
  --cache-control "public, max-age=300" \
  --remote

echo ">>> Verifying HTTP 200 on all manifest image URLs..."
python3 - "$TMP/new.json" <<'PY'
import json, subprocess, sys
m = json.load(open(sys.argv[1]))
base = m["base_url"]
bad = []
total = 0
for slot in ("morning", "evening"):
    for fn in m["images"][slot]:
        total += 1
        url = f"{base}/{slot}/{fn}"
        code = subprocess.check_output(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-I", url]).decode().strip()
        if code != "200":
            bad.append((url, code))
if bad:
    print("FAILED URLS:", bad)
    sys.exit(1)
print(f"✅ All {total}/{total} prayer background URLs returned HTTP 200!")
PY
