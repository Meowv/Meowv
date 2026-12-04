using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-read")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioTrendingController(StudioTrendingService trending) : StudioControllerBase
{
    [HttpGet("/api/studio/trending/weibo")]
    [EndpointSummary("读取微博热搜榜。")]
    public Task<IResult> Weibo(CancellationToken cancellationToken)
    {
        return ReadAsync(() => trending.GetWeiboAsync(cancellationToken), cancellationToken);
    }

    private async Task<IResult> ReadAsync(Func<Task<StudioTrendingResponse>> fetch, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await fetch(), StudioJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && StudioTrendingService.IsUpstreamError(error))
        {
            return StudioResults.Error(502, "暂时无法获取榜单。", "trending_unavailable", HttpContext);
        }
    }
}