using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal static class FaviconEndpoints
{
    internal static void MapFaviconEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/catalog/favicons", Get)
            .AllowAnonymous()
            .RequireRateLimiting("os-favicon")
            .WithSummary("读取公开站点图标，支持站点图标发现。查找失败时返回 404。");
    }

    private static async Task<IResult> Get(
        HttpContext http,
        [FromServices] FaviconService icons,
        [FromQuery] string? url,
        [FromQuery] int size = 64,
        CancellationToken cancellationToken = default)
    {
        var host = FaviconService.NormalizeHost(url);
        if (host is null || size is < 16 or > 256)
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "图标网址或尺寸无效。", ErrorCodes.Validation, http);

        var icon = await icons.GetAsync(host, size, cancellationToken);
        http.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (icon is null)
        {
            http.Response.Headers.CacheControl = "public, max-age=300";
            return Results.NotFound();
        }

        http.Response.Headers.CacheControl = icon.Size >= Math.Min(size, 32) ? "public, max-age=86400" : "public, max-age=300";
        return Results.File(icon.Bytes, icon.ContentType);
    }
}