using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Playback;

internal static class PlaybackEndpoints
{
    internal static void MapPlaybackEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/music/tracks/resolve", Resolve)
            .RequireAuthorization(MusicAccessHandler.SchemeName)
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("音乐专用 Bearer 设备令牌"))
            .RequireRateLimiting("music")
            .WithSummary("解析曲目的可播放资源地址。");
    }

    private static async Task<IResult> Resolve(HttpContext http, [FromServices] MusicCatalog catalog, [FromServices] QQMembership member, [FromServices] MusicCandidatePool pool)
    {
        var input = await MusicRequest.ReadBody(http, MusicJsonContext.Default.MusicResolveRequest);
        if (input.TrackId is { Length: >= 1 and <= 128 } id && !catalog.HasTrack(id)) pool.Restore(id);
        return Results.Json(await catalog.ResolveAsync(input, http.RequestAborted, member.ForDevice(http.ToCallerContext().DeviceId)), MusicJsonContext.Default.MusicResolvedTrack);
    }
}