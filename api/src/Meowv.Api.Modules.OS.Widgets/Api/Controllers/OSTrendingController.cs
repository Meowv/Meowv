using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Widgets.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("os-read")]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSTrendingController(OSTrendingService trending) : OSControllerBase
{
    [HttpGet("/api/os/trending/weibo")]
    [HttpGet("/api/v1/os/widgets/trending/weibo")]
    [EndpointSummary("读取微博热搜榜。")]
    public Task<IResult> Weibo(CancellationToken cancellationToken)
    {
        return ReadAsync(() => trending.GetWeiboAsync(cancellationToken), cancellationToken);
    }

    private async Task<IResult> ReadAsync(Func<Task<OSTrendingResponse>> fetch, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await fetch(), WidgetsJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && OSTrendingService.IsUpstreamError(error))
        {
            return OSResults.Error(502, "暂时无法获取榜单。", "trending_unavailable", HttpContext);
        }
    }
}