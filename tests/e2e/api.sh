#!/usr/bin/env bash
# Usage: api.sh <base-url>   (needs users admin/admin123 and bob/bob123, see setup.sh)
# REST checks for every JellyFlare endpoint. Exit code = number of failures.
J=$1; PASS=0; FAIL=0
AUTH='MediaBrowser Client="e2e", Device="curl", DeviceId="e2e-api", Version="1.0"'
login() { curl -s -X POST "$J/Users/AuthenticateByName" -H "Authorization: $AUTH" -H 'Content-Type: application/json' -d "{\"Username\":\"$1\",\"Pw\":\"$2\"}" | jq -r .AccessToken; }
A="Authorization: $AUTH, Token=\"$(login admin admin123)\""
B="Authorization: $AUTH, Token=\"$(login bob bob123)\""
BOBID=$(curl -s "$J/Users" -H "$A" | jq -r '.[] | select(.Name=="bob").Id')
ok() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1: got '$2' want '$3'"; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
post() { code -X POST "$J/JellyFlare/config" -H "$A" -H 'Content-Type: application/json' -d "$1"; }
cfg() { curl -s "$J/JellyFlare/config" -H "$B" | jq -r "$1"; }
maint() { code -X POST "$J/JellyFlare/maintenance" -H "${2:-$A}" -H 'Content-Type: application/json' -d "$1"; }
bobdisabled() { curl -s "$J/Users/$BOBID" -H "$A" | jq -r .Policy.IsDisabled; }

CFG='{"rotationEnabled":true,"displayDuration":5,"pauseDuration":1,"bannerHeight":36,"textAlign":"center","transitionSpeed":"normal",
 "rotationMessages":[{"text":"Hello from JellyFlare","bg":"#1e3a8a","color":"#ffffff","url":"https://jellyfin.org","enabled":true,"schedule":{"type":"always"},"routes":[]}],
 "permanentOverride":{"enabled":false,"activeIndex":-1,"entries":[]},"colorPresets":[]}'
with() { printf '%s' "$CFG" | jq -c "$1"; }

echo "== config & script"
ok "GET config as user = 200"                  "$(code "$J/JellyFlare/config" -H "$B")" 200
ok "GET banner.js = 200"                       "$(code "$J/JellyFlare/banner.js" -H "$B")" 200
ok "POST config anonymous = 401"               "$(code -X POST "$J/JellyFlare/config" -H 'Content-Type: application/json' -d "$CFG")" 401
ok "POST config non-admin = 403"               "$(code -X POST "$J/JellyFlare/config" -H "$B" -H 'Content-Type: application/json' -d "$CFG")" 403
ok "POST config javascript: url = 400"         "$(post "$(with '.rotationMessages[0].url="javascript:alert(1)"')")" 400
ok "POST config unknown schedule type = 400"   "$(post "$(with '.rotationMessages[0].schedule.type="hourly"')")" 400
ok "POST config admin = 204"                   "$(post "$CFG")" 204
ok "config persisted"                          "$(cfg '.rotationMessages[0].text')" "Hello from JellyFlare"
ok "lastModified set"                          "$(cfg '.lastModified > 0')" true
ok "bannerHeight clamped (200 → 80)"           "$(post "$(with '.bannerHeight=200')" >/dev/null; cfg .bannerHeight)" 80

echo "== show chance"
post "$CFG" >/dev/null
ok "defaults to 100"                           "$(cfg '[.rotationShowChance, .rotationMessages[0].showChance] | join(",")')" "100,100"
ok "35 / 40 persisted"                         "$(post "$(with '.rotationShowChance=35 | .rotationMessages[0].showChance=40')" >/dev/null; cfg '[.rotationShowChance, .rotationMessages[0].showChance] | join(",")')" "35,40"
ok "clamped 0 → 1, 150 → 100"                  "$(post "$(with '.rotationShowChance=0 | .rotationMessages[0].showChance=150')" >/dev/null; cfg '[.rotationShowChance, .rotationMessages[0].showChance] | join(",")')" "1,100"
post "$CFG" >/dev/null

echo "== injection"
ok "config page listed"                        "$(curl -s "$J/web/ConfigurationPages" -H "$A" | jq -r '[.[].Name] | index("JellyFlare") != null')" true
ok "config page served"                        "$(code "$J/web/ConfigurationPage?name=JellyFlare" -H "$A")" 200
ok "index.html loads JS Injector"              "$(curl -s "$J/web/index.html" | grep -q 'JavaScriptInjector/public.js' && echo yes)" yes
ok "public.js carries banner.js"               "$(curl -s "$J/JavaScriptInjector/public.js" | grep -q 'jf-maintenance-overlay' && echo yes)" yes

echo "== maintenance"
ok "GET maintenance anonymous = 200"           "$(code "$J/JellyFlare/maintenance")" 200
ok "POST maintenance bad statusUrl = 400"      "$(maint '{"isActive":false,"statusUrl":"javascript:x"}')" 400
ok "POST maintenance non-admin = 403"          "$(maint '{"isActive":true}' "$B")" 403
ok "bob enabled before"                        "$(bobdisabled)" false
ok "activate = 204"                            "$(maint '{"isActive":true,"message":"Down for upgrade"}')" 204
ok "state is public"                           "$(curl -s "$J/JellyFlare/maintenance" | jq -r '[.isActive, .message] | join("/")')" "true/Down for upgrade"
ok "bob disabled"                              "$(bobdisabled)" true
ok "bob login refused"                         "$(code -X POST "$J/Users/AuthenticateByName" -H "Authorization: $AUTH" -H 'Content-Type: application/json' -d '{"Username":"bob","Pw":"bob123"}' | grep -qE '^40[13]$' && echo yes)" yes
ok "admin still enabled"                       "$(curl -s "$J/Users/Me" -H "$A" | jq -r .Policy.IsDisabled)" false
ok "deactivate = 204"                          "$(maint '{"isActive":false}')" 204
ok "bob re-enabled"                            "$(bobdisabled)" false

echo "== scheduled task"
TID=$(curl -s "$J/ScheduledTasks" -H "$A" | jq -r '.[] | select(.Key|test("JellyFlare";"i")) // select(.Name|test("JellyFlare|[Mm]aintenance schedule")) | .Id' | head -1)
ok "task registered"                           "$([ -n "$TID" ] && echo yes)" yes
code -X POST "$J/ScheduledTasks/Running/$TID" -H "$A" >/dev/null; sleep 4
ok "task last run Completed"                   "$(curl -s "$J/ScheduledTasks/$TID" -H "$A" | jq -r .LastExecutionResult.Status)" Completed

echo "== api: $PASS passed, $FAIL failed"
exit "$FAIL"
