#!/usr/bin/env bash
# Upload smart-cropped Jesus artworks to Cloudflare R2 (herbible-plans-7languages).
#
# Output keys (versioned — never overwrite live keys due to Cloudflare cache):
#   illustrations/mystery/v1/<card-id>.jpg        (43 cards, 1200x800 3:2)
#   illustrations/share/v1/<id>-land.jpg          (24 cards, 1200x800 3:2)
#   illustrations/share/v1/<id>-port.jpg          (24 cards, 1080x1350 4:5 or 1080x1920 9:16)
#   illustrations/share/v1/<id>-thumb.jpg         (24 cards, 320x320 1:1)
#
# Public URLs served directly from covers.everlandapps.com (bucket root):
#   https://covers.everlandapps.com/illustrations/mystery/v1/doubt-1.jpg
#   https://covers.everlandapps.com/illustrations/share/v1/j_embrace-land.jpg
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

SRC_DIR="${1:-/tmp/herbible_jesus_art_v1}"
BUCKET="herbible-plans-7languages"
MYSTERY_PREFIX="illustrations/mystery/v1"
SHARE_PREFIX="illustrations/share/v1"
WRANGLER="npx --yes wrangler"

[ -d "$SRC_DIR/mystery" ] || { echo "ERROR: missing $SRC_DIR/mystery — run scripts/process_jesus_art.py first" >&2; exit 1; }
[ -d "$SRC_DIR/share" ]   || { echo "ERROR: missing $SRC_DIR/share — run scripts/process_jesus_art.py first" >&2; exit 1; }

export BUCKET WRANGLER

echo "── Uploading 43 Mystery Card postcards to ${BUCKET}/${MYSTERY_PREFIX}/"
export PREFIX="$MYSTERY_PREFIX"
ls "$SRC_DIR/mystery"/*.jpg | xargs -P 6 -n 1 bash -c '
  f="$1"; key="${PREFIX}/$(basename "$f")"
  if $WRANGLER r2 object put "${BUCKET}/${key}" --file "$f" --content-type image/jpeg --remote >/dev/null 2>&1; then
    echo "OK   $key"
  else
    echo "FAIL $key"; exit 1
  fi
' _

echo "── Uploading 72 ShareVerse orientation-matched assets to ${BUCKET}/${SHARE_PREFIX}/"
export PREFIX="$SHARE_PREFIX"
ls "$SRC_DIR/share"/*.jpg | xargs -P 6 -n 1 bash -c '
  f="$1"; key="${PREFIX}/$(basename "$f")"
  if $WRANGLER r2 object put "${BUCKET}/${key}" --file "$f" --content-type image/jpeg --remote >/dev/null 2>&1; then
    echo "OK   $key"
  else
    echo "FAIL $key"; exit 1
  fi
' _

echo ""
echo "Done. Spot-check:"
echo "  curl -sI https://covers.everlandapps.com/${MYSTERY_PREFIX}/alone-1.jpg | head -4"
echo "  curl -sI https://covers.everlandapps.com/${SHARE_PREFIX}/j_embrace-land.jpg | head -4"
