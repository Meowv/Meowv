using System.Text;
using System.Text.Json;

namespace Meowv.Api.MeowvOS.Workspace.Preferences;

internal sealed class PreferencesService(IWorkspaceStore store, TimeProvider clock)
{
    public async Task<PreferencesResponse> ReadAsync(Guid userId, CancellationToken cancellationToken)
    {
        return ToResponse(await store.GetPreferencesAsync(userId, cancellationToken));
    }

    public async Task<OperationResult<(bool Saved, PreferencesResponse Current)>> PutAsync(
        Guid userId, Dictionary<string, JsonElement> input, long expectedRevision, CancellationToken cancellationToken)
    {
        // PUT 替换整个文档；部分接受会删除未通过校验的旧值并错误推进版本。
        if (RejectedFields(input).Any())
            return OperationResult<(bool Saved, PreferencesResponse Current)>.Failure(
                ErrorCodes.Validation, "偏好包含未知或无效字段，未保存任何更改。");
        var json = JsonSerializer.Serialize(input, WorkspaceJsonContext.Default.DictionaryStringJsonElement);
        if (Encoding.UTF8.GetByteCount(json) > DesktopLimits.MaxLayoutJsonBytes)
            return OperationResult<(bool Saved, PreferencesResponse Current)>.Failure(ErrorCodes.PayloadTooLarge, "偏好超过 2 MiB 上限。");

        var row = new PreferenceDocument
        {
            UserId = userId,
            UpdatedAt = clock.GetUtcNow(),
            Json = json
        };
        var (saved, current) = await store.PutPreferencesAsync(row, expectedRevision, cancellationToken);
        return OperationResult<(bool Saved, PreferencesResponse Current)>.Success((saved, ToResponse(current)));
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

    internal static IEnumerable<string> RejectedFields(Dictionary<string, JsonElement> values)
    {
        return values.Where(pair => !(pair.Key switch
        {
            "language" => pair.Value.ValueKind == JsonValueKind.String && pair.Value.GetString() == "zh",
            "timeZone" => pair.Value.ValueKind == JsonValueKind.String &&
                          pair.Value.GetString() is { Length: <= 64 } zone &&
                          (zone.Length == 0 || TimeZoneInfo.TryFindSystemTimeZoneById(zone, out _)),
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
            "lockScreenAvatar" or "lockScreenName" => pair.Value.ValueKind is JsonValueKind.True or JsonValueKind.False,
            "displayName" => pair.Value.ValueKind == JsonValueKind.String &&
                             pair.Value.GetString() is { Length: <= 24 } name && name == name.Trim(),
            "dockPins" or "appOrder" => StringArray(pair.Value, 64, 128),
            "currentPage" => pair.Value.ValueKind == JsonValueKind.Number && pair.Value.TryGetInt32(out var page) && page is >= 0 and <= 100,
            "widgetCenter" => ObjectArray(pair.Value, "items", 5000),
            "controlCenter" => ObjectArray(pair.Value, "items", 64) && ObjectArray(pair.Value, "menuBar", 64),
            "wallpaper" => Wallpaper(pair.Value),
            "woodenFish" => WoodenFish(pair.Value),
            _ => false
        })).Select(pair => pair.Key);
    }

    private static bool WoodenFish(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Object) return false;
        if (!value.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number ||
            !version.TryGetInt32(out var v) || v != 1) return false;
        if (!value.TryGetProperty("total", out var total) || total.ValueKind != JsonValueKind.Number ||
            !total.TryGetInt64(out var count) || count < 0) return false;
        if (!value.TryGetProperty("days", out var days) || days.ValueKind != JsonValueKind.Object) return false;
        var entries = 0;
        foreach (var day in days.EnumerateObject())
        {
            if (++entries > 40) return false;
            if (day.Name.Length != 10 || day.Name[4] != '-' || day.Name[7] != '-' ||
                !day.Name.Where((ch, index) => index != 4 && index != 7).All(char.IsAsciiDigit)) return false;
            if (day.Value.ValueKind != JsonValueKind.Number || !day.Value.TryGetInt64(out var daily) || daily < 0)
                return false;
        }
        if (!value.TryGetProperty("muted", out var muted) || muted.ValueKind != JsonValueKind.Array ||
            muted.GetArrayLength() > 256) return false;
        foreach (var item in muted.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String || item.GetString() is not { Length: > 0 and <= 200 })
                return false;
        }
        return true;
    }

    private static bool StringArray(JsonElement value, int maxCount, int maxLength)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > maxCount) return false;
        return value.EnumerateArray().All(item =>
            item.ValueKind == JsonValueKind.String && (item.GetString()?.Length ?? 0) <= maxLength);
    }

    private static bool ObjectArray(JsonElement value, string property, int maxCount)
    {
        return value.ValueKind == JsonValueKind.Object &&
               value.TryGetProperty(property, out var items) &&
               items.ValueKind == JsonValueKind.Array && items.GetArrayLength() <= maxCount;
    }

    private static bool Wallpaper(JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Object &&
               value.TryGetProperty("config", out var config) && config.ValueKind == JsonValueKind.Object &&
               ObjectArray(value, "favorites", 500);
    }
}