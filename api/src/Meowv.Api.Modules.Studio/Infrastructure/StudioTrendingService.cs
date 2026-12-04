using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioTrendingService(IHttpClientFactory clients, IStudioClock clock) : IDisposable
{
    internal const string ClientName = "studio-trending";
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(3);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 128 });
    private readonly ConcurrentDictionary<string, Lazy<Task<StudioTrendingResponse>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
    }

    public Task<StudioTrendingResponse> GetWeiboAsync(CancellationToken cancellationToken)
    {
        return GetAsync("weibo", client => FetchJsonAsync(client, "https://weibo.com/ajax/side/hotSearch",
            StudioTrendingSources.ReadWeibo, "https://weibo.com/"), cancellationToken);
    }

    private async Task<StudioTrendingResponse> GetAsync(string key, Func<HttpClient, Task<StudioTrendingResponse>> fetch,
        CancellationToken cancellationToken)
    {
        if (cache.Get<CacheEntry>(key) is { } entry && entry.FreshUntil > clock.UtcNow) return entry.Response;
        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<StudioTrendingResponse>>(() => RefreshAsync(key, fetch)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private async Task<StudioTrendingResponse> RefreshAsync(string key, Func<HttpClient, Task<StudioTrendingResponse>> fetch)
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

    private async Task<StudioTrendingResponse> FetchJsonAsync(HttpClient client, string url,
        Func<JsonElement, StudioTrendingItem[]> parse, string? referer = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Accept.ParseAdd("application/json");
        if (referer is not null) request.Headers.Referrer = new Uri(referer);
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync();
        using var document = await JsonDocument.ParseAsync(stream);
        return new StudioTrendingResponse(parse(document.RootElement), clock.UtcNow.ToUnixTimeMilliseconds(), false);
    }

    internal static bool IsUpstreamError(Exception error)
    {
        return error is HttpRequestException or IOException or JsonException or OperationCanceledException;
    }

    private sealed record CacheEntry(StudioTrendingResponse Response, DateTimeOffset FreshUntil);
}