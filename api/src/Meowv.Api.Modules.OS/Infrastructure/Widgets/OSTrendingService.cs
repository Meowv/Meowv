using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.OS.Infrastructure.Widgets;

public sealed class OSTrendingService(IHttpClientFactory clients, IOSClock clock) : IDisposable
{
    internal const string ClientName = "os-trending";
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(3);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 128 });
    private readonly ConcurrentDictionary<string, Lazy<Task<OSTrendingResponse>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
    }

    public Task<OSTrendingResponse> GetWeiboAsync(CancellationToken cancellationToken)
    {
        return GetAsync("weibo", client => FetchJsonAsync(client, "https://weibo.com/ajax/side/hotSearch",
            OSTrendingSources.ReadWeibo, "https://weibo.com/"), cancellationToken);
    }

    private async Task<OSTrendingResponse> GetAsync(string key, Func<HttpClient, Task<OSTrendingResponse>> fetch,
        CancellationToken cancellationToken)
    {
        if (cache.Get<CacheEntry>(key) is { } entry && entry.FreshUntil > clock.UtcNow) return entry.Response;
        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<OSTrendingResponse>>(() => RefreshAsync(key, fetch)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private async Task<OSTrendingResponse> RefreshAsync(string key, Func<HttpClient, Task<OSTrendingResponse>> fetch)
    {
        try
        {
            var previous = cache.Get<CacheEntry>(key);
            if (previous is not null && previous.FreshUntil > clock.UtcNow) return previous.Response;
            try
            {
                using var client = clients.CreateClient(ClientName);
                var response = await fetch(client);
                cache.Set(key, new CacheEntry(response, clock.UtcNow + FreshFor), new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpirationRelativeToNow = KeepFor
                });
                return response;
            }
            catch (Exception error) when (previous is not null && IsUpstreamError(error))
            {
                return previous.Response with { Stale = true };
            }
        }
        finally
        {
            pending.TryRemove(key, out _);
        }
    }

    private async Task<OSTrendingResponse> FetchJsonAsync(HttpClient client, string url,
        Func<JsonElement, OSTrendingItem[]> parse, string? referer = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Accept.ParseAdd("application/json");
        if (referer is not null) request.Headers.Referrer = new Uri(referer);
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync();
        using var document = await JsonDocument.ParseAsync(stream);
        return new OSTrendingResponse(parse(document.RootElement), clock.UtcNow.ToUnixTimeMilliseconds(), false);
    }

    internal static bool IsUpstreamError(Exception error)
    {
        return error is HttpRequestException or IOException or JsonException or OperationCanceledException;
    }

    private sealed record CacheEntry(OSTrendingResponse Response, DateTimeOffset FreshUntil);
}