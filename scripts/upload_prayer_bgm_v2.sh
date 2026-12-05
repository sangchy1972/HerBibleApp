#!/usr/bin/env bash
# Upload 12 new CC0/Public-Domain ~1min gentle instrumental prayer BGM loops (.m4a)
# to Cloudflare R2 bucket `herbible-plans-7languages` (covers.everlandapps.com/backgrounds/)
# and update `backgrounds/manifest.json` while preserving all existing images & tracks.
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

BUCKET="herbible-plans-7languages"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/_cdn_ready/prayer_audio_v2"

MORNING_NEW=(
  "morning-amazing-grace-strings.m4a"
  "morning-canon-strings.m4a"
  "morning-air-strings.m4a"
  "morning-bach-prelude-c.m4a"
  "morning-goldberg-aria.m4a"
  "morning-bach-prelude-e.m4a"
)

EVENING_NEW=(
  "evening-clair-de-lune.m4a"
  "evening-gymnopedie-1.m4a"
  "evening-traumerei.m4a"
  "evening-chopin-nocturne-f.m4a"
  "evening-chopin-berceuse.m4a"
  "evening-bach-prelude-fminor.m4a"
)

for fn in "${MORNING_NEW[@]}"; do
  echo ">>> Uploading backgrounds/audio/morning/${fn}..."
  npx --yes wrangler r2 object put "${BUCKET}/backgrounds/audio/morning/${fn}" \
    --file "${SRC_DIR}/morning/${fn}" \
    --content-type "audio/mp4" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

for fn in "${EVENING_NEW[@]}"; do
  echo ">>> Uploading backgrounds/audio/evening/${fn}..."
  npx --yes wrangler r2 object put "${BUCKET}/backgrounds/audio/evening/${fn}" \
    --file "${SRC_DIR}/evening/${fn}" \
    --content-type "audio/mp4" \
    --cache-control "public, max-age=31536000, immutable" \
    --remote
done

# Pull live manifest.json, preserve ALL images & existing tracks, and interleave the 12 new tracks
TMP="$(mktemp -d)"
trap "rm -rf '$TMP'" EXIT

curl -sf "https://covers.everlandapps.com/backgrounds/manifest.json" -o "$TMP/old.json"

python3 - "$TMP/old.json" "$TMP/new.json" <<'PY'
import json, sys, datetime

old = json.load(open(sys.argv[1]))

existing_morning = [
    "birds-and-piano.m4a",
    "christian-praise.m4a",
    "morning-worship.m4a",
    "still-waters-glow-1.m4a",
    "still-waters-glow-2.m4a",
    "meditation-1.m4a",
    "resonant-silence.m4a",
]
new_morning = [
    "morning-amazing-grace-strings.m4a",
    "morning-canon-strings.m4a",
    "morning-air-strings.m4a",
    "morning-bach-prelude-c.m4a",
    "morning-goldberg-aria.m4a",
    "morning-bach-prelude-e.m4a",
]
existing_evening = [
    "ambient-piano.m4a",
    "peaceful-prayer.m4a",
    "soaking-prayer.m4a",
    "still-waters-hymn-1.m4a",
    "still-waters-hymn-2.m4a",
    "serenidad-profunda.m4a",
    "meditation-2.m4a",
]
new_evening = [
    "evening-clair-de-lune.m4a",
    "evening-gymnopedie-1.m4a",
    "evening-traumerei.m4a",
    "evening-chopin-nocturne-f.m4a",
    "evening-chopin-berceuse.m4a",
    "evening-bach-prelude-fminor.m4a",
]

def interleave(a, b):
    out = []
    for i in range(max(len(a), len(b))):
        if i < len(a): out.append(a[i])
        if i < len(b): out.append(b[i])
    return out

# Put new tracks at even indices (0, 2, 4, 6, 8, 10) so users hear fresh music immediately
# (2026-12-04 -> dayNumber % 13 == 4 -> brand-new track today!) and alternate naturally.
old["generated_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
old["audio"] = {
    "morning": interleave(new_morning, existing_morning),
    "evening": interleave(new_evening, existing_evening),
}
assert len(old["audio"]["morning"]) == 13
assert len(old["audio"]["evening"]) == 13
assert len(old["images"]["morning"]) >= 19
assert len(old["images"]["evening"]) >= 28

json.dump(old, open(sys.argv[2], "w"), indent=2)
print("Generated manifest.json: morning =", len(old["audio"]["morning"]), "evening =", len(old["audio"]["evening"]))
PY

echo ">>> Uploading updated backgrounds/manifest.json..."
npx --yes wrangler r2 object put "${BUCKET}/backgrounds/manifest.json" \
  --file "$TMP/new.json" \
  --content-type "application/json" \
  --cache-control "public, max-age=300" \
  --remote

echo "✅ Uploaded all 12 new prayer BGM tracks + updated manifest.json!"
