using System.Collections.Concurrent;
using System.Net;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioFaviconService(IHttpClientFactory clients) : IDisposable
{
    public const string ClientName = "studio-favicon";
    public const string DiscoveryClientName = "studio-favicon-discovery";
    private const int MaxBytes = 512 * 1024;
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 16 * 1024 * 1024 });
    private readonly ConcurrentDictionary<string, Lazy<Task<StudioFavicon?>>> pending = new();
    private readonly SemaphoreSlim slots = new(10);

    public void Dispose()
    {
        cache.Dispose();
        slots.Dispose();
    }

    public static string? NormalizeHost(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || url.Length > 2048) return null;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            !string.IsNullOrEmpty(uri.UserInfo)) return null;

        var host = uri.IdnHost.ToLowerInvariant();
        if (uri.HostNameType != UriHostNameType.Dns || !host.Contains('.') ||
            IPAddress.TryParse(host, out _) || host.EndsWith('.') ||
            host.EndsWith(".localhost", StringComparison.Ordinal) ||
            host.EndsWith(".local", StringComparison.Ordinal) ||
            host.EndsWith(".internal", StringComparison.Ordinal)) return null;
        return host;
    }

    public async Task<StudioFavicon?> GetAsync(string host, int size, CancellationToken cancellationToken)
    {
        var key = $"{host}:{size}";
        if (cache.TryGetValue(key, out StudioFavicon? cached)) return cached;

        var task = pending.GetOrAdd(key, _ => new Lazy<Task<StudioFavicon?>>(() => FetchAndCacheAsync(key, host, size))).Value;
        return await task.WaitAsync(cancellationToken);
    }

    private async Task<StudioFavicon?> FetchAndCacheAsync(string key, string host, int size)
    {
        // A caller may close its window while other callers still need the icon.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(12));
        var entered = false;
        try
        {
            await slots.WaitAsync(timeout.Token);
            entered = true;
            if (cache.TryGetValue(key, out StudioFavicon? cached)) return cached;

            var icon = await FindIconAsync(host, size, timeout.Token);
            if (icon is null) CacheFailure(key);
            else
                cache.Set(key, icon, new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = icon.Size >= Math.Min(size, 32)
                        ? TimeSpan.FromDays(1)
                        : TimeSpan.FromMinutes(5),
                    Size = icon.Bytes.Length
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

    private async Task<StudioFavicon?> FindIconAsync(string host, int size, CancellationToken cancellationToken)
    {
        using var providers = clients.CreateClient(ClientName);
        using var discovery = clients.CreateClient(DiscoveryClientName);
        var domain = Uri.EscapeDataString(host);
        Uri[] providerUrls =
        [
            new($"https://s2.googleusercontent.com/s2/favicons?domain_url=https://{domain}&sz={size}"),
            new($"https://icons.duckduckgo.com/ip3/{domain}.ico"),
            new($"https://favicone.com/{domain}?s={size}")
        ];
        var minimumSize = Math.Min(size, 32);
        var homepage = new UriBuilder(Uri.UriSchemeHttps, host).Uri;
        StudioFavicon? best = null;

        foreach (var url in providerUrls)
            if (Consider(await FetchIconAsync(providers, url, AllowedSource, cancellationToken)))
                return best;

        if (Consider(await FetchIconAsync(discovery, new Uri(homepage, "/favicon.ico"),
                StudioFaviconNetwork.Allows, cancellationToken))) return best;

        var page = await DownloadAsync(discovery, homepage, StudioFaviconNetwork.Allows,
            StudioFaviconDiscovery.MaxDocumentBytes, true, "text/html", cancellationToken);
        if (page is null) return best;

        (Uri[] Icons, Uri? Manifest) links;
        try
        {
            links = StudioFaviconDiscovery.ReadPage(page.Value.Bytes, page.Value.Uri);
        }
        catch (RegexMatchTimeoutException)
        {
            return best;
        }

        foreach (var url in links.Icons)
            if (Consider(await FetchIconAsync(discovery, url, StudioFaviconNetwork.Allows, cancellationToken)))
                return best;

        if (links.Manifest is not null)
        {
            var manifest = await DownloadAsync(discovery, links.Manifest, StudioFaviconNetwork.Allows,
                StudioFaviconDiscovery.MaxDocumentBytes, false, "application/manifest+json, application/json", cancellationToken);
            if (manifest is not null)
                foreach (var url in StudioFaviconDiscovery.ReadManifest(manifest.Value.Bytes, manifest.Value.Uri))
                    if (Consider(await FetchIconAsync(discovery, url, StudioFaviconNetwork.Allows, cancellationToken)))
                        break;
        }

        return best;

        bool Consider(StudioFavicon? icon)
        {
            if (icon is not null && (best is null || icon.Size > best.Size)) best = icon;
            return best is not null && best.Size >= minimumSize;
        }
    }

    private static async Task<StudioFavicon?> FetchIconAsync(HttpClient client, Uri source, Func<Uri, bool> allows,
        CancellationToken cancellationToken)
    {
        var response = await DownloadAsync(client, source, allows, MaxBytes, false, "image/*", cancellationToken);
        return response is { } downloaded ? StudioFaviconImage.Read(downloaded.Bytes) : null;
    }

    private static async Task<(Uri Uri, byte[] Bytes)?> DownloadAsync(HttpClient client, Uri source, Func<Uri, bool> allows,
        int limit, bool allowPrefix, string accept, CancellationToken cancellationToken)
    {
        if (cancellationToken.IsCancellationRequested) return null;
        using var attempt = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        attempt.CancelAfter(TimeSpan.FromSeconds(2));

        try
        {
            for (var redirects = 0; redirects <= 4 && allows(source); redirects++)
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, source);
                request.Headers.Accept.ParseAdd(accept);
                using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, attempt.Token);
                if ((int)response.StatusCode is 301 or 302 or 303 or 307 or 308)
                {
                    if (response.Headers.Location is not { } location || !Uri.TryCreate(source, location, out var target))
                        return null;
                    source = target;
                    continue;
                }

                if (!response.IsSuccessStatusCode || (!allowPrefix && response.Content.Headers.ContentLength > limit))
                    return null;

                await using var stream = await response.Content.ReadAsStreamAsync(attempt.Token);
                using var buffer = new MemoryStream();
                var chunk = new byte[8192];
                while (buffer.Length < limit)
                {
                    var length = await stream.ReadAsync(chunk.AsMemory(0, (int)Math.Min(chunk.Length, limit - buffer.Length)), attempt.Token);
                    if (length == 0) return (source, buffer.ToArray());
                    buffer.Write(chunk, 0, length);
                }

                if (!allowPrefix && await stream.ReadAsync(chunk.AsMemory(0, 1), attempt.Token) != 0) return null;
                return (source, buffer.ToArray());
            }
        }
        catch (Exception exception) when (exception is HttpRequestException or IOException or OperationCanceledException)
        {
            return null;
        }

        return null;
    }

    private static bool AllowedSource(Uri source)
    {
        // Keep provider requests on their fixed hosts, including after redirects.
        return source.Scheme == Uri.UriSchemeHttps && source.IsDefaultPort &&
               string.IsNullOrEmpty(source.UserInfo) && source.IdnHost is
                   "s2.googleusercontent.com" or "www.google.com" or "t0.gstatic.com" or "t1.gstatic.com" or
                   "t2.gstatic.com" or "t3.gstatic.com" or "icons.duckduckgo.com" or "favicone.com";
    }

    private void CacheFailure(string key)
    {
        cache.Set<StudioFavicon?>(key, null, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5),
            Size = 1
        });
    }
}