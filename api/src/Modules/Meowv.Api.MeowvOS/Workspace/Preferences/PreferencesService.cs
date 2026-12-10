using System.Text.Json;

namespace Meowv.Api.MeowvOS.Workspace.Preferences;

internal sealed class PreferencesService(IWorkspaceStore store, TimeProvider clock)
{
    public async Task<PreferencesResponse> ReadAsync(Guid userId, CancellationToken cancellationToken)
    {
        return ToResponse(await store.GetPreferencesAsync(userId, cancellationToken));
    }

    public async Task<(bool Saved, PreferencesResponse Current)> PutAsync(
        Guid userId, Dictionary<string, JsonElement> input, long expectedRevision, CancellationToken cancellationToken)
    {
        var clean = KeepValidPreferences(input);
        var row = new PreferenceDocument
        {
            UserId = userId,
            UpdatedAt = clock.GetUtcNow(),
            Json = JsonSerializer.Serialize(clean, WorkspaceJsonContext.Default.DictionaryStringJsonElement)
        };
        var (saved, current) = await store.PutPreferencesAsync(row, expectedRevision, cancellationToken);
        return (saved, ToResponse(current));
    }

    private static PreferencesResponse ToResponse(PreferenceDocument? row)
    {
        return row is null
            ? new PreferencesResponse()
            : new PreferencesResponse
            {
                Preferences = JsonSerializer.Deserialize(row.Json, WorkspaceJsonContext.Default.DictionaryStringJsonElement) ?? [],
                Revision = row.Revision,
                UpdatedAt = row.UpdatedAt
            };
    }

    private static Dictionary<string, JsonElement> KeepValidPreferences(Dictionary<string, JsonElement> values)
    {
        return values.Where(pair => pair.Key switch
        {
            "language" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() == "zh",
            "backgroundImage" => pair.Value.ValueKind == JsonValueKind.Null ||
                                 (pair.Value.ValueKind == JsonValueKind.String && IsRemoteWallpaper(pair.Value.GetString()!)),
            "lockIdleTimeout" => pair.Value.ValueKind == JsonValueKind.Number && pair.Value.TryGetInt32(out var seconds) && seconds is >= 0 and <= 31_536_000,
            "holdSpaceToLock" => pair.Value.ValueKind is JsonValueKind.True or JsonValueKind.False,
            "linkOpenMode" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() is "new-tab" or "same-tab",
            "stageManager" or "stageAutoHide" or "dockAutoHide" or "dockBounce" or "dockIndicators" => pair.Value.ValueKind is JsonValueKind.True or JsonValueKind.False,
            "dockSize" => pair.Value.ValueKind == JsonValueKind.Number && pair.Value.TryGetInt32(out var size) && size is >= 24 and <= 32,
            "dockMagnification" => pair.Value.ValueKind == JsonValueKind.Number && pair.Value.TryGetDouble(out var magnification) && magnification is >= 1 and <= 2.5,
            "dockMinimizeEffect" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() is "off" or "genie" or "scale",
            "titleDoubleClick" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() is "fill" or "zoom" or "minimize" or "none",
            "themeColor" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() is "blue" or "purple" or "pink" or "red" or "orange" or "yellow" or "green" or "gray",
            "appearance" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() is "system" or "light" or "dark",
            "lockScreenAvatar" => pair.Value.ValueKind is JsonValueKind.True or JsonValueKind.False,
            _ => false
        }).ToDictionary();
    }

    private static bool IsRemoteWallpaper(string value)
    {
        return value is "builtin-wallpaper:0" or "builtin-wallpaper:1" ||
               (value.Length <= DesktopLimits.MaxUrlLength && Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
                uri.Scheme is "http" or "https" && uri.UserInfo.Length == 0);
    }
}