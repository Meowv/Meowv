using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-read")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioBingDailyController(StudioBingDailyService daily) : StudioControllerBase
{
    [HttpGet("/api/studio/bing-daily-wallpaper")]
    [EndpointSummary("读取 Bing 每日壁纸地址；服务端缓存一小时。")]
    public async Task<IResult> Get(CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await daily.GetAsync(cancellationToken), StudioJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested &&
            error is HttpRequestException or IOException or JsonException or OperationCanceledException or FormatException)
        {
            return StudioResults.Error(502, "暂时无法获取每日壁纸。", "bing_daily_unavailable", HttpContext);
        }
    }
}
