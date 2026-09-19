#!/usr/bin/env bash
# "Her Story" content (scripts/build_stories.mjs output) → the verses bucket
# under stories/v<N>. Articles are immutable and resumable (the done-list skips
# them); index.json is the ONE key that is overwritten on every batch and is
# always re-uploaded — and, because the custom domain puts Cloudflare's cache
# in front, must be purged afterwards (the runbook's same-name-overwrite rule).
#
# ⚠️ wrangler auth: unset CLOUDFLARE_API_TOKEN / CF_API_TOKEN / CLOUDFLARE_API_KEY
# or wrangler ignores `wrangler login` (401 forever).
#
# Usage: scripts/upload_stories_r2.sh <build-out-dir containing stories/vN> [N]
set -uo pipefail
SRC_DIR="${1:?usage: upload_stories_r2.sh <build-out-dir> [version]}"
VER="${2:-1}"
PREFIX="stories/v${VER}"
BUCKET="herbible-verses-7languages"
WRANGLER="${WRANGLER_BIN:-npx --yes wrangler}"
DONE_LIST="${SRC_DIR}/.upload-done-${PREFIX//\//-}"
cd "$SRC_DIR"
[ -d "$PREFIX" ] || { echo "no $PREFIX/ under $SRC_DIR — run build_stories.mjs first" >&2; exit 1; }
touch "$DONE_LIST"
fail=0
put() {
  local f="$1"
  if $WRANGLER r2 object put "${BUCKET}/${f}" --file "$f" --content-type application/json --remote >/dev/null 2>&1; then
    echo "OK   $f"; return 0
  fi
  echo "FAIL $f"; fail=1; return 1
}
# 1. the immutable articles, resumable
while IFS= read -r f; do
  grep -qxF "$f" "$DONE_LIST" && continue
  put "$f" && echo "$f" >> "$DONE_LIST"
done < <(find "$PREFIX" -mindepth 2 -type f -name '*.json' | sort)
# 2. the catalogue, every time
put "$PREFIX/index.json"
echo
[ "$fail" = 0 ] && echo "Done." || echo "Some objects failed — re-run the same command (articles resume; the index always re-uploads)."
echo "Purge the index at the edge (same-name overwrite), then verify:"
echo "  Cloudflare dashboard → verses.everlandapps.com → Caching → Purge by URL:"
echo "  https://verses.everlandapps.com/${PREFIX}/index.json"
echo "  curl -sI https://verses.everlandapps.com/${PREFIX}/index.json | grep -i 'age\\|cf-cache-status\\|content-length'"
[ "$fail" = 0 ]
