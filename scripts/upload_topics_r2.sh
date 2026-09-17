#!/usr/bin/env bash
# Upload the TouchPoints topic pages built by scripts/build_topics.mjs to the
# verses bucket under a VERSIONED prefix. 1,127 files (161 topics × 7
# languages), ≈28.6 MB for v2. Client base lives in src/constants/topics.ts —
# TOPICS_CDN_BASE there must match BUCKET/PREFIX here.
#
# ⚠️ wrangler auth: if CLOUDFLARE_API_TOKEN / CF_API_TOKEN / CLOUDFLARE_API_KEY
# is set in this shell, wrangler uses it and IGNORES `wrangler login` — a stale
# env token 401s forever. Unset them to use your login session.
#
# Re-cut content later? Build with `--version N`, run this with PREFIX=topics/vN
# AND bump TOPICS_CDN_BASE + TOPIC_PAGE_VERSION together — never overwrite
# same-name keys (Cloudflare cache). Resumable: a done-list per prefix skips
# files already uploaded, so re-running after a network hiccup only retries
# the failures.
#
# Usage: PREFIX=topics/v2 scripts/upload_topics_r2.sh <build-out-dir containing topics/vN>
set -uo pipefail

SRC_DIR="${1:?usage: PREFIX=topics/vN upload_topics_r2.sh <build-out-dir containing topics/vN>}"
BUCKET="herbible-verses-7languages"
PREFIX="${PREFIX:-topics/v1}"
WRANGLER="${WRANGLER_BIN:-npx --yes wrangler}"
DONE_LIST="${SRC_DIR}/.upload-done-${PREFIX//\//-}"

if [ -n "${CLOUDFLARE_API_TOKEN:-}${CF_API_TOKEN:-}${CLOUDFLARE_API_KEY:-}" ]; then
  echo "⚠️  a CLOUDFLARE_API_TOKEN-style env var is set — wrangler will use it instead of your login. Unset it if uploads 401." >&2
fi

touch "$DONE_LIST"
cd "$SRC_DIR"
[ -d "$PREFIX" ] || { echo "no $PREFIX/ under $SRC_DIR — build with --version ${PREFIX#topics/v} first" >&2; exit 1; }
ALL=$(find "$PREFIX" -type f -name '*.json' | sort)
TODO=$(comm -23 <(echo "$ALL") <(sort "$DONE_LIST"))
TOTAL=$(echo "$ALL" | grep -c . || true)
LEFT=$(echo "$TODO" | grep -c . || true)
echo "topic pages: $TOTAL total, $LEFT to upload → r2://${BUCKET}/${PREFIX}/"
[ "$LEFT" = 0 ] && { echo "nothing to do"; exit 0; }

export BUCKET WRANGLER DONE_LIST
echo "$TODO" | xargs -P 8 -n 1 bash -c '
  f="$1"                      # topics/vN/<lang>/<topic>.json — key == path
  if $WRANGLER r2 object put "${BUCKET}/${f}" --file "$f" --content-type application/json --remote >/dev/null 2>&1; then
    echo "$f" >> "$DONE_LIST"; echo "OK   $f"
  else
    echo "FAIL $f"
  fi
' _

FAILS=$(comm -23 <(echo "$ALL") <(sort "$DONE_LIST") | grep -c . || true)
echo "remaining after pass: $FAILS (re-run the same command to retry failures)"
[ "$FAILS" = 0 ] || exit 1
echo "Done. Spot-check:"
echo "  curl -s https://verses.everlandapps.com/${PREFIX}/pt/worry.json | head -c 300"
