namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal sealed class FaviconDownloader : IDisposable
{
    public const string ProviderClientName = "os-favicon";
    public const string DiscoveryClientName = "os-favicon-discovery";

    private const int MaxBytes = 512 * 1024;
    private readonly Func<Uri, bool> allows;

    private readonly HttpClient client;

    private FaviconDownloader(HttpClient client, Func<Uri, bool> allows)
    {
        this.client = client;
        this.allows = allows;
    }

    public void Dispose()
    {
        client.Dispose();
    }

    public static FaviconDownloader ForSite(IHttpClientFactory clients)
    {
        return new FaviconDownloader(clients.CreateClient(DiscoveryClientName), FaviconNetwork.AllowsSite);
    }

    public static FaviconDownloader ForProviders(IHttpClientFactory clients)
    {
        return new FaviconDownloader(clients.CreateClient(ProviderClientName), FaviconNetwork.AllowsProvider);
    }

    public Task<(Uri Uri, byte[] Bytes)?> GetPageAsync(Uri source, CancellationToken token)
    {
        return DownloadAsync(source, FaviconDiscovery.MaxDocumentBytes, true, "text/html", token);
    }

    public Task<(Uri Uri, byte[] Bytes)?> GetManifestAsync(Uri source, CancellationToken token)
    {
        return DownloadAsync(source, FaviconDiscovery.MaxDocumentBytes, false, "application/manifest+json, application/json", token);
    }

    public async Task<FaviconAsset?> GetIconAsync(Uri source, CancellationToken token)
    {
        var response = await DownloadAsync(source, MaxBytes, false, "image/*", token);
        return response is { } downloaded ? FaviconImage.Read(downloaded.Bytes) : null;
    }

    private async Task<(Uri Uri, byte[] Bytes)?> DownloadAsync(Uri source,
        int limit, bool allowPrefix, string accept, CancellationToken cancellationToken)
    {
        if (cancellationToken.IsCancellationRequested) return null;
        using var attempt = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        // Share one timeout across redirects and response body reads.
        attempt.CancelAfter(client.Timeout);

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
}