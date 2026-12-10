using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Trending;

internal static class TrendingEndpoints
{
    internal static void MapTrendingEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/trending/weibo", Weibo)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("读取微博热搜榜。");
    }

    private static async Task<IResult> Weibo(HttpContext http, [FromServices] TrendingService trending, CancellationToken cancellationToken)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await trending.GetWeiboAsync(cancellationToken), ExternalContentJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && TrendingService.IsUpstreamError(error))
        {
            return MeowvOSResults.Error(502, "暂时无法获取榜单。", "trending_unavailable", http);
        }
    }
}