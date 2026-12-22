#!/usr/bin/env bash
# Usage: tests/e2e/run.sh <jellyfin-image> [catalogue]
#   catalogue = a manifest URL (default: the published one)
#             | a directory from package-local.sh (served on :8765 for the container)
# Starts a throwaway Jellyfin, installs JS Injector + JellyFlare from the catalogues like the
# dashboard does, runs api.sh and browser.js, removes the container (KEEP=1 keeps it). Exit code = failures.
set -uo pipefail
IMAGE=$1; CAT=${2:-https://raw.githubusercontent.com/MorganKryze/jellyflare/main/manifest.json}
HERE=$(cd "$(dirname "$0")" && pwd)
PORT=${PORT:-8110}; NAME="jellyflare-e2e-$PORT"
# n00bcodr's 12 manifest lists both the 12.x and 10.11 builds; the server picks its own.
JSI_REPO=${JSI_REPO:-https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/12/manifest.json}
OUT=${OUT:-$(mktemp -d "${TMPDIR:-/tmp}/jellyflare-e2e.XXXXXX")}; mkdir -p "$OUT/config" "$OUT/shots"
SERVER_PID=

cleanup() { [ -n "${KEEP:-}" ] || docker rm -f "$NAME" >/dev/null 2>&1; [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null; }
trap cleanup EXIT

if [ -d "$CAT" ]; then
  (cd "$CAT" && exec python3 -m http.server 8765 --bind 0.0.0.0 >/dev/null 2>&1) & SERVER_PID=$!
  CAT=http://host.docker.internal:8765/manifest.json
fi
[ -d "$HERE/node_modules/playwright" ] || { npm install --prefix "$HERE" --silent >/dev/null && (cd "$HERE" && npx playwright install chromium >/dev/null); }

echo "### $IMAGE  (catalogue: $CAT, logs+screenshots: $OUT)"
docker rm -f "$NAME" >/dev/null 2>&1
docker run -d -q --name "$NAME" -e PUID=1000 -e PGID=1000 -e TZ=Europe/Paris \
  --add-host=host.docker.internal:host-gateway -v "$OUT/config:/config" -p "$PORT:8096" "$IMAGE" >/dev/null || exit 1

J="http://localhost:$PORT"
bash "$HERE/setup.sh" "$J" "$JSI_REPO" "$CAT" || { echo "SETUP FAILED"; docker logs "$NAME" 2>&1 | tail -20; exit 1; }
bash "$HERE/api.sh" "$J" > "$OUT/api.log"; API=$?
node "$HERE/browser.js" "$J" "$OUT/shots" > "$OUT/browser.log" 2>&1; BROWSER=$?
docker logs "$NAME" > "$OUT/jellyfin.log" 2>&1
grep -E '^FAIL' "$OUT/api.log" "$OUT/browser.log" | sed 's|.*/||'
ERRS=$(grep -cE '\[ERR\].*JellyFlare' "$OUT/jellyfin.log")
echo "### $IMAGE: $(tail -1 "$OUT/api.log" | sed 's/== //'), $(tail -1 "$OUT/browser.log" | sed 's/== //'), JellyFlare errors in server log: $ERRS"
exit $((API + BROWSER + ERRS))
