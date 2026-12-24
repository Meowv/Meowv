using System.Collections.Concurrent;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal sealed class FaviconService(IHttpClientFactory clients) : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 16 * 1024 * 1024 });
    private readonly ConcurrentDictionary<string, Lazy<Task<FaviconAsset?>>> pending = new();
    private readonly SemaphoreSlim slots = new(10);

    public void Dispose()
    {
        cache.Dispose();
        slots.Dispose();
    }

    public async Task<FaviconAsset?> GetAsync(string host, int size, CancellationToken cancellationToken)
    {
        var key = $"{host}:{size}";
        if (cache.TryGetValue(key, out FaviconAsset? cached)) return cached;

        var task = pending.GetOrAdd(key, _ => new Lazy<Task<FaviconAsset?>>(() => FetchAndCacheAsync(key, host, size))).Value;
        return await task.WaitAsync(cancellationToken);
    }

    private async Task<FaviconAsset?> FetchAndCacheAsync(string key, string host, int size)
    {
        // A caller may close its window while other callers still need the icon.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(12));
        var entered = false;
        try
        {
            await slots.WaitAsync(timeout.Token);
            entered = true;
            if (cache.TryGetValue(key, out FaviconAsset? cached)) return cached;

            var icon = await new FaviconLookup(clients, host, size).FindAsync(timeout.Token);
            cache.Set(key, icon, new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = icon?.IsSufficient(size) == true
                    ? TimeSpan.FromDays(1)
                    : TimeSpan.FromMinutes(5),
                Size = icon?.Bytes.Length ?? 1
            });
            return icon;
        }
        catch (OperationCanceledException)
        {
            // A queued request can time out before a lookup starts. Let the next request retry.
            return null;
        }
        finally
        {
            if (entered) slots.Release();
            pending.TryRemove(key, out _);
        }
    }
}