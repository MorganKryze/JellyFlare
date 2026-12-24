# JellyFlare - A Jellyfin Plugin

![Jellyfin](https://img.shields.io/badge/Jellyfin-10.11.10%20%7C%2012.x-00a4dc?logo=jellyfin&logoColor=white) ![Client](https://img.shields.io/badge/compatibility-web%20clients%20only-4A90D9?logo=javascript&logoColor=white) ![Issues](https://img.shields.io/github/issues/MorganKryze/JellyFlare?logo=github&logoColor=white) ![Version](https://img.shields.io/github/v/release/MorganKryze/JellyFlare?logo=semantic-release&logoColor=white&label=version&color=AA5CC3) ![Last Commit](https://img.shields.io/github/last-commit/MorganKryze/JellyFlare/main?logo=github&logoColor=white&label=Last%20Updated&color=AA5CC3&cacheSeconds=3600) ![License](https://img.shields.io/github/license/MorganKryze/JellyFlare?logoColor=white)

![Banner](./assets/banner-readme.png)

Put announcements where your users will actually see them: a customisable banner at the top of Jellyfin, with rotating messages, scheduling, and link support.

## Features

<img src="./assets/demo.gif" width="100%" alt="Demo" />

- 🔄 Rotating messages with configurable display and pause durations
- 🎨 Per-message background and text colour with a named preset palette
- 📅 Flexible per-message scheduling: always, fixed date range, annual (e.g. Christmas), monthly (nth weekday, e.g. last Friday), weekly, or daily time window
- 📌 Permanent banner library: save multiple entries and pick the active one; supersedes all rotation messages when enabled
- 🎛️ Configurable dismiss controls: show/hide × and "hide all" buttons, with custom sizes and label
- 🔗 Optional click-through URL per message; clicking the banner opens a link in a new tab
- 🙈 Option to hide the banner while browsing the admin dashboard
- 🔁 Cross-tab dismiss sync: dismissing a message in one tab instantly hides it in all other open tabs
- 🛠️ **Maintenance mode** _(new)_: instantly block non-admin users at the API level with a
  full-screen overlay; overlay also appears on the login page so kicked-out users see an
  explanation; optional link to an external status page; schedule activation, deactivation, and
  server restarts automatically

## Prerequisites

Install these before adding JellyFlare.

1. **Jellyfin 10.11.10+ or 12.x** ([jellyfin.org](https://jellyfin.org)). Earlier versions are not supported. Since 1.18.0, each release ships one build per Jellyfin line (.NET 9 for 10.11, .NET 10 for 12) under the same version number; your server installs the matching one automatically.

2. **JavaScript Injector** (by n00bcodr) — always required; it delivers the banner script to the browser.
   Add this repository in **Dashboard → Plugins → Repositories**, then install it from the Catalog:

   ```plain
   Jellyfin 10.11: https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/10.11/manifest.json
   Jellyfin 12.x:  https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/12/manifest.json
   ```

3. **File Transformation** (by IAmParadox27) — **required on 10.11, optional on 12.x.**
   On 10.11, JS Injector uses File Transformation to inject the script. On 12.x, JS Injector can inject on its own, and File Transformation 3.0.3+ (12.x build) works too. Add this repository in **Dashboard → Plugins → Repositories**, then install it from the Catalog:

   ```plain
   https://www.iamparadox.dev/jellyfin/plugins/manifest.json
   ```

   > **Upgrading from 10.11 to 12.x:** don't keep a 10.11 build of File Transformation. An incompatible File Transformation stops the banner from injecting. Update it to its 12.x build or remove it.

> **Note:** the old 10.10 manifest builds silently fail.

## Installation

### Via plugin repository _(recommended)_

1. Go to **Dashboard → Plugins → Repositories** and add:

   ```plain
   https://raw.githubusercontent.com/MorganKryze/jellyflare/main/manifest.json
   ```

2. Go to **Catalog**, find **JellyFlare**, and install it.
3. Restart Jellyfin, then open **Dashboard → Plugins → JellyFlare**.

### Manual

1. Download the ZIP from the [latest release](https://github.com/MorganKryze/jellyflare/releases/latest).
2. Create `<data-dir>/plugins/JellyFlare/` and unzip the archive into it.
3. Restart Jellyfin, then open **Dashboard → Plugins → JellyFlare**.

## Why JellyFlare?

You can already inject arbitrary CSS or JS into Jellyfin using JS Injector alone. So why add another plugin?

Because maintaining a hand-written script gets old fast. JellyFlare gives you:

- **A proper admin UI**: add, edit, and reorder messages from the dashboard; no file editing, no restarts.
- **Scheduling**: show a message only during a fixed date range, every Christmas, specific weekdays, or a daily time window; the script handles it automatically.
- **A permanent-banner library**: save multiple pinned entries and switch the active one in one click.
- **Persistence**: configuration is stored by Jellyfin and survives upgrades; nothing lives in a file you have to back up manually.

If a one-liner banner is all you need, a raw JS Injector script is fine. If you want something you can actually manage, JellyFlare is the upgrade.

## Configuration

The plugin page has four tabs. See [docs/configuration.md](./docs/configuration.md) for field-level details.

### 📌 Permanent tab

Pin a banner that overrides all rotation messages, useful for outage notices or time-sensitive announcements. Manage a library of entries and switch the active one without losing the others.

<details>
<summary>Screenshot</summary>

![Permanent tab](./assets/screenshots/permanent.png)

</details>

### 🔄 Rotation tab

Manage the pool of rotating messages: add, reorder, enable/disable individual entries, and set display timing. Each message has its own colour, optional URL, and schedule.

**Show chance:** to avoid showing banners on every visit, set a chance (1 to 100%) for the whole rotation, and optionally per message. It is rolled once each time a user opens or reloads Jellyfin: at 20%, rotation banners appear on about 1 visit in 5. Both chances combine (rotation 50% and a message at 50% = that message on about 1 visit in 4). The permanent banner and maintenance mode are never left to chance.

<details>
<summary>Screenshot</summary>

![Rotation tab](./assets/screenshots/rotation.png)

</details>

### ⚙️ Settings tab

Control visibility (optionally show on admin pages, off by default), appearance (font size, banner height, alignment, transition speed), timing (display and pause durations), dismiss controls (permanent dismissibility, rotation × and "hide all" buttons, shared button size), the named colour preset palette, and per-user banner muting (let users hide banners from their own Display settings, with a configurable warning).

<details>
<summary>Screenshot</summary>

![Settings tab](./assets/screenshots/settings.png)

</details>

### 🛠️ Maintenance tab

Put the server into maintenance mode with one click: all non-admin users are disabled at the
API level and see a full-screen overlay (on every page, including the login screen). Set a
custom message and an optional link to an external status page. Admins can dismiss the overlay
to keep working, and sign in from the login page through its **Administrator sign-in** button. Deactivating re-enables only the users who were active before maintenance
started. Use the Automation section to schedule a maintenance window (activate and optionally
deactivate at a set time) or trigger a server restart automatically.

<details>
<summary>Screenshot</summary>

![Maintenance tab](./assets/screenshots/maintenance.png)

</details>

### 🔕 User override

Each user can mute the rotating and/or permanent banner for their own account from their Jellyfin **Display** settings, in a **JellyFlare announcements** section. The choice is stored per account (so it follows them across devices) and never affects maintenance mode. Admins can disable this entirely or reword the warning from the Settings tab.

<details>
<summary>Screenshot</summary>

![User override](./assets/screenshots/display-settings.png)

</details>

## Project status

JellyFlare has reached a state I consider feature-complete for what I originally set out to build, so I do not plan to drive large new features myself going forward. The plugin is stable, documented, and working well in daily use.

That said, I am still here. Bug reports, feature ideas, and pull requests are always welcome; [open an issue](https://github.com/MorganKryze/JellyFlare/issues/new/choose) and I will read it. Where JellyFlare goes from here will be shaped by the community as much as by me, so if there is something you want to see, please bring it.

## More Jellyfin projects

If JellyFlare is useful to you, have a look at my other Jellyfin projects:

- **[JellyLinks](https://github.com/MorganKryze/JellyLinks)**: signed, expiring download links to your library's original files, for download managers, with quotas, revocation and an admin panel.
- **[JellyFlare](https://github.com/MorganKryze/JellyFlare)** _(this project)_: a customisable announcement banner at the top of Jellyfin, with rotating messages, scheduling and link support.

## Troubleshooting

**Banner not showing?**

- Restart Jellyfin after installing each plugin.
- Verify **JavaScript Injector** shows as _Active_ (not just installed).
- **On Jellyfin 10.11:** verify **File Transformation** is also _Active_.
- **On Jellyfin 12.x:** if **File Transformation** is installed, make sure it is its 12.x build (3.0.3+) and _Active_. A leftover 10.11 build blocks the banner from injecting; update or remove it.
- Check that you used the manifest URLs for your Jellyfin version from Prerequisites. The 10.10 builds silently fail.
- Open your browser's developer console and look for errors from `banner.js`; a 404 means JellyFlare's API is unreachable, likely a missing restart.

If the issue persists, [open a bug report](https://github.com/MorganKryze/JellyFlare/issues/new/choose). The template will ask for the details needed to diagnose it.

## Development

See [docs/development.md](./docs/development.md) for build instructions, the Docker dev loop, and the release workflow.

## Security

To report a vulnerability privately, use **Security → Report a vulnerability** on the GitHub
repository page. See [SECURITY.md](./.github/SECURITY.md) for the full security policy and a
disclosure of all known considerations.

## AI Disclosure

Parts of this project were developed and documented with AI assistance. All code and content were reviewed, tested, and validated by me personally.

## License

GNU General Public License v3. See [LICENSE](LICENSE). Use, modify, and redistribute freely, but any distributed derivative must also be GPL v3 and open source.
