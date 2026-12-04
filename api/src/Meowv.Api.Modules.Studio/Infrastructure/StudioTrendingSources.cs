using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioTrendingSources
{
    public static StudioTrendingItem[] ReadWeibo(JsonElement response)
    {
        if (Property(response, "ok") is not { ValueKind: JsonValueKind.Number } ok ||
            !ok.TryGetInt32(out var result) || result != 1 ||
            Property(Property(response, "data"), "realtime") is not { ValueKind: JsonValueKind.Array } topics)
            throw new JsonException("Weibo returned no hot-search list.");

        var items = new List<StudioTrendingItem>();
        var rank = 0;
        foreach (var topic in topics.EnumerateArray())
        {
            rank++;
            var word = StringProperty(topic, "word");
            if (string.IsNullOrWhiteSpace(word)) continue;
            var heat = Property(topic, "raw_hot");
            long? count = heat.ValueKind == JsonValueKind.Number && heat.TryGetInt64(out var value) && value >= 0
                ? value
                : null;
            items.Add(new StudioTrendingItem(
                word,
                "https://s.weibo.com/weibo?q=" + Uri.EscapeDataString(word),
                Rank: rank,
                Heat: count,
                Tag: StringProperty(topic, "label_name")));
            if (items.Count == 50) break;
        }

        if (rank > 0 && items.Count == 0) throw new JsonException("Weibo hot-search rows are missing titles.");
        return items.ToArray();
    }

    private static JsonElement Property(JsonElement parent, string name)
    {
        return parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) ? value : default;
    }

    private static string? StringProperty(JsonElement parent, string name)
    {
        var value = Property(parent, name);
        return value.ValueKind == JsonValueKind.String ? value.GetString()?.Trim() : null;
    }
}