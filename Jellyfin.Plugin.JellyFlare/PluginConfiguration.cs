using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;
using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.JellyFlare.Configuration;

/// <summary>
/// Schedule definition for a banner message or permanent entry.
/// Supported types: "always" | "fixed" | "annual" | "monthly" | "weekly" | "daily".
/// </summary>
public class BannerSchedule
{
    /// <summary>Gets or sets the schedule type ("always", "fixed", "annual", "monthly", "weekly", "daily").</summary>
    [JsonPropertyName("type")]
    public string Type { get; set; } = "always";

    /// <summary>Gets or sets the fixed-range start datetime string ("YYYY-MM-DD HH:MM").</summary>
    [JsonPropertyName("fixedStart")]
    public string? FixedStart { get; set; }

    /// <summary>Gets or sets the fixed-range end datetime string ("YYYY-MM-DD HH:MM").</summary>
    [JsonPropertyName("fixedEnd")]
    public string? FixedEnd { get; set; }

    /// <summary>Gets or sets the annual range start month (1–12).</summary>
    [JsonPropertyName("monthStart")]
    public int? MonthStart { get; set; }

    /// <summary>Gets or sets the annual range start day (1–31).</summary>
    [JsonPropertyName("dayStart")]
    public int? DayStart { get; set; }

    /// <summary>Gets or sets the annual range end month (1–12).</summary>
    [JsonPropertyName("monthEnd")]
    public int? MonthEnd { get; set; }

    /// <summary>Gets or sets the annual range end day (1–31).</summary>
    [JsonPropertyName("dayEnd")]
    public int? DayEnd { get; set; }

    /// <summary>Gets or sets the days of week for weekly schedule (0 = Sun … 6 = Sat).</summary>
    [JsonPropertyName("weekDays")]
    public List<int> WeekDays { get; set; } = new();

    /// <summary>Gets or sets the ordinal of the weekday-in-month for "monthly" schedules. 1=first, 2=second, 3=third, 4=fourth, 5=last (real last occurrence in the current month).</summary>
    [JsonPropertyName("nthWeek")]
    public int? NthWeek { get; set; }

    /// <summary>Gets or sets the weekday for "monthly" schedules (0=Sunday … 6=Saturday — same convention as <see cref="WeekDays"/>).</summary>
    [JsonPropertyName("nthDay")]
    public int? NthDay { get; set; }

    /// <summary>Gets or sets the time window start ("HH:MM"), used by annual, monthly, weekly, daily.</summary>
    [JsonPropertyName("timeStart")]
    public string? TimeStart { get; set; }

    /// <summary>Gets or sets the time window end ("HH:MM"), used by annual, monthly, weekly, daily.</summary>
    [JsonPropertyName("timeEnd")]
    public string? TimeEnd { get; set; }
}

/// <summary>
/// A named colour preset available in the message editors.
/// </summary>
public class ColorPreset
{
    /// <summary>Gets or sets the display label.</summary>
    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    /// <summary>Gets or sets the background colour.</summary>
    [JsonPropertyName("bg")]
    public string Bg { get; set; } = "#1976d2";

    /// <summary>Gets or sets the text colour.</summary>
    [JsonPropertyName("color")]
    public string Color { get; set; } = "#ffffff";
}

/// <summary>
/// A single JellyFlare message shown in rotation.
/// </summary>
public class BannerMessage
{
    /// <summary>Gets or sets the message text.</summary>
    [JsonPropertyName("text")]
    public string Text { get; set; } = string.Empty;

    /// <summary>Gets or sets the background colour (CSS value, e.g. "#1976d2").</summary>
    [JsonPropertyName("bg")]
    public string Bg { get; set; } = "#1976d2";

    /// <summary>Gets or sets the text colour (CSS value, e.g. "#ffffff").</summary>
    [JsonPropertyName("color")]
    public string Color { get; set; } = "#ffffff";

    /// <summary>Gets or sets an optional URL. When set, clicking the banner opens this URL in a new tab.</summary>
    [JsonPropertyName("url")]
    public string? Url { get; set; }

    /// <summary>Gets or sets an optional per-banner hint shown in the URL click popup.
    /// Empty falls back to the plugin's default <see cref="PluginConfiguration.UrlPopupHint"/>.</summary>
    [JsonPropertyName("urlPopupHint")]
    public string UrlPopupHint { get; set; } = string.Empty;

