using System.Collections.Concurrent;
using System.Net;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioFaviconService(IHttpClientFactory clients) : IDisposable
{
    public const string ClientName = "studio-favicon";
    private const int MaxBytes = 512 * 1024;
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 16 * 1024 * 1024 });
    private readonly SemaphoreSlim slots = new(10);
    private readonly ConcurrentDictionary<string, Lazy<Task<StudioFavicon?>>> pending = new();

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

        var task = pending.GetOrAdd(key, _ => new Lazy<Task<StudioFavicon?>>(
            () => FetchAndCacheAsync(key, host, size))).Value;
        return await task.WaitAsync(cancellationToken);
    }

    private async Task<StudioFavicon?> FetchAndCacheAsync(string key, string host, int size)
    {
        // A caller may close its window while other callers still need the icon.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        var entered = false;
        try
        {
            await slots.WaitAsync(timeout.Token);
            entered = true;
            if (cache.TryGetValue(key, out StudioFavicon? cached)) return cached;

            using var client = clients.CreateClient(ClientName);
            var domain = Uri.EscapeDataString(host);
            var sources = new[]
            {
                $"https://s2.googleusercontent.com/s2/favicons?domain_url=https://{domain}&sz={size}",
                $"https://icons.duckduckgo.com/ip3/{domain}.ico",
                $"https://favicone.com/{domain}?s={size}"
            };
            foreach (var source in sources)
            {
                var icon = await FetchAsync(client, source, timeout.Token);
                if (icon is null) continue;
                cache.Set(key, icon, new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = TimeSpan.FromDays(1),
                    Size = icon.Bytes.Length
                });
                return icon;
            }
            CacheFailure(key);
            return null;
        }
        catch (OperationCanceledException)
        {
            CacheFailure(key);
            return null;
        }
        finally
        {
            if (entered) slots.Release();
            pending.TryRemove(key, out _);
        }
    }

    private static async Task<StudioFavicon?> FetchAsync(HttpClient client, string source, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await SendAsync(client, new Uri(source), cancellationToken);
            if (response is null) return null;
            if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > MaxBytes) return null;
            var mediaType = response.Content.Headers.ContentType?.MediaType;
            if (mediaType is not ("image/png" or "image/jpeg" or "image/gif" or "image/webp" or "image/x-icon" or "image/vnd.microsoft.icon")) return null;

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int length;
            while ((length = await stream.ReadAsync(chunk, cancellationToken)) > 0)
            {
                if (buffer.Length + length > MaxBytes) return null;
                buffer.Write(chunk, 0, length);
            }
            return buffer.Length > 0 ? new StudioFavicon(buffer.ToArray(), mediaType) : null;
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (IOException)
        {
            return null;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }

    private static async Task<HttpResponseMessage?> SendAsync(HttpClient client, Uri source, CancellationToken cancellationToken)
    {
        for (var redirects = 0; redirects <= 4; redirects++)
        {
            var response = await client.GetAsync(source, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if ((int)response.StatusCode is not (301 or 302 or 303 or 307 or 308)) return response;
            var location = response.Headers.Location;
            response.Dispose();
            if (location is null || !Uri.TryCreate(source, location, out var target) || !AllowedSource(target)) return null;
            source = target;
        }
        return null;
    }

    private static bool AllowedSource(Uri source)
    {
        // Redirects are confined to the original public icon providers. User
        // supplied domains are parameters only and are never contacted here.
        return source.Scheme == Uri.UriSchemeHttps && source.IsDefaultPort &&
            string.IsNullOrEmpty(source.UserInfo) && source.IdnHost is
                ("s2.googleusercontent.com" or "www.google.com" or "t0.gstatic.com" or "t1.gstatic.com" or
                 "t2.gstatic.com" or "t3.gstatic.com" or "icons.duckduckgo.com" or "favicone.com");
    }

    private void CacheFailure(string key)
    {
        cache.Set<StudioFavicon?>(key, null, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5),
            Size = 1
        });
    }

    public void Dispose()
    {
        cache.Dispose();
        slots.Dispose();
    }
}
