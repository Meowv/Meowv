using System.Globalization;
using System.Text.Json;

namespace Meowv.Api.MeowvOS.Wallpapers.Providers;

internal sealed class BingDailyProvider(IHttpClientFactory clients, TimeProvider clock)
{
    internal const string ClientName = "os-bing-daily";
    private static readonly Uri Endpoint = new("https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN");
    private static readonly Uri Origin = new("https://www.bing.com");

    internal async Task<BingDailyResponse> FetchAsync(CancellationToken cancellationToken)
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

        return new BingDailyResponse(target.AbsoluteUri, date, clock.GetUtcNow().ToUnixTimeMilliseconds());
    }
}