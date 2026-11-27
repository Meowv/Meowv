using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioTrendingService(IHttpClientFactory clients, IStudioClock clock) : IDisposable
{
    internal const string ClientName = "studio-trending";
    private static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(3);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 128 });
    private readonly ConcurrentDictionary<string, Lazy<Task<StudioTrendingResponse>>> pending = new();

    public Task<StudioTrendingResponse> GetGitHubAsync(string language, string? period, CancellationToken cancellationToken) =>
        GetAsync($"github:{language}:{period}", client => FetchGitHubAsync(client, language, period), cancellationToken);

    public Task<StudioTrendingResponse> GetWeiboAsync(CancellationToken cancellationToken) =>
        GetAsync("weibo", FetchWeiboAsync, cancellationToken);

    private async Task<StudioTrendingResponse> GetAsync(string key, Func<HttpClient, Task<StudioTrendingResponse>> fetch,
        CancellationToken cancellationToken)
    {
        if (cache.Get<CacheEntry>(key) is { } entry && entry.FreshUntil > clock.UtcNow) return entry.Response;
        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<StudioTrendingResponse>>(
            () => RefreshAsync(key, fetch)));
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

    private async Task<StudioTrendingResponse> FetchGitHubAsync(HttpClient client, string language, string? period)
    {
        if (period is not null) return await FetchGitHubPeriodAsync(client, language, period);

        var daily = await TryDailyAsync(client, language);
        if (daily is not null && daily.Items.Length >= 15) return daily;
        try
        {
            var weekly = await FetchGitHubPeriodAsync(client, language, "weekly");
            return weekly.Items.Length == 0 && daily is not null ? daily : weekly;
        }
        catch (Exception error) when (daily is not null && IsUpstreamError(error))
        {
            return daily;
        }
    }

    private async Task<StudioTrendingResponse?> TryDailyAsync(HttpClient client, string language)
    {
        try
        {
            return await FetchGitHubPeriodAsync(client, language, "daily");
        }
        catch (Exception error) when (IsUpstreamError(error))
        {
            return null;
        }
    }

    private async Task<StudioTrendingResponse> FetchGitHubPeriodAsync(HttpClient client, string language, string period)
    {
        var path = language.Length == 0 ? "" : "/" + Uri.EscapeDataString(language);
        using var request = new HttpRequestMessage(HttpMethod.Get, $"https://github.com/trending{path}?since={period}");
        request.Headers.Accept.ParseAdd("text/html");
        request.Headers.AcceptLanguage.ParseAdd("en");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        var items = StudioTrendingSources.ReadGitHub(await response.Content.ReadAsStringAsync());
        return new StudioTrendingResponse(items, clock.UtcNow.ToUnixTimeMilliseconds(), false, period);
    }

    private async Task<StudioTrendingResponse> FetchWeiboAsync(HttpClient client)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://weibo.com/ajax/side/hotSearch");
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Referrer = new Uri("https://weibo.com/");
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync();
        using var document = await JsonDocument.ParseAsync(stream);
        return new StudioTrendingResponse(StudioTrendingSources.ReadWeibo(document.RootElement),
            clock.UtcNow.ToUnixTimeMilliseconds(), false);
    }

    internal static bool IsUpstreamError(Exception error) =>
        error is HttpRequestException or IOException or JsonException or RegexMatchTimeoutException or OperationCanceledException;

    public void Dispose() => cache.Dispose();

    private sealed record CacheEntry(StudioTrendingResponse Response, DateTimeOffset FreshUntil);
}
