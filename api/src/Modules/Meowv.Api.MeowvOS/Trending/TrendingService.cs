using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.MeowvOS.Trending;

internal sealed class TrendingService(WeiboProvider provider, TimeProvider clock) : IDisposable
{
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(3);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 128 });
    private readonly ConcurrentDictionary<string, Lazy<Task<TrendingResponse>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
    }

    public Task<TrendingResponse> GetWeiboAsync(CancellationToken cancellationToken)
    {
        return GetAsync("weibo", cancellationToken);
    }

    private async Task<TrendingResponse> GetAsync(string key, CancellationToken cancellationToken)
    {
        if (cache.Get<CacheEntry>(key) is { } entry && entry.FreshUntil > clock.GetUtcNow()) return entry.Response;
        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<TrendingResponse>>(() => RefreshAsync(key)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private async Task<TrendingResponse> RefreshAsync(string key)
    {
        try
        {
            var previous = cache.Get<CacheEntry>(key);
            if (previous is not null && previous.FreshUntil > clock.GetUtcNow()) return previous.Response;
            try
            {
                var response = await provider.FetchAsync();
                cache.Set(key, new CacheEntry(response, clock.GetUtcNow() + FreshFor), new MemoryCacheEntryOptions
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

    internal static bool IsUpstreamError(Exception error)
    {
        return error is HttpRequestException or IOException or JsonException or OperationCanceledException;
    }

    private sealed record CacheEntry(TrendingResponse Response, DateTimeOffset FreshUntil);
}