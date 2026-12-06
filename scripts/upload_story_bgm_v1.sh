#!/usr/bin/env bash
# Upload 6 verified CC0/Public-Domain ~72s instrumental Bible Story BGM loops (.m4a)
# and story-bgm/v1/manifest.json to Cloudflare R2 bucket `herbible-plans-7languages`
# (served publicly at https://covers.everlandapps.com/story-bgm/v1/).
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

BUCKET="herbible-plans-7languages"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/_cdn_ready/story_bgm_v1"

TRACKS=(
  "story-harp-orlando.m4a"
  "story-guitar-lullaby.m4a"
  "story-cello-prelude.m4a"
  "story-flute-morning.m4a"
  "story-piano-gnossienne.m4a"
  "story-piano-moonlight.m4a"
)

for fn in "${TRACKS[@]}"; do
  echo ">>> Uploading story-bgm/v1/${fn}..."
  npx --yes wrangler r2 object put "${BUCKET}/story-bgm/v1/${fn}" \
    --file "${SRC_DIR}/${fn}" \
    --content-type "audio/mp4" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

echo ">>> Uploading story-bgm/v1/manifest.json..."
npx --yes wrangler r2 object put "${BUCKET}/story-bgm/v1/manifest.json" \
  --file "${SRC_DIR}/manifest.json" \
  --content-type "application/json" \
  --cache-control "public, max-age=300" \
  --remote

echo "Done. Verify live:"
echo "  curl -s https://covers.everlandapps.com/story-bgm/v1/manifest.json"
