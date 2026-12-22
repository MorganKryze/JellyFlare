#!/usr/bin/env bash
# Usage: setup.sh <base-url> <jsinjector-manifest-url> <jellyflare-manifest-url>
# Fresh server → wizard → users admin/admin123 + bob/bob123 → repositories →
# install JS Injector + JellyFlare from the catalogues (latest compatible, as the dashboard does) → restart.
set -euo pipefail
J=$1; JSI_REPO=$2; JF_REPO=$3
AH='MediaBrowser Client="e2e", Device="curl", DeviceId="e2e-setup", Version="1.0"'
ready() { for _ in $(seq 1 150); do curl -s "$J/System/Info/Public" 2>/dev/null | jq -e .Version >/dev/null 2>&1 && return; sleep 2; done; echo "server never came up" >&2; exit 1; }
token() { curl -s -X POST "$J/Users/AuthenticateByName" -H "Authorization: $AH" -H 'Content-Type: application/json' -d '{"Username":"admin","Pw":"admin123"}' | jq -r .AccessToken; }

ready
echo "server: $(curl -s "$J/System/Info/Public" | jq -r .Version)"
curl -sf -X POST "$J/Startup/Configuration" -H 'Content-Type: application/json' -d '{"UICulture":"en-US","MetadataCountryCode":"US","PreferredMetadataLanguage":"en"}'
curl -sf "$J/Startup/User" >/dev/null
curl -sf -X POST "$J/Startup/User" -H 'Content-Type: application/json' -d '{"Name":"admin","Password":"admin123"}'
curl -sf -X POST "$J/Startup/Complete"
A="Authorization: $AH, Token=\"$(token)\""
curl -sf -X POST "$J/Users/New" -H "$A" -H 'Content-Type: application/json' -d '{"Name":"bob","Password":"bob123"}' >/dev/null
curl -sf -X POST "$J/Repositories" -H "$A" -H 'Content-Type: application/json' -d "[
  {\"Name\":\"Jellyfin Stable\",\"Url\":\"https://repo.jellyfin.org/files/plugin/manifest.json\",\"Enabled\":true},
  {\"Name\":\"JS Injector\",\"Url\":\"$JSI_REPO\",\"Enabled\":true},
  {\"Name\":\"JellyFlare\",\"Url\":\"$JF_REPO\",\"Enabled\":true}]"
PK=$(curl -s "$J/Packages" -H "$A")
printf '%s' "$PK" | jq -r '.[] | select(.name=="JellyFlare") | "catalogue as seen by server: " + ([.versions[0:2][] | "\(.version)/\(.targetAbi)"] | join(", "))'
JSI=$(printf '%s' "$PK" | jq -r '.[] | select(.name=="JavaScript Injector").guid')
curl -sf -X POST "$J/Packages/Installed/JavaScript%20Injector?assemblyGuid=$JSI" -H "$A"
curl -sf -X POST "$J/Packages/Installed/JellyFlare?assemblyGuid=a6c0b0ea-4f02-4c47-b8ff-5e27e8c0d0e5" -H "$A"
for _ in $(seq 1 60); do [ "$(curl -s "$J/Packages/Installing" -H "$A" | jq length)" = 0 ] && break; sleep 1; done
curl -s -X POST "$J/System/Restart" -H "$A" >/dev/null || true
sleep 10; ready; sleep 3
curl -s "$J/Plugins" -H "Authorization: $AH, Token=\"$(token)\"" \
  | jq -r '.[] | select(.Name|test("JellyFlare|JavaScript|Transformation")) | "plugin: \(.Name) \(.Version) \(.Status)"'
