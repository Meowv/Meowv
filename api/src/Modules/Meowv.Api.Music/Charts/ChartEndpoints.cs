using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Charts;

internal static class ChartEndpoints
{
    internal static void MapChartEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/music/admin/charts/refresh", RefreshCharts)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("api-auth")
            .WithSummary("强制刷新每日榜单快照。");

        endpoints.MapGet("/music/catalog/charts/daily", DailyCharts)
            .AllowAnonymous()
            .WithMetadata(new MusicRuntimeEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("读取当日榜单快照。");
    }

    private static async Task<IResult> RefreshCharts([FromServices] MusicRuntime runtime, CancellationToken ct, [FromServices] MusicDailyFeeds feeds)
    {
        return !runtime.Available ? throw new MusicException("source_unavailable", "音乐服务尚未就绪。", 503) : Results.Json(await feeds.GetDailyAsync(true, ct), MusicChartJsonContext.Default.MusicDailyPage);
    }

    private static async Task<IResult> DailyCharts(HttpContext http, CancellationToken ct, [FromServices] MusicDailyFeeds feeds, [FromServices] QQMembership member)
    {
        var session = await MusicUser.ResolveAsync(http);
        return Results.Json(await feeds.GetDailyAsync(false, ct, member.ForUser(MusicUser.Id(session))), MusicChartJsonContext.Default.MusicDailyPage);
    }
}