    /// <summary>Gets or sets whether this message participates in rotation. Defaults to true.</summary>
    [JsonPropertyName("enabled")]
    public bool Enabled { get; set; } = true;

    /// <summary>Gets or sets the chance, in percent (1-100), that this message joins the rotation
    /// on a page load. Rolled once per page load in the browser. Defaults to 100 (always).</summary>
    [JsonPropertyName("showChance")]
    public int ShowChance { get; set; } = 100;

    /// <summary>Gets or sets the label of the last preset applied to this message (null if unset or preset deleted).</summary>
    [JsonPropertyName("presetLabel")]
    public string? PresetLabel { get; set; }

    /// <summary>Gets or sets the display schedule for this message (null = always show).</summary>
    [JsonPropertyName("schedule")]
    public BannerSchedule? Schedule { get; set; }

    /// <summary>Gets or sets the page-route filter. Empty = show everywhere.
    /// Non-empty = only show when the current Jellyfin hash matches at least one
    /// pattern. Supports * wildcard, matched against window.location.hash
    /// stripped of the #! prefix.</summary>
    [JsonPropertyName("routes")]
    public List<string> Routes { get; set; } = new();
}

/// <summary>
/// A single entry in the permanent banner library.
/// </summary>
public class PermanentEntry
{
    /// <summary>Gets or sets the message text.</summary>
    [JsonPropertyName("text")]
    public string Text { get; set; } = string.Empty;

    /// <summary>Gets or sets the background colour.</summary>
    [JsonPropertyName("bg")]
    public string Bg { get; set; } = "#2e7d32";

    /// <summary>Gets or sets the text colour.</summary>
    [JsonPropertyName("color")]
    public string Color { get; set; } = "#ffffff";

    /// <summary>Gets or sets an optional URL. When set, clicking the banner opens this URL in a new tab.</summary>
    [JsonPropertyName("url")]
    public string? Url { get; set; }

    /// <summary>Gets or sets an optional per-banner hint shown in the URL click popup.
    /// Empty falls back to the plugin's default <see cref="PluginConfiguration.UrlPopupHint"/>.</summary>
    [JsonPropertyName("urlPopupHint")]
    public string UrlPopupHint { get; set; } = string.Empty;

    /// <summary>Gets or sets the label of the last preset applied to this entry (null if unset or preset deleted).</summary>
    [JsonPropertyName("presetLabel")]
    public string? PresetLabel { get; set; }

    /// <summary>Gets or sets the display schedule for this entry (null = always show).</summary>
    [JsonPropertyName("schedule")]
    public BannerSchedule? Schedule { get; set; }

    /// <summary>Gets or sets the page-route filter. Empty = show everywhere.
    /// Non-empty = only show when the current Jellyfin hash matches at least one
    /// pattern. Supports * wildcard, matched against window.location.hash
    /// stripped of the #! prefix.</summary>
    [JsonPropertyName("routes")]
    public List<string> Routes { get; set; } = new();
}

/// <summary>
/// The permanent banner configuration: a library of entries with one active selection.
/// </summary>
public class PermanentOverride
{
    /// <summary>Gets or sets whether the permanent override banner is enabled.</summary>
    [JsonPropertyName("enabled")]
    public bool Enabled { get; set; } = false;

    /// <summary>Gets or sets the index of the active entry in <see cref="Entries"/>. -1 means none selected.</summary>
    [JsonPropertyName("activeIndex")]
    public int ActiveIndex { get; set; } = -1;

    /// <summary>Gets or sets the library of permanent banner entries.</summary>
    [JsonPropertyName("entries")]
    public List<PermanentEntry> Entries { get; set; } = new();
}

/// <summary>
/// Maintenance mode configuration.
/// </summary>
public class MaintenanceSetting
{
    /// <summary>Gets or sets a value indicating whether maintenance mode is active.</summary>
    [JsonPropertyName("isActive")]
    public bool IsActive { get; set; }

    /// <summary>Gets or sets the message displayed to users during maintenance.</summary>
    [JsonPropertyName("message")]
    public string Message { get; set; } = "Server under maintenance. Please check back later.";

