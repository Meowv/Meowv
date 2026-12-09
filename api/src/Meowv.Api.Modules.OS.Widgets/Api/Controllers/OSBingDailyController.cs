using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Widgets.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("os-read")]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSBingDailyController(OSBingDailyService daily) : OSControllerBase
{
    [HttpGet("/api/os/bing-daily-wallpaper")]
    [HttpGet("/api/v1/os/widgets/daily-wallpapers/bing")]
    [EndpointSummary("读取 Bing 每日壁纸地址；服务端缓存一小时。")]
    public async Task<IResult> Get(CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await daily.GetAsync(cancellationToken), WidgetsJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && error is HttpRequestException or IOException or JsonException or OperationCanceledException or FormatException)
        {
            return OSResults.Error(502, "暂时无法获取每日壁纸。", "bing_daily_unavailable", HttpContext);
        }
    }
}