#!/usr/bin/env bash
# Mirror the modern free Bible editions (pd-text-corpus bibles/<code>, code ∈
# en-bsb es-bes es-pddpt pt-blivre) into our R2 bucket so the app serves them
# from verses.everlandapps.com:
#   https://verses.everlandapps.com/editions/v1/<code>/index.json
#   https://verses.everlandapps.com/editions/v1/<code>/books/<slug>/chapters/<N>.json
#
# Separate from the corpus mirror (corpus/<commit>/…) on purpose: the classic
# seven editions stay pinned to CORPUS_COMMIT, the editions get their own
# path-versioned family (bump /v1/ to re-cut — never overwrite, never purge;
# CLAUDE.md R2 rule). jsDelivr fallback for these is the pd-text-corpus commit
# that carries bibles/<code> (constants/corpus.ts EDITIONS_FALLBACK_ROOT).
#
# Usage:
#   WRANGLER_BIN=/path/to/node_modules/.bin/wrangler \
#   bash scripts/upload_editions_r2.sh /Users/liwencao/pd-text-corpus-work/bibles v1 en-bsb es-bes es-pddpt pt-blivre
#
# Parallel with a done-list, so re-running RESUMES. ⚠️ wrangler auth: a
# CLOUDFLARE_API_TOKEN-style env var overrides `wrangler login` — this script
# unsets the stale ones. Proxy: export HTTPS_PROXY if api.cloudflare.com is
# unreachable directly. Owner rule: announce bucket + path + size and get the
# nod BEFORE running this.
set -uo pipefail

SRC_DIR="${1:?usage: upload_editions_r2.sh <bibles-dir> <version e.g. v1> <code>...}"
VERSION="${2:?usage: upload_editions_r2.sh <bibles-dir> <version e.g. v1> <code>...}"
shift 2
CODES=("$@")
[ "${#CODES[@]}" -gt 0 ] || { echo "no edition codes given"; exit 2; }
BUCKET="herbible-verses-7languages"
PREFIX="editions/${VERSION}"
DONE_LIST="${SRC_DIR}/.upload-done-editions-${VERSION}"

WRANGLER="${WRANGLER_BIN:-}"
if [ -z "$WRANGLER" ]; then WRANGLER="$(command -v wrangler || true)"; fi
if [ -z "$WRANGLER" ]; then WRANGLER="npx --yes wrangler"; fi
unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

touch "$DONE_LIST"
cd "$SRC_DIR"
ALL=$(for c in "${CODES[@]}"; do find "$c" -type f -name '*.json'; done | sort)
TODO=$(comm -23 <(echo "$ALL") <(sort "$DONE_LIST"))
TOTAL=$(echo "$ALL" | grep -c . || true)
LEFT=$(echo "$TODO" | grep -c . || true)
echo "edition files: $TOTAL total, $LEFT to upload → r2://${BUCKET}/${PREFIX}/"
[ "$LEFT" = 0 ] && { echo "nothing to do"; exit 0; }

export BUCKET PREFIX WRANGLER DONE_LIST
echo "$TODO" | xargs -P 12 -n 1 bash -c '
  f="$1"
  if $WRANGLER r2 object put "${BUCKET}/${PREFIX}/${f}" --file "$f" --content-type application/json --cache-control "public, max-age=31536000, immutable" --remote >/dev/null 2>&1; then
    echo "$f" >> "$DONE_LIST"
  else
    echo "FAIL $f"
  fi
' _

FAILS=$(comm -23 <(echo "$ALL") <(sort "$DONE_LIST") | grep -c . || true)
echo "remaining after pass: $FAILS (re-run the same command to retry failures)"
[ "$FAILS" = 0 ] || exit 1
echo "Done. Spot-check:"
echo "  curl -s https://verses.everlandapps.com/${PREFIX}/${CODES[0]}/index.json | head -c 120"
