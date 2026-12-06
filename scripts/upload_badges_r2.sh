#!/usr/bin/env bash
# Upload all 72 achievement badge PNGs to R2 (covers.everlandapps.com/v2/badges).
#
# Unsets stale CLOUDFLARE_API_TOKEN env vars so wrangler uses the live OAuth login,
# validates every expected filename against src/constants/achievements.ts, and
# uploads 6 files in parallel with Cache-Control immutable headers.
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

REPO="$(cd "$(dirname "$0")/.." && pwd)"
BUCKET="herbible-plans-7languages"
PREFIX="v2/badges"
SRC="${1:-${HOME}/Desktop/badges}"

if [ -n "${WRANGLER:-}" ] && [ -x "${WRANGLER}" ]; then WR=( "$WRANGLER" )
elif command -v wrangler >/dev/null 2>&1; then WR=( wrangler )
else WR=( npx --yes wrangler ); fi
echo "Using wrangler: ${WR[*]}"

[ -d "$SRC" ] || { echo "source dir not found: $SRC"; exit 1; }

EXPECTED="$(node -e '
  const s=require("fs").readFileSync("'"$REPO"'/src/constants/achievements.ts","utf8");
  const re=/id:\s*'"'"'([^'"'"']+)'"'"'/g; let m, out=[];
  while((m=re.exec(s))) out.push(m[1].replace(/\./g,"-")+".png");
  process.stdout.write(out.join("\n"));
')"

missing=0
files_to_upload=()
while IFS= read -r f; do
  if [ -f "${SRC}/${f}" ]; then
    files_to_upload+=( "$f" )
  else
    echo "!!! MISSING: ${f}  (not found in ${SRC})"
    missing=$((missing+1))
  fi
done <<< "$EXPECTED"

echo "Validated ${#files_to_upload[@]} / 72 badges (missing: ${missing}). Uploading to ${BUCKET}/${PREFIX}..."

upload_one() {
  local f="$1"
  "${WR[@]}" r2 object put "${BUCKET}/${PREFIX}/${f}" \
    --file "${SRC}/${f}" \
    --content-type "image/png" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote >/dev/null
  echo "  OK ${f}"
}

export -f upload_one
export BUCKET PREFIX SRC

# 6-way parallel waves (macOS bash 3.2 compatible — avoids bash 4.3+ wait -n)
pids=()
failed=0
for f in "${files_to_upload[@]}"; do
  (
    "${WR[@]}" r2 object put "${BUCKET}/${PREFIX}/${f}" \
      --file "${SRC}/${f}" \
      --content-type "image/png" \
      --cache-control "public, max-age=31536000, immutable" \
      --remote >/dev/null && echo "  OK ${f}"
  ) &
  pids+=( "$!" )
  if [ "${#pids[@]}" -ge 6 ]; then
    for p in "${pids[@]}"; do wait "$p" || failed=$((failed+1)); done
    pids=()
  fi
done
if [ "${#pids[@]}" -gt 0 ]; then
  for p in "${pids[@]}"; do wait "$p" || failed=$((failed+1)); done
fi

echo
echo "Done. Uploaded ${#files_to_upload[@]} badges (failed: ${failed}, missing: ${missing})."
[ "$failed" -eq 0 ] && [ "$missing" -eq 0 ]
