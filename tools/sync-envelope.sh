#!/bin/sh
# Drop the live envelope from lang back into the ext host's remotes dir,
# then rebuild the extension so the tab appears (spec/01 §Delivery).
set -eu

BACK="${LANG_BACK:-http://127.0.0.1:8787}"
EXT_REMOTES="${EXT_REMOTES:-$(cd "$(dirname "$0")/../../ext/web-ext" 2>/dev/null && pwd)/remotes}"

if [ -z "${EXT_REMOTES}" ] || [ ! -d "${EXT_REMOTES}" ]; then
    echo "ext host not found at ${EXT_REMOTES}" >&2
    exit 1
fi

dest="${EXT_REMOTES}/translator/envelope.json"
mkdir -p "$(dirname "$dest")"
curl -fsS "${BACK}/translator/v1/sdui/envelope.json" -o "${dest}"
echo "wrote ${dest}"
echo "next: (cd ext/web-ext && npm run build), then reload the extension"
