#!/usr/bin/env bash
# Safely delete obsolete cartoon (`art-morning-*`, `art-evening-*`) and dropped
# non-nature Pexels images from Cloudflare R2 bucket `herbible-plans-7languages`.
#
# Safety invariants:
#   1. Fetches live `https://covers.everlandapps.com/backgrounds/manifest.json` first.
#   2. Aborts immediately if ANY deletion candidate is still referenced by the live manifest.
#   3. Deletes candidates in parallel (6 workers) via `wrangler r2 object delete --remote`.
#   4. Re-verifies HTTP 200 on every single live image in `manifest.json` afterwards.
set -euo pipefail

unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_API_KEY

BUCKET="herbible-plans-7languages"
TMP="$(mktemp -d)"
trap "rm -rf '$TMP'" EXIT

echo ">>> Fetching live manifest.json for safety check..."
curl -fsSL "https://covers.everlandapps.com/backgrounds/manifest.json" -o "$TMP/manifest.json"

python3 - "$TMP/manifest.json" "$BUCKET" <<'PY'
import concurrent.futures, json, subprocess, sys

manifest = json.load(open(sys.argv[1]))
bucket = sys.argv[2]

live_morning = set(manifest["images"]["morning"])
live_evening = set(manifest["images"]["evening"])

candidates = []
for i in range(1, 20):
    candidates.append(("morning", f"art-morning-{i:02d}.webp"))
for i in range(1, 29):
    candidates.append(("evening", f"art-evening-{i:02d}.webp"))

dropped_morning_pexels = [
    "pexels-captainfrank_-696992066-19276559.webp",
    "pexels-deniss-bojanini-174298580-13131398.webp",
    "pexels-karl-k-432260693-34747269.webp",
    "pexels-merlin-11280360.webp",
    "pexels-nurullahd-35960920.webp",
    "pexels-yesehoon-31682884.webp",
    "pexels-hana-wahyuningtyas-599954312-17193806.webp",
]
dropped_evening_pexels = [
    "pexels-csanq-25630874.webp",
    "pexels-elizabeth-zernetska-86424040-9102877.webp",
    "pexels-lywin-55237728-17181017.webp",
    "pexels-nikita-vinogradov-135942982-10701043.webp",
]
for fn in dropped_morning_pexels:
    candidates.append(("morning", fn))
for fn in dropped_evening_pexels:
    candidates.append(("evening", fn))

# Hard safety check: NEVER delete anything present in live manifest.json
for slot, fn in candidates:
    live = live_morning if slot == "morning" else live_evening
    if fn in live:
        print(f"ABORT: {slot}/{fn} is still in live manifest.json!")
        sys.exit(1)

print(f"Verified 0 overlap with live manifest ({len(live_morning)} morning + {len(live_evening)} evening).")
print(f"Deleting {len(candidates)} obsolete R2 objects with 6 parallel workers...")

def delete_one(item):
    slot, fn = item
    key = f"{bucket}/backgrounds/{slot}/{fn}"
    res = subprocess.run(
        ["npx", "--yes", "wrangler", "r2", "object", "delete", key, "--remote"],
        capture_output=True,
        text=True,
    )
    return (slot, fn, res.returncode, res.stderr.strip() or res.stdout.strip())

failed = []
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    for slot, fn, rc, msg in ex.map(delete_one, candidates):
        if rc != 0:
            failed.append((f"{slot}/{fn}", msg))
        else:
            print(f"  deleted backgrounds/{slot}/{fn}")

if failed:
    print("SOME DELETIONS FAILED:", failed)
    sys.exit(1)

print(f"✅ Deleted all {len(candidates)} obsolete cartoon & non-nature objects from R2!")

# Re-verify all live manifest URLs remain HTTP 200
base = manifest["base_url"]
bad = []
total = 0
for slot in ("morning", "evening"):
    for fn in manifest["images"][slot]:
        total += 1
        url = f"{base}/{slot}/{fn}"
        code = subprocess.check_output(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-I", url]).decode().strip()
        if code != "200":
            bad.append((url, code))
if bad:
    print("FAILED LIVE URL CHECK:", bad)
    sys.exit(1)
print(f"✅ Confirmed all {total}/{total} live scenic prayer backgrounds still return HTTP 200!")
PY