    /// <summary>Gets or sets an optional URL to a status page shown as a link in the maintenance overlay.</summary>
    [JsonPropertyName("statusUrl")]
    public string? StatusUrl { get; set; }

    /// <summary>Gets or sets the IDs of users who were already disabled before maintenance was activated.
    /// These users are NOT re-enabled when maintenance is deactivated.</summary>
    [JsonPropertyName("preDisabledUserIds")]
    public List<string> PreDisabledUserIds { get; set; } = new();

    /// <summary>Gets or sets the IDs of users that JellyFlare disabled when maintenance was activated.
    /// These are the users that will be re-enabled when maintenance is deactivated.</summary>
    [JsonPropertyName("maintenanceDisabledUserIds")]
    public List<string> MaintenanceDisabledUserIds { get; set; } = new();

    /// <summary>Gets or sets whether scheduled auto-activate/deactivate is enabled.</summary>
    [JsonPropertyName("scheduleEnabled")]
    public bool ScheduleEnabled { get; set; }

    /// <summary>Gets or sets the UTC datetime at which maintenance auto-activates. Null = no auto-activate.</summary>
    [JsonPropertyName("scheduledStart")]
    public DateTime? ScheduledStart { get; set; }

    /// <summary>Gets or sets the UTC datetime at which maintenance auto-deactivates. Null = no auto-deactivate.</summary>
    [JsonPropertyName("scheduledEnd")]
    public DateTime? ScheduledEnd { get; set; }

    /// <summary>Gets or sets the UTC datetime at which the server will be restarted. Null = no pending restart. Cleared automatically after triggering.</summary>
    [JsonPropertyName("scheduledRestart")]
    public DateTime? ScheduledRestart { get; set; }
}

