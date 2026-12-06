#!/usr/bin/env bash
# Upload Night Sanctuary ambient audio loops to R2 bucket `herbible-audio-7languages`
# served at https://audio.everlandapps.com/night/v1/ambient/<file>.mp3
#
# Total staged size: ~2.9 MB (4 MP3 loops).
# IMPORTANT: unset stale CLOUDFLARE_API_TOKEN before running so wrangler uses `wrangler login`.
set -euo pipefail

if [ "${1:-}" = "--oauth" ]; then
  unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY
fi
if [ -n "${CLOUDFLARE_API_TOKEN:-}" ] || [ -n "${CF_API_TOKEN:-}" ] || [ -n "${CLOUDFLARE_API_KEY:-}" ]; then
  echo "⚠ Warning: CLOUDFLARE_API_TOKEN / CF_API_TOKEN / CLOUDFLARE_API_KEY is set in env."
  echo "  If wrangler 401s, re-run with: bash scripts/upload_night_audio_r2.sh --oauth"
fi

BUCKET="herbible-audio-7languages"
PREFIX="night/v2/ambient"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/_cdn_ready/night_audio"

for file in night_rain.mp3 fireplace_glow.mp3 calm_stream.mp3 soft_wind.mp3; do
  path="${SRC_DIR}/${file}"
  if [ ! -f "$path" ]; then
    echo "Missing staged file: $path" >&2
    exit 1
  fi
  echo ">>> Uploading ${PREFIX}/${file}..."
  npx --yes wrangler r2 object put "${BUCKET}/${PREFIX}/${file}" \
    --file "$path" \
    --content-type "audio/mpeg" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

echo "✅ Done. Verify at https://audio.everlandapps.com/${PREFIX}/night_rain.mp3"
