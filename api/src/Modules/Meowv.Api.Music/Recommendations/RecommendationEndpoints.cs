using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Recommendations;

internal static class RecommendationEndpoints
{
    internal static void MapRecommendationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/recommendations", Recommendations)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("读取每日推荐曲目。");

        endpoints.MapGet("/music/recommendations/candidates", RecommendationCandidates)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("分页读取滚动音乐推荐候选。");

        endpoints.MapGet("/music/recommendations/radio", Radio)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("读取「猜你喜欢」电台候选。");
    }

    private static async Task<IResult> Recommendations(HttpContext http, [FromServices] MusicDailyFeeds feeds, [FromServices] QQMembership member)
    {
        var user = await MusicOptionalUser.IdAsync(http);
        return Results.Json(await feeds.RecommendAsync(http.RequestAborted, member.ForUser(user)), MusicJsonContext.Default.MusicRecommendationPage);
    }

    private static async Task<IResult> RecommendationCandidates(HttpContext http, [FromServices] MusicCandidatePool pool, [FromServices] QQMembership member)
    {
        var user = await MusicOptionalUser.IdAsync(http);
        var partition = user ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return Results.Json(await pool.ReadAsync(partition, MusicRequest.Limit(http), MusicRequest.One(http, "cursor"), member.ForUser(user), http.RequestAborted), MusicJsonContext.Default.MusicRecommendationPage);
    }

    private static async Task<IResult> Radio(HttpContext http, CancellationToken ct, [FromServices] MusicDailyFeeds feeds, [FromServices] QQMembership member)
    {
        var user = await MusicOptionalUser.IdAsync(http);
        return Results.Json(await feeds.RadioAsync(ct, member.ForUser(user)), MusicJsonContext.Default.MusicRecommendationPage);
    }
}