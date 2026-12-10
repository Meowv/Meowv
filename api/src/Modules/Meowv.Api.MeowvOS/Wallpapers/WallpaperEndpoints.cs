using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Wallpapers;

internal static class WallpaperEndpoints
{
    internal static void MapWallpaperEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/wallpapers/bing", Get)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("读取 Bing 每日壁纸。");
    }

    private static async Task<IResult> Get(
        HttpContext http,
        [FromServices] BingDailyService daily,
        CancellationToken cancellationToken = default)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await daily.GetAsync(cancellationToken), ExternalContentJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && error is HttpRequestException or IOException or JsonException or OperationCanceledException or FormatException)
        {
            return MeowvOSResults.Error(502, "暂时无法获取每日壁纸。", "bing_daily_unavailable", http);
        }
    }
}