using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Recommendations;

internal static class RecommendationEndpoints
{
    internal static void MapRecommendationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/recommendations", Recommendations)
            .RequireAuthorization(MusicAccessHandler.SchemeName)
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("音乐专用 Bearer 设备令牌"))
            .RequireRateLimiting("music")
            .WithSummary("读取每日推荐曲目。");

        endpoints.MapGet("/music/recommendations/candidates", RecommendationCandidates)
            .RequireAuthorization(MusicAccessHandler.SchemeName)
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("音乐专用 Bearer 设备令牌"))
            .RequireRateLimiting("music")
            .WithSummary("分页读取滚动音乐推荐候选。");

        endpoints.MapGet("/music/recommendations/radio", Radio)
            .RequireAuthorization(MusicAccessHandler.SchemeName)
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("音乐专用 Bearer 设备令牌"))
            .RequireRateLimiting("music")
            .WithSummary("读取「猜你喜欢」电台候选。");
    }

    private static async Task<IResult> Recommendations(HttpContext http, [FromServices] MusicDailyFeeds feeds, [FromServices] QQMembership member)
    {
        return Results.Json(await feeds.RecommendAsync(http.RequestAborted, member.ForDevice(http.ToCallerContext().DeviceId)), MusicJsonContext.Default.MusicRecommendationPage);
    }

    private static async Task<IResult> RecommendationCandidates(HttpContext http, [FromServices] MusicCandidatePool pool, [FromServices] QQMembership member)
    {
        return Results.Json(await pool.ReadAsync(http.User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? throw MusicException.Invalid(), MusicRequest.Limit(http), MusicRequest.One(http, "cursor"), member.ForDevice(http.ToCallerContext().DeviceId), http.RequestAborted), MusicJsonContext.Default.MusicRecommendationPage);
    }

    private static async Task<IResult> Radio(HttpContext http, CancellationToken ct, [FromServices] MusicDailyFeeds feeds, [FromServices] QQMembership member)
    {
        return Results.Json(await feeds.RadioAsync(ct, member.ForDevice(http.ToCallerContext().DeviceId)), MusicJsonContext.Default.MusicRecommendationPage);
    }
}