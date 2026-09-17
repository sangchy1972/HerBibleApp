#!/usr/bin/env bash
# The original-language lexicon (scripts/build_lexicon.mjs output) goes to the
# verses bucket under lexicon/v<N> — ~30k small objects, resumable. Same
# mechanics as the topic pages; this is the upload script with the prefix set.
# Usage: scripts/upload_lexicon_r2.sh <build-out-dir containing lexicon/vN> [N]
set -uo pipefail
SRC_DIR="${1:?usage: upload_lexicon_r2.sh <build-out-dir> [version]}"
VER="${2:-1}"
PREFIX="lexicon/v${VER}" exec bash "$(dirname "$0")/upload_topics_r2.sh" "$SRC_DIR"
