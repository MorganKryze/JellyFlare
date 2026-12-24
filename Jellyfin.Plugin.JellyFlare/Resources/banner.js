(function () {
    "use strict";

    // Prevent double-execution (JS Injector + direct <script> tag).
    if (document.getElementById("jf-jellyflare")) return;

    var CONFIG = null; // loaded asynchronously from /JellyFlare/config

    // --- Named constants ---
    var BANNER_Z_INDEX = 999999;
    var POPUP_Z_INDEX = 999998;
    var MOBILE_BREAKPOINT = 600;
    var POPUP_CLOSE_DELAY = 200; // ms to wait for fade-out before removing popup element
    var RESIZE_DEBOUNCE = 100;   // ms debounce on window resize before recomputing margin
    var NAV_DEBOUNCE = 50;       // ms debounce on SPA navigation events
    var SEL_SKIN_HEADER = ".skinHeader";
    var SEL_SKIN_BODY_PAGE = ".skinBody .page";
    // Jellyfin 12 promotes the "modern" web UI (MUI) to the default on non-TV devices.
    // Its top nav is a fixed MUI AppBar, not .skinHeader (which is left in the DOM but
    // display:none). Detected at runtime so one build serves both 10.11 and 12.
    var SEL_MODERN_APPBAR = "header.MuiAppBar-root";

    var BANNER_H = 36;
    var BANNER_H_MOBILE = 42;
    var TRANSITION_MS = 300; // kept in sync with transitionSpeed after config load
    var rotationTimer = null;
    // Pending "hide after fade-out". Showing a new message cancels it, otherwise a fade
    // started for the previous message would hide the new one.
    var fadeTimer = null;
    var dismissedMessages = new Set();
    var dismissAll = false;
    var permanentDismissed = false;
    var PERM_DISMISS_KEY = "__permanent__";
    var shuffledQueue = [];
    // Show chance (#15): rolled once per page load, so in-app navigation never re-rolls.
    // Compared against the live config, so a changed percentage applies without a reload.
    var ROTATION_ROLL = Math.random() * 100;
    var messageRolls = new Map(); // message text → roll
    var currentMessage = null;
    var isPermanent = false;
    var isInPause = false;
    var skinHeaderObserver = null;
    var resizeTimer = null;
    var resizeHandler = null;
    var hideScrollObserver = null;
    var urlPopup = null;
    var _urlPopupOutside = null;
    var _urlPopupKey = null;

    var STORAGE_KEY = "jf-dismissed-v1";

    // --- Per-user banner mute (stored in Jellyfin DisplayPreferences, per account) ---
    var DISPLAY_PREFS_ID = "jellyflare";       // DisplayPreferences id namespace
    var DISPLAY_PREFS_CLIENT = "jellyflare";   // DisplayPreferences client/app namespace
    var MUTE_ROTATION_KEY = "muteRotation";    // CustomPrefs key
    var MUTE_PERMANENT_KEY = "mutePermanent";  // CustomPrefs key
    var PREFS_SECTION_ID = "jf-prefs-section"; // injected settings section id
    var DISPLAY_PREFS_ROUTE = "mypreferencesdisplay"; // Jellyfin user Display settings route
    // Keep byte-identical with PluginConfiguration.MuteWarningText and CONFIG_DEFAULTS.muteWarningText.
    var DEFAULT_MUTE_WARNING = "Banners keep you informed about important server news and notices. Muting them is for your convenience; you may miss updates from your administrator.";
    var muteRotation = false;
    var mutePermanent = false;
    var _displayPrefs = null; // cached DisplayPreferences object for write-back
    var _prefsInjectTries = 0;
    var PREFS_INJECT_TRIES = 25; // × 200 ms: how long to wait for the Display page to render
    var CONFIG_LAST_MODIFIED = 0; // tracks the lastModified stamp of the loaded config

    var MAINTENANCE = null;
    var IS_ADMIN = false;
    var maintenanceOverlay = null;
    var adminDismissed = false;
    var OVERLAY_Z_INDEX = 1000000; // above BANNER_Z_INDEX (999999)

    // Cross-tab dismiss sync via BroadcastChannel (graceful degradation if unavailable).
    var bc = null;
    try { bc = new BroadcastChannel("jf-banner-v1"); } catch (e) {}

    function isAdminPage() {
        return /\b(dashboard|configurationpage|users|useredit|userprofiles|networking|devices|playback|dlna|notifications|libraries|metadata|subtitles|log|scheduledtasks|apikeys|activity|plugins|encodingsettings|streamingsettings)\b/.test(window.location.hash);
    }

    function checkTimeWindow(now, timeStart, timeEnd) {
        if (!timeStart && !timeEnd) return true;
        var nowMins = now.getHours() * 60 + now.getMinutes();
        if (timeStart) {
            var sp = timeStart.split(':');
            if (nowMins < parseInt(sp[0], 10) * 60 + parseInt(sp[1], 10)) return false;
        }
        if (timeEnd) {
            var ep = timeEnd.split(':');
            if (nowMins > parseInt(ep[0], 10) * 60 + parseInt(ep[1], 10)) return false;
        }
        return true;
    }

    function isInSchedule(msg) {
        var sch = msg.schedule;
        if (!sch || !sch.type || sch.type === 'always') return true;
        var now = new Date();
        if (sch.type === 'fixed') {
            if (sch.fixedStart) { var s = new Date(sch.fixedStart); if (isNaN(s.getTime()) || now < s) return false; }
            if (sch.fixedEnd) { var e = new Date(sch.fixedEnd); if (isNaN(e.getTime()) || now > e) return false; }
            return true;
        }
        if (sch.type === 'annual') {
            var ms = sch.monthStart, ds = sch.dayStart, me = sch.monthEnd, de = sch.dayEnd;
            if (!ms || !ds || !me || !de) return checkTimeWindow(now, sch.timeStart, sch.timeEnd);
            var nowMD = (now.getMonth() + 1) * 100 + now.getDate();
            var startMD = ms * 100 + ds, endMD = me * 100 + de;
            var inRange = startMD <= endMD
                ? nowMD >= startMD && nowMD <= endMD
                : nowMD >= startMD || nowMD <= endMD;
            return inRange && checkTimeWindow(now, sch.timeStart, sch.timeEnd);
        }
        if (sch.type === 'weekly') {
            if (!sch.weekDays || sch.weekDays.indexOf(now.getDay()) === -1) return false;
            return checkTimeWindow(now, sch.timeStart, sch.timeEnd);
        }
        if (sch.type === 'monthly') {
            // Half-configured (one picker missing) → be lenient, gate only on time.
            // Matches how the existing 'annual' branch handles its incomplete state.
            if (sch.nthDay == null || sch.nthWeek == null) {
                return checkTimeWindow(now, sch.timeStart, sch.timeEnd);
            }
            if (now.getDay() !== sch.nthDay) return false;
            var date = now.getDate();
            if (sch.nthWeek === 5) {
                // "Last": today's weekday must not appear again this month.
                var daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                if (date + 7 <= daysInMonth) return false;
            } else if (Math.ceil(date / 7) !== sch.nthWeek) return false;
            return checkTimeWindow(now, sch.timeStart, sch.timeEnd);
        }
        if (sch.type === 'daily') {
            return checkTimeWindow(now, sch.timeStart, sch.timeEnd);
        }
        return true;
    }

    function matchesCurrentRoute(routes) {
        if (!routes || routes.length === 0) return true;
        var hash = window.location.hash.replace(/^#!?\/?/, '').split('?')[0];
        for (var i = 0; i < routes.length; i++) {
            if (routes[i] && routeGlobMatch(routes[i], hash)) return true;
        }
        return false;
    }

    function routeGlobMatch(pattern, value) {
        var lp = pattern.toLowerCase();
        var lv = value.toLowerCase();
        var parts = lp.split('*');
        if (parts.length === 1) return lv === lp;
        var idx = 0;
        for (var p = 0; p < parts.length; p++) {
            var seg = parts[p];
            if (seg === '') continue;
            var found = lv.indexOf(seg, idx);
            if (found === -1) return false;
            if (p === 0 && found !== 0) return false;
            idx = found + seg.length;
        }
        var last = parts[parts.length - 1];
        if (last !== '' && !lv.endsWith(last)) return false;
        return true;
    }

    function chance(v) { return v == null ? 100 : v; }
    function rotationRolled() { return ROTATION_ROLL < chance(CONFIG.rotationShowChance); }
    function messageRolled(m) {
        if (chance(m.showChance) >= 100) return true;
        if (!messageRolls.has(m.text)) messageRolls.set(m.text, Math.random() * 100);
        return messageRolls.get(m.text) < m.showChance;
    }

    // --- Queue builder (shuffle or sequential based on config) ---
    function buildQueue() {
        var eligible = CONFIG.rotationMessages.filter(function (m) {
            return m.text && m.enabled !== false && messageRolled(m) && isInSchedule(m) && matchesCurrentRoute(m.routes) && !dismissedMessages.has(m.text);
        });
        if (CONFIG.rotationShuffle !== false) {
            // Fisher-Yates shuffle
            for (var i = eligible.length - 1; i > 0; i--) {
                var j = Math.floor(Math.random() * (i + 1));
                var tmp = eligible[i]; eligible[i] = eligible[j]; eligible[j] = tmp;
            }
        }
        return eligible;
    }

    // --- Persist dismissed messages to localStorage ---
    function getPersistedDismissed() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch (e) { return []; }
    }

    function savePersistedDismissed() {
        try {
            var arr = [];
            dismissedMessages.forEach(function (t) { arr.push(t); });
            localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
        } catch (e) { /* localStorage unavailable */ }
    }

    // Read this account's mute flags from DisplayPreferences. Defaults to "not muted"
    // if the API is unavailable, there is no session, or no prefs exist yet.
    function loadMutePrefs() {
        if (!window.ApiClient || typeof window.ApiClient.getDisplayPreferences !== "function") {
            return Promise.resolve();
        }
        var userId = window.ApiClient.getCurrentUserId && window.ApiClient.getCurrentUserId();
        if (!userId) return Promise.resolve();
        return window.ApiClient.getDisplayPreferences(DISPLAY_PREFS_ID, userId, DISPLAY_PREFS_CLIENT)
            .then(function (prefs) {
                _displayPrefs = prefs || {};
                if (!_displayPrefs.CustomPrefs) _displayPrefs.CustomPrefs = {};
                muteRotation = _displayPrefs.CustomPrefs[MUTE_ROTATION_KEY] === "1";
                mutePermanent = _displayPrefs.CustomPrefs[MUTE_PERMANENT_KEY] === "1";
            })
            .catch(function () {
                _displayPrefs = { Id: DISPLAY_PREFS_ID, CustomPrefs: {} };
                muteRotation = false;
                mutePermanent = false;
            });
    }

    // Persist a mute flag. The in-memory flag is updated immediately so the UI/banners
    // react this session even if the network write fails (best-effort).
    function saveMutePref(which, value) {
        if (which === "rotation") muteRotation = value;
        else if (which === "permanent") mutePermanent = value;
        if (!window.ApiClient || typeof window.ApiClient.updateDisplayPreferences !== "function") return;
        var userId = window.ApiClient.getCurrentUserId && window.ApiClient.getCurrentUserId();
        if (!userId) return;
        if (!_displayPrefs) _displayPrefs = { Id: DISPLAY_PREFS_ID, CustomPrefs: {} };
        if (!_displayPrefs.CustomPrefs) _displayPrefs.CustomPrefs = {};
        _displayPrefs.Id = _displayPrefs.Id || DISPLAY_PREFS_ID;
        _displayPrefs.CustomPrefs[MUTE_ROTATION_KEY] = muteRotation ? "1" : "0";
        _displayPrefs.CustomPrefs[MUTE_PERMANENT_KEY] = mutePermanent ? "1" : "0";
        try {
            window.ApiClient.updateDisplayPreferences(DISPLAY_PREFS_ID, _displayPrefs, userId, DISPLAY_PREFS_CLIENT);
        } catch (e) { /* best-effort; in-memory flag still applies this session */ }
    }

    function getMuteWarningText() {
        var t = CONFIG && typeof CONFIG.muteWarningText === "string" ? CONFIG.muteWarningText.trim() : "";
        return t || DEFAULT_MUTE_WARNING;
    }

    function buildMuteCheckbox(id, label, checked, which) {
        var wrap = document.createElement("div");
        wrap.className = "checkboxContainer";
        var lbl = document.createElement("label");
        lbl.className = "emby-checkbox-label";
        // Create as a customized built-in so Jellyfin's emby-checkbox upgrades it to
        // the native toggle styling. Falls back to a plain checkbox if unsupported.
        var input;
        try {
            input = document.createElement("input", { is: "emby-checkbox" });
        } catch (e) {
            input = document.createElement("input");
        }
        input.setAttribute("is", "emby-checkbox");
        input.type = "checkbox";
        input.id = id;
        var span = document.createElement("span");
        span.textContent = label;
        lbl.appendChild(input);
        lbl.appendChild(span);
        input.checked = !!checked;
        input.addEventListener("change", function () {
            saveMutePref(which, input.checked);
            if (bc) bc.postMessage({ type: "muteChange", which: which, value: input.checked });
            clearTimeout(rotationTimer);
            if (CONFIG.showInDashboard === false && isAdminPage()) { hideBanner(); } else { tick(); }
        });
        wrap.appendChild(lbl);
        return wrap;
    }

    function buildMuteWarning() {
        var box = document.createElement("div");
        box.style.cssText = [
            "display:flex", "gap:0.6em", "align-items:flex-start",
            "margin:1em 0 1.4em", "padding:0.8em 1em",
            "border:1px solid rgba(255,193,7,0.55)", "border-left:4px solid #ffc107",
            "border-radius:4px", "background:rgba(255,193,7,0.12)",
            "font-size:0.95em", "line-height:1.45"
        ].join(";");
        var icon = document.createElement("span");
        icon.textContent = "⚠️";
        icon.style.cssText = "flex:0 0 auto;font-size:1.15em;line-height:1.3";
        var txt = document.createElement("span");
        txt.textContent = getMuteWarningText();
        box.appendChild(icon);
        box.appendChild(txt);
        return box;
    }

    // Returns true when there is nothing more to do (injected, already present, or
    // feature disabled); false when the page is not mounted yet so the caller retries.
    function maybeInjectPrefsUI() {
        if (!CONFIG || CONFIG.allowUserMute === false) return true;
        if (document.getElementById(PREFS_SECTION_ID)) return true;
        var page = document.querySelector(".page:not(.hide) form")
                || document.querySelector(".page:not(.hide)");
        if (!page) return false;
        // Jellyfin 12 renders the Display page with React after the route changes: wait for its
        // Save button, otherwise the section lands above everything in the still-empty form.
        var saveBtn = page.querySelector('button[type="submit"], .btnSave, .button-submit');
        if (!saveBtn && _prefsInjectTries < PREFS_INJECT_TRIES) return false;
        var section = document.createElement("div");
        section.id = PREFS_SECTION_ID;
        section.className = "verticalSection";
        section.style.marginTop = "2em";
        var h = document.createElement("h2");
        h.className = "sectionTitle";
        h.textContent = "JellyFlare announcements";
        section.appendChild(h);
        var sub = document.createElement("p");
        sub.className = "fieldDescription";
        sub.style.marginTop = "-0.4em";
        sub.textContent = "Banner notices shown by the JellyFlare plugin.";
        section.appendChild(sub);
        section.appendChild(buildMuteWarning());
        section.appendChild(buildMuteCheckbox("jf-mute-rotation", "Mute rotating messages", muteRotation, "rotation"));
        section.appendChild(buildMuteCheckbox("jf-mute-permanent", "Mute permanent banner", mutePermanent, "permanent"));
        // Insert just above the Save button's own block: climb only through wrappers that hold
        // nothing but the button. (Jellyfin 12 wraps the whole page in one MuiStack, so climbing
        // to the form's direct child put the section above everything.)
        var anchor = saveBtn;
        while (anchor && anchor.parentNode !== page && anchor.parentNode.children.length === 1) {
            anchor = anchor.parentNode;
        }
        if (anchor) {
            anchor.parentNode.insertBefore(section, anchor);
        } else {
            page.appendChild(section);
        }
        return true;
    }

    // The SPA mounts pages asynchronously, so retry briefly after navigation until the
    // Display settings container exists (or we navigate away).
    function scheduleInjectPrefsUI() {
        _prefsInjectTries = 0;
        tryInjectPrefsUI();
    }

    function tryInjectPrefsUI() {
        var hash = window.location.hash.replace(/^#!?\/?/, "").split("?")[0].toLowerCase();
        if (hash.indexOf(DISPLAY_PREFS_ROUTE) === -1) return; // not on Display settings
        if (maybeInjectPrefsUI()) return;
        if (_prefsInjectTries++ < PREFS_INJECT_TRIES) setTimeout(tryInjectPrefsUI, 200);
    }

    // --- CSS (uses CSS custom properties for config-driven values) ---
    var root = document.documentElement;
    var style = document.createElement("style");
    style.id = "jf-banner-style";
    style.textContent = [
        ":root {",
        "  --jf-h: " + BANNER_H + "px;",
        "  --jf-h-m: " + BANNER_H_MOBILE + "px;",
        "  --jf-tr: opacity .3s ease,transform .3s ease;",
        "  --jf-dur: .3s;",
        "  --jf-fs: 14px;",
        "  --jf-fs-m: 13px;",
        "}",
        "#jf-jellyflare {",
        "  position:fixed; top:0; left:0; width:100%; z-index:" + BANNER_Z_INDEX + ";",
        "  text-align:center; padding:0 70px; font-weight:bold; font-size:var(--jf-fs);",
        "  box-sizing:border-box; opacity:0; transform:translateY(-100%);",
        "  transition:var(--jf-tr);",
        "  display:flex; align-items:center; justify-content:center;",
        "  height:var(--jf-h);",
        "}",
        "#jf-jellyflare.visible { opacity:1; transform:translateY(0); }",
        "#jf-jellyflare.off { display:none!important; }",
        "#jf-banner-text { color:inherit; text-decoration:none; }",
        "@media(max-width:" + MOBILE_BREAKPOINT + "px){",
        "  #jf-jellyflare { font-size:var(--jf-fs-m); padding:0 36px; height:var(--jf-h-m); }",
        "  #jf-banner-dismiss-all { display:none!important; }",
        "  #jf-banner-close { font-size:22px; padding:4px 8px; }",
        "  #jf-banner-close-area { right:4px; }",
        "}",
        "#jf-banner-close-area {",
        "  position:absolute; right:8px; top:50%; transform:translateY(-50%);",
        "  display:flex; flex-direction:row; align-items:center; gap:6px;",
        "}",
        "#jf-banner-close {",
        "  background:none; border:none; font-size:18px; cursor:pointer;",
        "  opacity:.6; transition:opacity .2s; padding:0 4px; line-height:1;",
        "}",
        "#jf-banner-close:hover { opacity:1; }",
        "#jf-banner-dismiss-all {",
        "  background:none; border:none; font-size:9px; cursor:pointer;",
        "  opacity:.45; transition:opacity .2s; padding:0; line-height:1;",
        "  text-decoration:underline; white-space:nowrap;",
        "}",
        "#jf-banner-dismiss-all:hover { opacity:1; }",
        "#jf-jellyflare.permanent #jf-banner-close-area { display:none!important; }",
        "body.jf-banner-active .skinHeader { top:var(--jf-h)!important; transition:top .3s ease; }",
        "body.jf-banner-active .mainDrawer { top:var(--jf-h)!important; height:calc(100% - var(--jf-h))!important; transition:top .3s ease,height .3s ease; }",
        "@media(max-width:" + MOBILE_BREAKPOINT + "px){",
        "  body.jf-banner-active .skinHeader { top:var(--jf-h-m)!important; }",
        "  body.jf-banner-active .mainDrawer { top:var(--jf-h-m)!important; height:calc(100% - var(--jf-h-m))!important; }",
        "}",
        ".skinHeader,.mainDrawer,.skinBody { transition:top var(--jf-dur) ease,height var(--jf-dur) ease,padding-top var(--jf-dur) ease,margin-top var(--jf-dur) ease; }",
        "body.hide-scroll #jf-jellyflare { display:none!important; }",
        "body.hide-scroll .skinHeader { top:0!important; }",
        "body.hide-scroll .mainDrawer { top:0!important; height:100%!important; }",
        "body.hide-scroll .skinBody { padding-top:0!important; }",
        // --- Modern layout (Jellyfin 12 non-TV default). jf-modern is toggled in JS when
        // the MUI AppBar is the live top nav; legacy/TV never get this class so those
        // layouts are untouched. The AppBar is position:fixed like .skinHeader, so we shift
        // it down; page content sits in <main> (offset below the AppBar by an in-flow
        // spacer), so a matching margin-top clears the banner. ---
        "body.jf-modern.jf-banner-active " + SEL_MODERN_APPBAR + " { top:var(--jf-h)!important; transition:top .3s ease; }",
        "body.jf-modern.jf-banner-active main { margin-top:var(--jf-h)!important; transition:margin-top .3s ease; }",
        "@media(max-width:" + MOBILE_BREAKPOINT + "px){",
        "  body.jf-modern.jf-banner-active " + SEL_MODERN_APPBAR + " { top:var(--jf-h-m)!important; }",
        "  body.jf-modern.jf-banner-active main { margin-top:var(--jf-h-m)!important; }",
        "}",
        "body.hide-scroll.jf-modern " + SEL_MODERN_APPBAR + " { top:0!important; }",
        "body.hide-scroll.jf-modern main { margin-top:0!important; }",
        "#jf-url-popup {",
        "  position:fixed; z-index:" + POPUP_Z_INDEX + "; left:50%;",
        "  transform:translateX(-50%) translateY(-8px);",
        "  background:#1e1e1e; color:#e0e0e0;",
        "  border-radius:8px; padding:12px 14px;",
        "  box-shadow:0 6px 24px rgba(0,0,0,.6);",
        "  font-size:13px; font-weight:normal; font-family:inherit;",
        "  width:max-content; min-width:280px; max-width:min(480px, calc(100vw - 24px)); box-sizing:border-box;",
        "  opacity:0; transition:opacity .18s ease,transform .18s ease;",
        "}",
        "#jf-url-popup.jf-popup-in { opacity:1; transform:translateX(-50%) translateY(0); }",
        "#jf-url-popup-url { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:10px; opacity:.7; font-size:12px; line-height:1.4; }",
        "#jf-url-popup-hint { margin-bottom:10px; opacity:.85; font-size:12px; line-height:1.4; text-align:center; }",
        "#jf-url-popup-btns { display:flex; gap:8px; justify-content:center; align-items:center; }",
        ".jf-url-primary-btns { display:inline-grid; grid-template-columns:1fr 1fr; gap:8px; }",
        ".jf-url-btn { padding:7px 16px; border:none; border-radius:4px; cursor:pointer; font-size:13px; font-weight:600; line-height:1.4; white-space:nowrap; font-family:inherit; text-align:center; text-decoration:none; display:inline-block; box-sizing:border-box; }",
        ".jf-url-btn-open { background:#1976d2; color:#fff; }",
        ".jf-url-btn-copy { background:#333; color:#e0e0e0; }",
        ".jf-url-btn-cancel { background:none; color:#888; padding:7px 8px; }",
        "#jf-url-popup.jf-prefer-copy .jf-url-btn-open { background:#333; color:#e0e0e0; }",
        "#jf-url-popup.jf-prefer-copy .jf-url-btn-copy { background:#1976d2; color:#fff; }",
    ].join("\n");
    document.head.appendChild(style);

    // --- DOM ---
    var banner = document.createElement("div");
    banner.id = "jf-jellyflare";
    banner.classList.add("off");

    // textSpan is an <a> so it can optionally be a clickable link
    var textSpan = document.createElement("a");
    textSpan.id = "jf-banner-text";

    var closeArea = document.createElement("div");
    closeArea.id = "jf-banner-close-area";

    var closeBtn = document.createElement("button");
    closeBtn.id = "jf-banner-close";
    closeBtn.textContent = "\u2715";
    closeBtn.title = "Dismiss this announcement";
    closeBtn.addEventListener("click", dismissCurrent);

    var dismissAllBtn = document.createElement("button");
    dismissAllBtn.id = "jf-banner-dismiss-all";
    dismissAllBtn.title = "Hide all announcements for this session";
    dismissAllBtn.addEventListener("click", dismissAllMessages);

    closeArea.appendChild(dismissAllBtn);
    closeArea.appendChild(closeBtn);
    banner.appendChild(textSpan);
    banner.appendChild(closeArea);
    // NOTE: banner is NOT inserted into the DOM here.
    // It is inserted just before tick() runs (after the async config fetch),
    // so the Jellyfin SPA has finished mounting and won't remove it.

    // --- Actions ---
    function dismissCurrent() {
        if (isPermanent) {
            if (!CONFIG.permanentDismissible) return;
            permanentDismissed = true;
            if (CONFIG.persistDismiss) {
                dismissedMessages.add(PERM_DISMISS_KEY);
                savePersistedDismissed();
            }
            isPermanent = false;
            clearTimeout(rotationTimer);
            if (bc) bc.postMessage({ type: "dismissPermanent" });
            fadeOutThenNext();
            return;
        }
        if (!currentMessage) return;
        var dismissedText = currentMessage.text;
        dismissedMessages.add(dismissedText);
        if (CONFIG && CONFIG.persistDismiss) {
            savePersistedDismissed();
        }
        if (bc) bc.postMessage({ type: "dismiss", text: dismissedText });
        fadeOutThenNext();
    }

    function dismissAllMessages() {
        if (isPermanent) return;
        dismissAll = true;
        if (bc) bc.postMessage({ type: "dismissAll" });
        fadeOutThenHide();
    }

    // navigator.clipboard requires window.isSecureContext (HTTPS/localhost), which
    // excludes plain-HTTP self-hosted Jellyfin. Fall back to the legacy textarea
    // + execCommand path so copy works on Jellyfin Media Player and HTTP deployments.
    function copyToClipboard(text) {
        if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
            return navigator.clipboard.writeText(text)
                .then(function () { return true; })
                .catch(function () { return execCopy(text); });
        }
        return Promise.resolve(execCopy(text));
    }

    function execCopy(text) {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.left = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        ta.remove();
        return ok;
    }

    // Detect when we're running inside a Jellyfin mobile app WebView, where
    // opening an external URL is unreliable (Android often stays in-app; iOS may
    // block the navigation). In that case we surface "Copy URL" as the primary
    // action. Two-layered detection, because no single signal is bulletproof:
    //
    //   1. Canonical: window.NativeShell.AppHost.appName() is set by the official
    //      Jellyfin mobile apps to a string containing "Mobile". This catches
    //      iPad too, where navigator.userAgent defaults to Macintosh on iPadOS 13+
    //      and would otherwise slip through a UA sniff.
    //   2. Fallback heuristic for forks/older clients that don't expose an
    //      AppHost.appName: NativeShell present + mobile UA + touch support.
    //      Touch is what keeps Android TV (Jellyfin Android on a remote-controlled
    //      TV box) out of the "prefer copy" bucket.
    //
    // JMP on desktop exposes NativeShell too but fails layer 1 (appName is
    // "Jellyfin Desktop") and layer 2 (desktop UA, no touch).
    function isJellyfinMobileApp() {
        try {
            var ah = window.NativeShell && window.NativeShell.AppHost;
            if (ah && typeof ah.appName === "function") {
                var name = (ah.appName() || "").toLowerCase();
                if (name.indexOf("mobile") !== -1) return true;
            }
        } catch (_) { /* AppHost access threw — fall through to heuristic */ }
        if (!window.NativeShell) return false;
        var ua = navigator.userAgent || "";
        var mobileUa = /Android|iPhone|iPad|iPod/i.test(ua);
        var touch = "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;
        return mobileUa && touch;
    }

    // --- URL popup: prevents WebView in-app navigation by never following the link ---
    function closeUrlPopup() {
        if (!urlPopup) return;
        var popup = urlPopup; urlPopup = null;
        if (_urlPopupOutside) { document.removeEventListener("click", _urlPopupOutside); _urlPopupOutside = null; }
        if (_urlPopupKey) { document.removeEventListener("keydown", _urlPopupKey); _urlPopupKey = null; }
        // Animate out (slide back up toward banner), then remove
        popup.classList.remove("jf-popup-in");
        var delay = TRANSITION_MS === 0 ? 0 : POPUP_CLOSE_DELAY;
        setTimeout(function () { if (popup.parentNode) popup.remove(); }, delay);
    }

    function showUrlPopup(url, perBannerHint) {
        closeUrlPopup();
        var popup = document.createElement("div");
        popup.id = "jf-url-popup";
        if (isJellyfinMobileApp()) popup.classList.add("jf-prefer-copy");
        popup.style.top = ((window.innerWidth <= MOBILE_BREAKPOINT ? BANNER_H_MOBILE : BANNER_H) + 8) + "px";

        var urlDiv = document.createElement("div");
        urlDiv.id = "jf-url-popup-url";
        urlDiv.textContent = url;
        urlDiv.title = url;

        // Per-banner override wins; fall back to the plugin's global default; both
        // empty -> hintDiv is not built (existing branch below handles that).
        var override = typeof perBannerHint === "string" ? perBannerHint.trim() : "";
        var fallback = CONFIG && typeof CONFIG.urlPopupHint === "string" ? CONFIG.urlPopupHint.trim() : "";
        var hintText = override || fallback;
        var hintDiv = null;
        if (hintText) {
            hintDiv = document.createElement("div");
            hintDiv.id = "jf-url-popup-hint";
            hintDiv.textContent = hintText;
        }

        var btns = document.createElement("div");
        btns.id = "jf-url-popup-btns";

        function makeBtn(cls, label, fn) {
            var b = document.createElement("button");
            b.className = "jf-url-btn " + cls;
            b.textContent = label;
            b.addEventListener("click", fn);
            return b;
        }

        // Prefer Jellyfin's native shell bridge (JMP desktop + Jellyfin mobile apps
        // all expose window.NativeShell.openUrl → system browser). Fall through to
        // native <a target="_blank"> navigation on standard web browsers. window.open
        // alone is unreliable in JMP's Qt WebEngine (it reads currentHoveredUrl, which
        // is cleared when the mouse moves onto a non-link element like a <button>).
        var openBtn = document.createElement("a");
        openBtn.className = "jf-url-btn jf-url-btn-open";
        openBtn.textContent = "Open link";
        openBtn.href = url;
        openBtn.target = "_blank";
        openBtn.rel = "noopener noreferrer";
        openBtn.addEventListener("click", function (e) {
            if (window.NativeShell && typeof window.NativeShell.openUrl === "function") {
                e.preventDefault();
                try { window.NativeShell.openUrl(url); } catch (_) {}
            }
            closeUrlPopup();
        });

        var copyBtn = makeBtn("jf-url-btn-copy", "Copy URL", function () {
            copyToClipboard(url).then(function (ok) {
                copyBtn.textContent = ok ? "Copied!" : "Failed";
                if (ok) setTimeout(closeUrlPopup, 900);
            });
        });
        var cancelBtn = makeBtn("jf-url-btn-cancel", "Cancel", closeUrlPopup);

        var primaryBtns = document.createElement("div");
        primaryBtns.className = "jf-url-primary-btns";
        primaryBtns.appendChild(openBtn);
        primaryBtns.appendChild(copyBtn);
        btns.appendChild(primaryBtns);
        btns.appendChild(cancelBtn);
        popup.appendChild(urlDiv);
        if (hintDiv) popup.appendChild(hintDiv);
        popup.appendChild(btns);
        document.body.appendChild(popup);
        urlPopup = popup;

        // Animate in (slide down from banner)
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { popup.classList.add("jf-popup-in"); });
        });

        // Close when clicking outside (deferred so this click doesn't immediately close it)
        setTimeout(function () {
            _urlPopupOutside = function (e) {
                if (!popup.contains(e.target)) closeUrlPopup();
            };
            document.addEventListener("click", _urlPopupOutside);
        }, 0);
        _urlPopupKey = function (e) { if (e.key === "Escape") closeUrlPopup(); };
        document.addEventListener("keydown", _urlPopupKey);
    }

    function fadeOutThenHide() {
        banner.classList.remove("visible");
        fadeTimer = setTimeout(hideBanner, TRANSITION_MS);
    }

    function fadeOutThenNext() {
        banner.classList.remove("visible");
        fadeTimer = setTimeout(function () {
            hideBanner();
            clearTimeout(rotationTimer);
            // Go to pause phase, not next message
            isInPause = true;
            var wait = CONFIG.pauseDuration > 0 ? CONFIG.pauseDuration * 1000 : 50;
            rotationTimer = setTimeout(tick, wait);
        }, TRANSITION_MS);
    }

    function showBanner(msg, permanent) {
        if (!msg || !msg.text) { hideBanner(); return; }
        clearTimeout(fadeTimer);
        if (!banner.isConnected) { document.body.prepend(banner); }
        currentMessage = msg;
        isPermanent = !!permanent;
        isInPause = false;

        textSpan.textContent = msg.text;
        if (textSpan._urlHandler) {
            textSpan.removeEventListener("click", textSpan._urlHandler);
            textSpan._urlHandler = null;
        }
        var safeUrl = /^(https?:\/\/|\/)/i;
        if (msg.url && safeUrl.test(msg.url)) {
            var targetUrl = msg.url;
            var perBannerHint = msg.urlPopupHint || "";
            textSpan._urlHandler = function (e) {
                e.preventDefault();
                showUrlPopup(targetUrl, perBannerHint);
            };
            textSpan.addEventListener("click", textSpan._urlHandler);
            textSpan.setAttribute("href", msg.url); // kept for right-click / copy-link on desktop
            textSpan.rel = "noopener noreferrer";
            textSpan.removeAttribute("target");
            textSpan.style.cursor = "pointer";
            textSpan.style.textDecoration = "underline";
        } else {
            textSpan.removeAttribute("href");
            textSpan.removeAttribute("target");
            textSpan.removeAttribute("rel");
            textSpan.style.cursor = "";
            textSpan.style.textDecoration = "";
        }
        banner.style.background = msg.bg || "#1976d2";
        banner.style.color = msg.color || "#fff";
        closeBtn.style.color = msg.color || "#fff";
        dismissAllBtn.style.color = msg.color || "#fff";

        banner.classList.remove("off");
        // Only add .permanent (which hides the close area via CSS) when not dismissible
        if (permanent && !CONFIG.permanentDismissible) banner.classList.add("permanent");
        else banner.classList.remove("permanent");
        // Hide "dismiss all" for permanent banners; show it for rotation
        dismissAllBtn.style.display =
            (permanent && CONFIG.permanentDismissible) || CONFIG.showDismissAll === false
                ? 'none' : '';
        closeBtn.style.display = CONFIG.showDismissButton === false ? 'none' : '';
        if (CONFIG.dismissButtonSize) closeBtn.style.fontSize = CONFIG.dismissButtonSize + "px";
        if (CONFIG.dismissAllSize) dismissAllBtn.style.fontSize = CONFIG.dismissAllSize + "px";
        document.body.classList.add("jf-banner-active");

        // Set up observers to recompute margin when layout changes.
        // Always disconnect first: on rapid hide/show the previous observer may
        // be attached to a stale element that is no longer in the DOM.
        // Observe whichever top bar is live (legacy .skinHeader or modern MUI AppBar) so
        // the layout is recomputed when its height changes.
        var sh = visibleSkinHeader() || modernAppBar();
        if (skinHeaderObserver) { skinHeaderObserver.disconnect(); skinHeaderObserver = null; }
        if (sh) {
            skinHeaderObserver = new ResizeObserver(function () { applyBodyMargin(); });
            skinHeaderObserver.observe(sh);
        }
        // Recompute when viewport resizes (catches the MOBILE_BREAKPOINT where B changes
        // but skinHeader height may not, so ResizeObserver alone would miss it).
        if (!resizeHandler) {
            resizeHandler = function () {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(applyBodyMargin, RESIZE_DEBOUNCE);
            };
            window.addEventListener('resize', resizeHandler);
        }
        // Remove inline padding-top when Jellyfin hides the page for the video player,
        // restore it when the player closes.
        if (!hideScrollObserver) {
            hideScrollObserver = new MutationObserver(function () {
                if (document.body.classList.contains('hide-scroll')) {
                    document.querySelectorAll(SEL_SKIN_BODY_PAGE).forEach(function (el) {
                        el.style.removeProperty('padding-top');
                    });
                } else if (document.body.classList.contains('jf-banner-active')) {
                    requestAnimationFrame(applyBodyMargin);
                }
            });
            hideScrollObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }
        requestAnimationFrame(function () { applyBodyMargin(); });

        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                banner.classList.add("visible");
            });
        });
    }

    function hideBanner() {
        closeUrlPopup();
        currentMessage = null;
        banner.classList.remove("visible");
        banner.classList.add("off");
        banner.classList.remove("permanent");
        document.body.classList.remove("jf-banner-active");
        clearBodyMargin();
    }

    // A visible .skinHeader means the legacy layout; a visible MUI AppBar means the
    // modern (Jellyfin 12) layout. They are mutually exclusive: in modern, .skinHeader
    // is left in the DOM but display:none (offsetHeight 0).
    function visibleSkinHeader() {
        var sh = document.querySelector(SEL_SKIN_HEADER);
        return sh && sh.offsetHeight > 0 ? sh : null;
    }
    function modernAppBar() {
        var ab = document.querySelector(SEL_MODERN_APPBAR);
        return ab && ab.offsetHeight > 0 ? ab : null;
    }

    function applyBodyMargin() {
        var sh = visibleSkinHeader();
        // Toggle the modern-layout flag; the CSS above handles its compensation
        // (AppBar shifted down + <main> margin), so no per-element measuring is needed.
        document.body.classList.toggle('jf-modern', !sh && !!modernAppBar());
        if (!sh) return;
        var B = window.innerWidth <= MOBILE_BREAKPOINT ? BANNER_H_MOBILE : BANNER_H;
        // .page elements are position:absolute at top:0 inside a fixed container —
        // skinBody margin-top does not move them. Set padding-top to exactly where
        // the header's bottom edge sits (banner height + current header height).
        // Read phase: all getBoundingClientRect() calls before any writes to avoid
        // forced reflows inside the loop.
        var shBottom = (B + sh.getBoundingClientRect().height) + 'px';
        var pages = document.querySelectorAll(SEL_SKIN_BODY_PAGE);
        // Write phase: apply in a single pass after all reads are done.
        for (var i = 0; i < pages.length; i++) {
            pages[i].style.setProperty('padding-top', shBottom, 'important');
        }
    }

    function clearBodyMargin() {
        document.querySelectorAll(SEL_SKIN_BODY_PAGE).forEach(function (el) {
            el.style.removeProperty('padding-top');
        });
        document.body.classList.remove('jf-modern');
        if (skinHeaderObserver) { skinHeaderObserver.disconnect(); skinHeaderObserver = null; }
        if (hideScrollObserver) { hideScrollObserver.disconnect(); hideScrollObserver = null; }
        if (resizeHandler) {
            clearTimeout(resizeTimer);
            window.removeEventListener('resize', resizeHandler);
            resizeHandler = null;
        }
    }

    // --- Maintenance overlay ---
    function showMaintenanceOverlay(message, isAdmin) {
        if (maintenanceOverlay) return;
        var overlay = document.createElement("div");
        overlay.id = "jf-maintenance-overlay";
        overlay.style.cssText = [
            "position:fixed;inset:0;z-index:" + OVERLAY_Z_INDEX + ";",
            "background:rgba(10,10,10,0.92);",
            "display:flex;flex-direction:column;align-items:center;justify-content:center;",
            "color:#e0e0e0;font-family:inherit;text-align:center;padding:24px;"
        ].join("");

        var icon = document.createElement("div");
        icon.style.cssText = "font-size:48px;margin-bottom:16px";
        icon.textContent = "\u26a0\ufe0f";

        var msg = document.createElement("div");
        msg.style.cssText = "font-size:20px;font-weight:600;max-width:480px;line-height:1.5";
        msg.textContent = message || "Server under maintenance. Please check back later.";

        overlay.appendChild(icon);
        overlay.appendChild(msg);

        if (MAINTENANCE && MAINTENANCE.statusUrl) {
            var link = document.createElement("a");
            link.href = MAINTENANCE.statusUrl;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "Check server status \u2197";
            link.style.cssText = "display:block;margin-top:14px;color:#90caf9;font-size:14px";
            overlay.appendChild(link);
        }

        // Before login nobody is known to be admin, and the overlay covers the login form:
        // offer a way through so an admin can sign in. A disabled user's login fails anyway.
        if (isAdmin || !hasSession()) {
            var dismissBtn = document.createElement("button");
            dismissBtn.style.cssText = [
                "margin-top:24px;padding:8px 20px;border:1px solid rgba(255,255,255,0.3);",
                "background:rgba(255,255,255,0.1);color:#e0e0e0;border-radius:4px;",
                "cursor:pointer;font-size:13px;font-family:inherit;"
            ].join("");
            dismissBtn.textContent = isAdmin ? "\u2715 Dismiss (admin)" : "Administrator sign-in";
            dismissBtn.addEventListener("click", function () {
                adminDismissed = true;
                removeMaintenanceOverlay();
            });
            overlay.appendChild(dismissBtn);
        }

        document.body.appendChild(overlay);
        maintenanceOverlay = overlay;
    }

    function removeMaintenanceOverlay() {
        if (maintenanceOverlay && maintenanceOverlay.parentNode) {
            maintenanceOverlay.parentNode.removeChild(maintenanceOverlay);
        }
        maintenanceOverlay = null;
    }

    function applyMaintenanceState() {
        if (!MAINTENANCE) return;
        if (MAINTENANCE.isActive) {
            if (!maintenanceOverlay && !(IS_ADMIN && adminDismissed)) {
                showMaintenanceOverlay(MAINTENANCE.message, IS_ADMIN);
            }
        } else {
            adminDismissed = false;
            removeMaintenanceOverlay();
        }
    }

    // The permanent override entry to show on the current page, or null.
    function eligiblePermanent() {
        var po = CONFIG.permanentOverride;
        if (!po || po.enabled === false || po.activeIndex < 0 || permanentDismissed
                || (CONFIG.allowUserMute !== false && mutePermanent)) return null;
        var entry = po.entries && po.entries[po.activeIndex];
        return entry && entry.text && isInSchedule(entry) && matchesCurrentRoute(entry.routes) ? entry : null;
    }

    // --- Main loop ---
    function tick() {
        if (CONFIG.showInDashboard === false && isAdminPage()) { hideBanner(); return; }

        var entry = eligiblePermanent();
        if (entry) {
            showBanner(entry, true);
            rotationTimer = setTimeout(tick, CONFIG.displayDuration * 1000);
            return;
        }

        if (dismissAll || CONFIG.rotationEnabled === false || !rotationRolled()
                || (CONFIG.allowUserMute !== false && muteRotation)) { hideBanner(); return; }

        // Currently showing a message → go to pause
        if (!isInPause && currentMessage) {
            banner.classList.remove("visible");
            fadeTimer = setTimeout(hideBanner, TRANSITION_MS);
            isInPause = true;
            if (CONFIG.pauseDuration > 0) {
                rotationTimer = setTimeout(tick, CONFIG.pauseDuration * 1000);
            } else {
                rotationTimer = setTimeout(tick, 50);
            }
            return;
        }

        // In pause or first run → pick next message
        isInPause = false;

        if (shuffledQueue.length === 0) {
            shuffledQueue = buildQueue();
            if (shuffledQueue.length === 0) { hideBanner(); return; }
        }

        var msg = shuffledQueue.shift();

        // Re-check in case schedule/dismiss/route changed
        if (!msg || !msg.text || !isInSchedule(msg) || !matchesCurrentRoute(msg.routes) || dismissedMessages.has(msg.text)) {
            // Try next in queue immediately
            rotationTimer = setTimeout(tick, 50);
            return;
        }

        showBanner(msg, false);
        rotationTimer = setTimeout(tick, CONFIG.displayDuration * 1000);
    }

    // --- Go ---
    function getToken() { return window.ApiClient ? window.ApiClient.accessToken() : null; }

    // Prefix paths with the Jellyfin base URL when one is configured (e.g. "/jellyfin").
    // Without this, hardcoded paths get a 302 to the login HTML on subpath deployments
    // and the plugin silently no-ops. Fall back to a bare path only if ApiClient hasn't
    // bootstrapped yet (the bootstrap below waits for it).
    function jfUrl(path) {
        return window.ApiClient && typeof window.ApiClient.getUrl === "function"
            ? window.ApiClient.getUrl(path)
            : "/" + path;
    }

    // The script is public (so the maintenance overlay reaches the login page): it can run
    // before ApiClient exists and before anyone is logged in. Wait for each stage instead of
    // giving up, so the banner also starts after an in-app login, without a reload.
    function waitFor(cond, fn) {
        if (cond()) { fn(); return; }
        var t = setInterval(function () { if (cond()) { clearInterval(t); fn(); } }, 300);
    }
    function hasApiClient() { return !!(window.ApiClient && typeof window.ApiClient.getUrl === "function"); }
    function hasSession() {
        return hasApiClient() && !!getToken()
            && typeof window.ApiClient.getCurrentUserId === "function" && !!window.ApiClient.getCurrentUserId();
    }

    waitFor(hasApiClient, function () {
    // Fetch maintenance state without auth — works even on the login page.
    fetch(jfUrl("JellyFlare/maintenance"))
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (maint) {
            MAINTENANCE = maint;

            // Login page / no session yet: show the overlay if active.
            if (!hasSession()) applyMaintenanceState();

            waitFor(hasSession, function () {
            var token = getToken();

            var configPromise = fetch(jfUrl("JellyFlare/config"), {
                headers: { "Authorization": "MediaBrowser Token=\"" + token + "\"" }
            }).then(function (r) { return r.ok ? r.json() : null; });

            var userPromise = (window.ApiClient && typeof window.ApiClient.getCurrentUser === "function")
                ? window.ApiClient.getCurrentUser() : Promise.resolve(null);

            Promise.all([configPromise, userPromise, loadMutePrefs()])
                .then(function (results) {
                    var config = results[0]; var user = results[1];
                    if (!config) return;
                    CONFIG = config;
                    CONFIG_LAST_MODIFIED = config.lastModified || 0;
                    IS_ADMIN = !!(user && user.Policy && user.Policy.IsAdministrator);

            // --- Banner height ---
            var h = Math.max(24, Math.min(80, CONFIG.bannerHeight || BANNER_H));
            var hm = h + 6;
            root.style.setProperty("--jf-h", h + "px");
            root.style.setProperty("--jf-h-m", hm + "px");
            BANNER_H = h;
            BANNER_H_MOBILE = hm;

            // --- Transition speed ---
            var speedMap = { none: 0, fast: 150, normal: 300, slow: 600 };
            TRANSITION_MS = speedMap.hasOwnProperty(CONFIG.transitionSpeed) ? speedMap[CONFIG.transitionSpeed] : 300;
            var dur = (TRANSITION_MS / 1000).toFixed(2) + "s";
            root.style.setProperty("--jf-tr", "opacity " + dur + " ease,transform " + dur + " ease");
            root.style.setProperty("--jf-dur", dur);

            // --- Font size ---
            var fs = Math.max(10, Math.min(32, CONFIG.fontSize || 14));
            root.style.setProperty("--jf-fs", fs + "px");
            root.style.setProperty("--jf-fs-m", Math.max(fs - 1, 10) + "px");

            // --- Font weight ---
            banner.style.fontWeight = CONFIG.fontBold !== false ? "bold" : "normal";

            // --- Text alignment ---
            if (CONFIG.textAlign === "left") {
                banner.style.justifyContent = "flex-start";
                banner.style.textAlign = "left";
                banner.style.paddingLeft = "16px";
                banner.style.paddingRight = "80px";
            }

            // --- Persist dismissed ---
            if (CONFIG.persistDismiss) {
                getPersistedDismissed().forEach(function (t) { dismissedMessages.add(t); });
            }
            if (CONFIG.permanentDismissible && dismissedMessages.has(PERM_DISMISS_KEY)) {
                permanentDismissed = true;
            }

            // Apply control visibility
            if (CONFIG.showDismissButton === false) closeBtn.style.display = "none";
            if (CONFIG.dismissButtonSize) closeBtn.style.fontSize = CONFIG.dismissButtonSize + "px";
            if (CONFIG.showDismissAll === false) dismissAllBtn.style.display = "none";
            if (CONFIG.dismissAllSize) dismissAllBtn.style.fontSize = CONFIG.dismissAllSize + "px";
            dismissAllBtn.textContent = CONFIG.dismissAllText || "hide all";
            // Insert banner now: SPA has finished mounting so the div won't be evicted.
            if (!banner.isConnected) { document.body.prepend(banner); }

            // Re-evaluate on every SPA navigation.
            // Jellyfin uses hash-based routing for most transitions but also calls
            // pushState/replaceState directly for some navigations (e.g. home→admin).
            // All three sources are needed. The debounce collapses any burst of
            // concurrent events into a single evaluation, preventing flash cycles.
            var navTimer = null;
            // Navigating must not advance the rotation (that faded the message out for a whole
            // pauseDuration on every click): keep the current message while it is still allowed
            // on the new page, otherwise move on at once, without the pause.
            function onRouteChange(configChanged) {
                if (CONFIG.showInDashboard === false && isAdminPage()) {
                    clearTimeout(rotationTimer); isInPause = false; hideBanner(); return;
                }
                // A permanent entry that becomes eligible on this page takes over at once.
                if (!configChanged && (isPermanent || !eligiblePermanent())) {
                    if (currentMessage && isInSchedule(currentMessage) && matchesCurrentRoute(currentMessage.routes)) return;
                    if (isInPause) return; // between two messages: the pending tick picks the next one
                }
                clearTimeout(rotationTimer);
                if (currentMessage) hideBanner();
                isInPause = false;
                tick();
            }
            function onNavigate() {
                clearTimeout(navTimer);
                navTimer = setTimeout(function () {
                    scheduleInjectPrefsUI();
                    // Re-apply padding to the newly mounted .page after SPA navigation.
                    if (document.body.classList.contains('jf-banner-active')) {
                        requestAnimationFrame(applyBodyMargin);
                    }
                    // Re-check maintenance state on each navigation (unauthenticated).
                    fetch(jfUrl("JellyFlare/maintenance"))
                        .then(function (r) { return r.ok ? r.json() : null; })
                        .then(function (m) { if (!m) return; MAINTENANCE = m; applyMaintenanceState(); })
                        .catch(function () {});
                    // Poll config for changes: if lastModified has advanced, reload
                    // the full config so new messages appear within one rotation cycle.
                    var tok = getToken();
                    if (tok) {
                        fetch(jfUrl("JellyFlare/config"), {
                            headers: { "Authorization": "MediaBrowser Token=\"" + tok + "\"" }
                        })
                            .then(function (r) { return r.ok ? r.json() : null; })
                            .then(function (fresh) {
                                var changed = !!fresh && (fresh.lastModified || 0) !== CONFIG_LAST_MODIFIED;
                                if (changed) {
                                    CONFIG = fresh;
                                    CONFIG_LAST_MODIFIED = fresh.lastModified || 0;
                                    shuffledQueue = []; // invalidate stale queue
                                }
                                onRouteChange(changed);
                            })
                            // Network error — fall back to existing config
                            .catch(function () { onRouteChange(false); });
                    } else {
                        onRouteChange(false);
                    }
                }, NAV_DEBOUNCE);
            }
            window.addEventListener("hashchange", onNavigate);
            window.addEventListener("popstate", onNavigate);
            (function () {
                function wrap(method) {
                    var orig = history[method];
                    history[method] = function () {
                        orig.apply(this, arguments);
                        onNavigate();
                    };
                }
                wrap('pushState');
                wrap('replaceState');
            }());
            // Sync dismiss state from other tabs.
            if (bc) {
                bc.onmessage = function (e) {
                    var msg = e.data;
                    if (!msg) return;
                    if (msg.type === "dismiss" && msg.text) {
                        dismissedMessages.add(msg.text);
                    } else if (msg.type === "dismissPermanent") {
                        permanentDismissed = true;
                    } else if (msg.type === "dismissAll") {
                        dismissAll = true;
                    } else if (msg.type === "muteChange") {
                        if (msg.which === "rotation") muteRotation = msg.value;
                        else if (msg.which === "permanent") mutePermanent = msg.value;
                        var boxId = msg.which === "rotation" ? "jf-mute-rotation" : "jf-mute-permanent";
                        var box = document.getElementById(boxId);
                        if (box) box.checked = msg.value;
                    }
                    clearTimeout(rotationTimer); // a second loop would otherwise keep running
                    tick();
                };
            }

            // Rebuild any pre-login overlay now that we know whether the user is admin.
            removeMaintenanceOverlay();
            applyMaintenanceState();
            tick();
            scheduleInjectPrefsUI();
        })
        .catch(function (err) {
            console.warn("[JellyFlare] init failed:", err);
        });
            }); // waitFor(hasSession)
        });
    }); // waitFor(hasApiClient)
})();