/// <summary>
/// Plugin configuration for JellyFlare.
/// Serialized to XML by Jellyfin and exposed as JSON via <c>/JellyFlare/config</c>.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>Initializes a new instance of the <see cref="PluginConfiguration"/> class with defaults.</summary>
    public PluginConfiguration()
    {
        DisplayDuration = 30;
        PauseDuration = 60;
        ShowDismissButton = true;
        DismissButtonSize = 20;
        ShowDismissAll = true;
        DismissAllSize = 10;
        DismissAllText = "hide all";
        ShowInDashboard = false;
        PermanentOverride = new PermanentOverride();
        RotationEnabled = true;
        RotationShowChance = 100;
        RotationMessages = new List<BannerMessage>();
        // Empty list — XmlSerializer appends to non-null collections, so defaults
        // must NOT live here. The config page JS handles the first-run fallback.
        ColorPresets = new List<ColorPreset>();
        TextAlign = "center";
        RotationShuffle = true;
        PersistDismiss = false;
        PermanentDismissible = false;
        TransitionSpeed = "normal";
        FontSize = 14;
        BannerHeight = 36;
        FontBold = true;
        ShowRefreshPrompt = true;
        UrlPopupHint = string.Empty;
        AllowUserMute = true;
        MuteWarningText = "Banners keep you informed about important server news and notices. Muting them is for your convenience; you may miss updates from your administrator.";
        MaintenanceMode = new MaintenanceSetting();
    }

    /// <summary>Gets or sets how long (seconds) each message is displayed before cycling.</summary>
    [JsonPropertyName("displayDuration")]
    public int DisplayDuration { get; set; }

    /// <summary>Gets or sets the pause (seconds) between messages. 0 = no pause.</summary>
    [JsonPropertyName("pauseDuration")]
    public int PauseDuration { get; set; }

    /// <summary>Gets or sets whether the dismiss (×) button is shown on rotation banners.</summary>
    [JsonPropertyName("showDismissButton")]
    public bool ShowDismissButton { get; set; }

    /// <summary>Gets or sets the font size (px) of the dismiss (×) button.</summary>
    [JsonPropertyName("dismissButtonSize")]
    public int DismissButtonSize { get; set; }

    /// <summary>Gets or sets whether the "hide all" button is shown on rotation banners.</summary>
    [JsonPropertyName("showDismissAll")]
    public bool ShowDismissAll { get; set; }

    /// <summary>Gets or sets the font size (px) of the "hide all" button.</summary>
    [JsonPropertyName("dismissAllSize")]
    public int DismissAllSize { get; set; }

    /// <summary>Gets or sets the label text of the "hide all" button.</summary>
    [JsonPropertyName("dismissAllText")]
    public string DismissAllText { get; set; }

    /// <summary>Gets or sets the permanent override banner (shown when Text is non-empty).</summary>
    [JsonPropertyName("permanentOverride")]
    public PermanentOverride PermanentOverride { get; set; }

    /// <summary>Gets or sets whether the banner is shown while on the admin dashboard.</summary>
    [JsonPropertyName("showInDashboard")]
    public bool ShowInDashboard { get; set; }

    /// <summary>Gets or sets whether rotation messages are enabled.</summary>
    [JsonPropertyName("rotationEnabled")]
    public bool RotationEnabled { get; set; }

    /// <summary>Gets or sets the chance, in percent (1-100), that rotation banners show at all
    /// on a page load. Rolled once per page load in the browser. Defaults to 100 (always).</summary>
    [JsonPropertyName("rotationShowChance")]
    public int RotationShowChance { get; set; }

    /// <summary>Gets or sets the messages shown in random rotation.</summary>
    [JsonPropertyName("rotationMessages")]
    public List<BannerMessage> RotationMessages { get; set; }

    /// <summary>Gets or sets the colour presets available in the message editors.</summary>
    [JsonPropertyName("colorPresets")]
    public List<ColorPreset> ColorPresets { get; set; }

    /// <summary>Gets or sets the banner text alignment: "center" (default) or "left".</summary>
    [JsonPropertyName("textAlign")]
    public string TextAlign { get; set; }

    /// <summary>Gets or sets whether rotation messages are shuffled (true) or shown in list order (false).</summary>
    [JsonPropertyName("rotationShuffle")]
    public bool RotationShuffle { get; set; }

    /// <summary>Gets or sets whether individually dismissed messages persist across page reloads via localStorage.</summary>
    [JsonPropertyName("persistDismiss")]
    public bool PersistDismiss { get; set; }

    /// <summary>Gets or sets whether the permanent banner can be dismissed by end-users. Default false.</summary>
    [JsonPropertyName("permanentDismissible")]
    public bool PermanentDismissible { get; set; }

    /// <summary>Gets or sets the banner fade/slide animation speed: "none" | "fast" | "normal" (default) | "slow".</summary>
    [JsonPropertyName("transitionSpeed")]
    public string TransitionSpeed { get; set; }

    /// <summary>Gets or sets the banner text font size in pixels (default 14).</summary>
    [JsonPropertyName("fontSize")]
    public int FontSize { get; set; }

    /// <summary>Gets or sets the banner height in pixels (default 36; min 24, max 80).</summary>
    [JsonPropertyName("bannerHeight")]
    public int BannerHeight { get; set; }

    /// <summary>Gets or sets whether the banner text is rendered bold (default true).</summary>
    [JsonPropertyName("fontBold")]
    public bool FontBold { get; set; }

    /// <summary>Gets or sets whether a "refresh page" prompt is shown after saving config. Default true.</summary>
    [JsonPropertyName("showRefreshPrompt")]
    public bool ShowRefreshPrompt { get; set; }

    /// <summary>Gets or sets an optional hint text shown in the URL click popup (e.g. "On mobile, copy the link instead"). Empty = no hint.</summary>
    [JsonPropertyName("urlPopupHint")]
    public string UrlPopupHint { get; set; } = string.Empty;

    /// <summary>Gets or sets whether users may mute banners for their own account. When false, the per-user mute UI is hidden and any stored mute is ignored.</summary>
    [JsonPropertyName("allowUserMute")]
    public bool AllowUserMute { get; set; }

    /// <summary>Gets or sets the warning text shown to users in the per-user mute section. Empty falls back to a built-in default.</summary>
    [JsonPropertyName("muteWarningText")]
    public string MuteWarningText { get; set; } = string.Empty;

    /// <summary>Gets or sets the Unix timestamp (seconds) of the last config save. Used by clients to detect config changes.</summary>
    [JsonPropertyName("lastModified")]
    public long LastModified { get; set; }

    /// <summary>Gets or sets the maintenance mode configuration.</summary>
    [JsonPropertyName("maintenanceMode")]
    public MaintenanceSetting MaintenanceMode { get; set; }
}
