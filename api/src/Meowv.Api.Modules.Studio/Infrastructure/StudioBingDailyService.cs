using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioBingDailyService(IHttpClientFactory clients, IStudioClock clock) : IDisposable
{
    internal const string ClientName = "studio-bing-daily";
    private const string CacheKey = "bing-daily";
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private static readonly Uri Endpoint = new("https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN");
    private static readonly Uri Origin = new("https://www.bing.com");
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 8 });
    private readonly SemaphoreSlim gate = new(1, 1);

    public void Dispose()
    {
        cache.Dispose();
        gate.Dispose();
    }

    public async Task<StudioBingDailyResponse> GetAsync(CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(CacheKey, out StudioBingDailyResponse? cached) && cached is not null) return cached;
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (cache.TryGetValue(CacheKey, out cached) && cached is not null) return cached;
            var result = await FetchAsync(cancellationToken);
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

    private async Task<StudioBingDailyResponse> FetchAsync(CancellationToken cancellationToken)
    {
        using var client = clients.CreateClient(ClientName);
        using var request = new HttpRequestMessage(HttpMethod.Get, Endpoint);
        request.Headers.Accept.ParseAdd("application/json");
        using var response = await client.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        var images = document.RootElement.GetProperty("images");
        if (images.ValueKind != JsonValueKind.Array || images.GetArrayLength() == 0) throw new JsonException();
        var image = images[0];
        var relative = image.GetProperty("url").GetString();
        var endDate = image.GetProperty("enddate").GetString();
        if (string.IsNullOrEmpty(relative) || endDate is null || endDate.Length != 8) throw new JsonException();

        var date = DateTime.ParseExact(endDate, "yyyyMMdd", CultureInfo.InvariantCulture)
            .ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var target = new Uri(Origin, relative);
        if (!string.Equals(target.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(target.Host, Origin.Host, StringComparison.OrdinalIgnoreCase)) throw new JsonException();

        return new StudioBingDailyResponse(target.AbsoluteUri, date, clock.UtcNow.ToUnixTimeMilliseconds());
    }
}
