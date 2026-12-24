using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace Meowv.Api.MeowvOS.Catalog.Favicons;

// One instance per lookup. Only the service cache is shared between requests.
internal sealed class FaviconLookup(IHttpClientFactory clients, string host, int size)
{
    // favicone.com answers unknown domains with a fixed generic document icon instead of 404.
    private static readonly byte[] FaviconePlaceholderHash = Convert.FromHexString("ebfb7deb2782f551f757a9077203194dedeb132c091005204135905134e4b0e7");
    private readonly HashSet<Uri> attempted = [];
    private FaviconAsset? best;

    public async Task<FaviconAsset?> FindAsync(CancellationToken token)
    {
        await SearchSiteAsync(token);
        if (best?.IsSufficient(size) != true && !token.IsCancellationRequested)
            await SearchProvidersAsync(token);

        return best;
    }

    private async Task SearchSiteAsync(CancellationToken token)
    {
        using var site = FaviconDownloader.ForSite(clients);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(4));
        var home = new UriBuilder(Uri.UriSchemeHttps, host).Uri;

        await DiscoverAsync(site, home, timeout.Token);
        if (best is null && !timeout.IsCancellationRequested)
            await DiscoverAsync(site, new UriBuilder(Uri.UriSchemeHttp, host).Uri, timeout.Token);

        // Only probe undeclared touch icons if the site hasn't supplied a usable icon.
        foreach (var path in new[] { "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png" })
        {
            if (best?.IsSufficient(size) == true || timeout.IsCancellationRequested) break;
            await TrySiteIconAsync(site, new Uri(home, path), timeout.Token);
        }
    }

    private async Task DiscoverAsync(FaviconDownloader site, Uri home, CancellationToken token)
    {
        if (await TrySiteIconAsync(site, new Uri(home, "/favicon.ico"), token)) return;

        var page = await site.GetPageAsync(home, token);
        if (page is null) return;

        (Uri[] Icons, Uri? Manifest) links;
        try
        {
            links = FaviconDiscovery.ReadPage(page.Value.Bytes, page.Value.Uri);
        }
        catch (RegexMatchTimeoutException)
        {
            return;
        }

        foreach (var url in links.Icons)
            if (await TrySiteIconAsync(site, url, token))
                return;

        if (links.Manifest is null) return;
        var manifest = await site.GetManifestAsync(links.Manifest, token);
        if (manifest is null) return;

        foreach (var url in FaviconDiscovery.ReadManifest(manifest.Value.Bytes, manifest.Value.Uri))
            if (await TrySiteIconAsync(site, url, token))
                return;
    }

    private async Task<bool> TrySiteIconAsync(FaviconDownloader site, Uri url, CancellationToken token)
    {
        if (token.IsCancellationRequested || !attempted.Add(url)) return false;
        Consider(await site.GetIconAsync(url, token));
        return best is not null && (best.Vector || best.Size >= size);
    }

    private async Task SearchProvidersAsync(CancellationToken token)
    {
        using var providers = FaviconDownloader.ForProviders(clients);
        var domain = Uri.EscapeDataString(host);
        Uri[] providerUrls =
        [
            new($"https://s2.googleusercontent.com/s2/favicons?domain_url=https://{domain}&sz={size}"),
            new($"https://icons.duckduckgo.com/ip3/{domain}.ico"),
            new($"https://favicone.com/{domain}?s={size}")
        ];

        foreach (var url in providerUrls)
        {
            var icon = await providers.GetIconAsync(url, token);
            if (icon is null) continue;
            if (url.IdnHost == "favicone.com" && SHA256.HashData(icon.Bytes).AsSpan().SequenceEqual(FaviconePlaceholderHash))
                continue;

            Consider(icon);
            if (best?.IsSufficient(size) == true) break;
        }
    }

    private void Consider(FaviconAsset? icon)
    {
        if (icon is not null && (best is null || icon.Vector || icon.Size > best.Size)) best = icon;
    }
}