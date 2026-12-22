# Development

## Building from source

```bash
git clone https://github.com/MorganKryze/jellyflare.git
cd jellyflare
dotnet build --configuration Release
```

Requires the .NET 10 SDK or newer. One build produces two DLLs:

- `Jellyfin.Plugin.JellyFlare/bin/Release/net9.0/Jellyfin.Plugin.JellyFlare.dll` for Jellyfin 10.11
- `Jellyfin.Plugin.JellyFlare/bin/Release/net10.0/Jellyfin.Plugin.JellyFlare.dll` for Jellyfin 12.x

## Local testing with Docker

A Docker Compose file and `Makefile` provide a full dev loop using the LinuxServer.io Jellyfin image.

### Quick start

```bash
make deploy   # setup → build → start (run once)
```

Open `http://localhost:8096` and complete the setup wizard.

### Dev loop

```bash
make update   # build → copy DLL → restart container → tail logs
```

### Available targets

| Target    | Description                                                   |
| --------- | ------------------------------------------------------------- |
| `deploy`  | First-time bootstrap: download deps, build, start container   |
| `setup`   | Download JS Injector + File Transformation, write `meta.json` |
| `build`   | Build DLL and copy it to the plugin directory                 |
| `update`  | Build, copy DLL, restart container, tail logs                 |
| `up`      | `docker compose up -d` + tail logs                            |
| `down`    | `docker compose down`                                         |
| `restart` | Restart the Jellyfin container                                |
| `logs`    | Tail Jellyfin container logs                                  |
| `clean`   | Remove `bin/`, `obj/`, and `docker/config/`                   |
| `bump`    | Bump version locally: `make bump V=1.2.0`                     |
| `e2e`     | End-to-end tests of the working tree (see below)              |
| `e2e-published` | Same tests against the published catalogue              |

## End-to-end tests

`make e2e` checks what users would actually get, on throwaway containers:

1. Packages the working tree with the release workflow's own steps (`tests/e2e/package-local.sh`, run in the .NET 10 SDK image), as version 99.0.0 so it wins over published releases.
2. For each image in `E2E_IMAGES` (default: production 12.4 and 10.11.11), `tests/e2e/run.sh` starts a fresh Jellyfin, runs the setup wizard, installs JS Injector and JellyFlare from the catalogues the way the dashboard does, then runs:
   - `api.sh`: every REST endpoint, permissions, validation and clamping, maintenance on/off;
   - `browser.js` (Playwright): banner placement, reload, no blink while browsing, page filter, dashboard hiding, maintenance overlay and admin sign-in, show chance, admin page save.
3. Removes the container. Logs and screenshots stay in the printed folder.

Needs Docker, Node, Ruby (ships with macOS) and Python 3. One image takes about 6 minutes. Run before every release; `make e2e-published` after it. Other images: `make e2e E2E_IMAGES="jellyfin/jellyfin:12.4"`; keep a container for debugging with `KEEP=1 tests/e2e/run.sh <image> .e2e/dist`.

## Releasing a new version

1. On GitHub: **Releases → Draft a new release** → create tag `v1.2.0` targeting `main`.
   Write release notes in the body; they become the `changelog` field in `manifest.json`.
   Then publish.
2. CI automatically:
   - patches `AssemblyVersion` and `FileVersion` in the csproj from the tag
   - builds and zips the DLL + icon
   - prepends a new entry to `manifest.json` (with MD5 checksum and your release notes)
   - pushes a `chore: update manifest for vX.X.X` commit back to `main`
   - attaches the ZIP to the GitHub release
3. Run `git pull` before your next local change. The CI pushes a manifest commit back to `main`.

> `make bump V=1.2.0` is still available if you need to bump the csproj locally (e.g. to verify a build), but it is no longer required before releasing.
