#!/usr/bin/env bash
# Usage: tests/e2e/package-local.sh <out-dir> [version]
# Packages the working tree with the release workflow's own steps (read from build.yml, run in
# the .NET 10 SDK image), so tests exercise exactly what CI would publish. Writes the zips and a
# manifest whose sourceUrls point to http://host.docker.internal:8765 (see run.sh).
# Version defaults to 99.0.0 so the server always picks it over published releases.
set -euo pipefail
OUT=$1; VERSION=${2:-99.0.0}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d "${TMPDIR:-/tmp}/jellyflare-pkg.XXXXXX"); trap 'rm -rf "$WORK"' EXIT

rsync -a --exclude .git --exclude docker --exclude bin --exclude obj --exclude node_modules --exclude .e2e "$ROOT/" "$WORK/repo/"
# ponytail: steps come from build.yml (Ruby ships with macOS); only git/gh calls are dropped.
ruby -ryaml -rjson -e 'puts JSON.dump(YAML.load_file(ARGV[0])["jobs"]["build"]["steps"].map{|s|[s["name"],s["run"]||""]}.to_h)' \
  "$ROOT/.github/workflows/build.yml" > "$WORK/steps.json"
python3 - "$WORK" <<'EOF'
import json, re, sys
w = sys.argv[1]
steps = json.load(open(f'{w}/steps.json'))
upd = steps['Update manifest']
upd = re.sub(r'BASE_URL="[^"]*"', 'BASE_URL="http://host.docker.internal:8765"', upd)
upd = re.sub(r'CHANGELOG="\$\(gh .*?\n', 'CHANGELOG="local e2e build"\n', upd)
upd = re.sub(r'\n\s*git (fetch|checkout|config|add|commit|push).*', '', upd)
script = 'set -euo pipefail\napt-get update -qq >/dev/null && apt-get install -y -qq jq zip >/dev/null\ncd /w/repo\n'
for n in ['Bump version in csproj', 'Restore', 'Build', 'Package']:
    script += steps[n] + '\n'
open(f'{w}/run.sh', 'w').write(script + upd + '\n')
EOF
docker run --rm -e GITHUB_REF_NAME="v$VERSION" -e GITHUB_REPOSITORY=MorganKryze/JellyFlare \
  -v "$WORK:/w" mcr.microsoft.com/dotnet/sdk:10.0 bash /w/run.sh > "$WORK/build.log" 2>&1 \
  || { tail -30 "$WORK/build.log"; exit 1; }
rm -rf "$OUT"; mkdir -p "$OUT"
cp "$WORK"/repo/dist/*.zip "$WORK/repo/manifest.json" "$OUT/"
jq -r '.[0].versions[0:2][] | "packaged \(.version) for targetAbi \(.targetAbi)"' "$OUT/manifest.json"
