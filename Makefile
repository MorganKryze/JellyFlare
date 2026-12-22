.PHONY: build deploy update up down restart logs setup clean bump e2e e2e-published \
        _jsinjector _filetransform _meta

# Dev loop targets Jellyfin 12.4 (docker/compose.yml). 10.11 checks: docker/compose.v10.yml.
PLUGIN_DLL := Jellyfin.Plugin.JellyFlare/bin/Release/net10.0/Jellyfin.Plugin.JellyFlare.dll
PLUGIN_DIR := docker/config/data/plugins/JellyFlare
COMPOSE    := docker compose -f docker/compose.yml
CSPROJ     := Jellyfin.Plugin.JellyFlare/JellyFlare.csproj

# ── build ──────────────────────────────────────────────────────────────────────

build:
	dotnet build --configuration Release
	mkdir -p $(PLUGIN_DIR)
	cp $(PLUGIN_DLL) $(PLUGIN_DIR)/

# ── docker ─────────────────────────────────────────────────────────────────────

up:
	$(COMPOSE) up -d
	$(COMPOSE) logs -f

down:
	$(COMPOSE) down

restart:
	$(COMPOSE) restart jellyfin

logs:
	@$(COMPOSE) ps --services --filter status=running | grep -q jellyfin \
		|| (echo "Jellyfin is not running — use 'make up' or 'make dev' first."; exit 1)
	$(COMPOSE) logs -f jellyfin

# ── dev loop ───────────────────────────────────────────────────────────────────

## build → copy DLL → refresh meta.json → restart container → logs
update: build _meta
	$(COMPOSE) restart jellyfin
	$(COMPOSE) logs -f

# ── setup ──────────────────────────────────────────────────────────────────────

## first-time bootstrap: setup → build → start (run once)
deploy: setup build up

## download dependencies and write plugin metadata
setup: _jsinjector _filetransform _meta
	@echo "→ Setup complete."

_jsinjector:
	@echo "→ [1/3] Downloading JS Injector..."
	@mkdir -p docker/config/data/plugins/JavaScriptInjector
	@URL=$$(curl -s https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/12/manifest.json \
		| python3 -c "import json,sys; d=json.load(sys.stdin); \
		  print(next(p['versions'][0]['sourceUrl'] for p in d if 'JavaScript' in p.get('name','')))") \
	&& curl -sL -o /tmp/jsinjector.zip "$$URL" \
	&& unzip -qo /tmp/jsinjector.zip -d docker/config/data/plugins/JavaScriptInjector \
	&& rm /tmp/jsinjector.zip

_filetransform:
	@echo "→ [2/3] Downloading File Transformation..."
	@mkdir -p "docker/config/data/plugins/File Transformation"
	@URL=$$(curl -s https://www.iamparadox.dev/jellyfin/plugins/manifest.json \
		| python3 -c "import json,sys; d=json.load(sys.stdin); \
		  ft=next(p for p in d if 'Transformation' in p.get('name','')); \
		  print(next(v['sourceUrl'] for v in ft['versions'] if v.get('targetAbi')=='12.4.0.0'))") \
	&& curl -sL -o /tmp/filetransform.zip "$$URL" \
	&& unzip -qo /tmp/filetransform.zip -d "docker/config/data/plugins/File Transformation" \
	&& rm /tmp/filetransform.zip

_meta:
	@echo "→ [3/3] Writing plugin metadata..."
	@mkdir -p $(PLUGIN_DIR)
	@cp assets/icon.png $(PLUGIN_DIR)/
	@jq '.[0] | {category:.category,changelog:.versions[0].changelog,description:.description, \
	      guid:.guid,name:.name,overview:.overview,owner:.owner, \
	      targetAbi:.versions[0].targetAbi,timestamp:.versions[0].timestamp, \
	      version:.versions[0].version,status:"Active",autoUpdate:true,assemblies:[]}' \
		manifest.json > $(PLUGIN_DIR)/meta.json

# ── end-to-end tests ───────────────────────────────────────────────────────────
# Throwaway containers, install from a catalogue like the dashboard, API + browser checks.
E2E_IMAGES ?= lscr.io/linuxserver/jellyfin:12.4ubu2604-ls65 lscr.io/linuxserver/jellyfin:10.11.11

## test the working tree (packaged with the release workflow's own steps)
e2e:
	tests/e2e/package-local.sh .e2e/dist
	@fail=0; for img in $(E2E_IMAGES); do tests/e2e/run.sh $$img .e2e/dist || fail=1; done; exit $$fail

## test what is published (GitHub catalogue)
e2e-published:
	@fail=0; for img in $(E2E_IMAGES); do tests/e2e/run.sh $$img || fail=1; done; exit $$fail

# ── version bump ───────────────────────────────────────────────────────────────

## usage: make bump V=1.2.0
bump:
ifndef V
	$(error Usage: make bump V=1.2.0)
endif
	@sed -i '' 's|<AssemblyVersion>.*</AssemblyVersion>|<AssemblyVersion>$(V).0</AssemblyVersion>|' $(CSPROJ)
	@sed -i '' 's|<FileVersion>.*</FileVersion>|<FileVersion>$(V).0</FileVersion>|' $(CSPROJ)
	@echo "→ Version bumped to $(V).0 — commit, push, then create tag v$(V) on GitHub."

# ── clean ──────────────────────────────────────────────────────────────────────

clean:
	rm -rf Jellyfin.Plugin.JellyFlare/bin Jellyfin.Plugin.JellyFlare/obj
	rm -rf docker/config
