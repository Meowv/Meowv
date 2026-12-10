using System.Text.Json;

namespace Meowv.Api.MeowvOS.Trending.Providers;

internal sealed class WeiboProvider(IHttpClientFactory clients, TimeProvider clock)
{
    internal const string ClientName = "os-trending";

    internal async Task<TrendingResponse> FetchAsync()
    {
        using var client = clients.CreateClient(ClientName);
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://weibo.com/ajax/side/hotSearch");
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Referrer = new Uri("https://weibo.com/");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync();
        using var document = await JsonDocument.ParseAsync(stream);
        return new TrendingResponse(ReadWeibo(document.RootElement), clock.GetUtcNow().ToUnixTimeMilliseconds(), false);
    }

    private static TrendingItem[] ReadWeibo(JsonElement response)
    {
        if (Property(response, "ok") is not { ValueKind: JsonValueKind.Number } ok ||
            !ok.TryGetInt32(out var result) || result != 1 ||
            Property(Property(response, "data"), "realtime") is not { ValueKind: JsonValueKind.Array } topics)
            throw new JsonException("Weibo returned no hot-search list.");

        var items = new List<TrendingItem>();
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
            items.Add(new TrendingItem(
                word,
                "https://s.weibo.com/weibo?q=" + Uri.EscapeDataString(word),
                rank,
                count,
                StringProperty(topic, "label_name")));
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