using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.MeowvOS.Wallpapers;

internal sealed class BingDailyService(BingDailyProvider provider) : IDisposable
{
    private const string CacheKey = "bing-daily";
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 8 });
    private readonly SemaphoreSlim gate = new(1, 1);

    public void Dispose()
    {
        cache.Dispose();
        gate.Dispose();
    }

    public async Task<BingDailyResponse> GetAsync(CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(CacheKey, out BingDailyResponse? cached) && cached is not null) return cached;
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (cache.TryGetValue(CacheKey, out cached) && cached is not null) return cached;
            var result = await provider.FetchAsync(cancellationToken);
            cache.Set(CacheKey, result, new MemoryCacheEntryOptions
            {
                Size = 1,
                AbsoluteExpirationRelativeToNow = FreshFor
            });
            return result;
        }
        finally
        {
            gate.Release();
        }
    }
}