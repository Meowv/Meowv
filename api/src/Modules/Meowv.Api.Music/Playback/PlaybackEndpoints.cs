using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Playback;

internal static class PlaybackEndpoints
{
    internal static void MapPlaybackEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/music/tracks/resolve", Resolve)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名；VIP 曲目需 MeowvOS 登录并在 /setup 授权"))
            .RequireRateLimiting("music")
            .WithSummary("解析曲目的可播放资源地址；VIP 曲目按用户授权。");
    }

    private static async Task<IResult> Resolve(HttpContext http, [FromServices] MusicCatalog catalog, [FromServices] QQMembership member, [FromServices] MusicCandidatePool pool)
    {
        var input = await MusicRequest.ReadBody(http, MusicJsonContext.Default.MusicResolveRequest);
        if (input.TrackId is { Length: >= 1 and <= 128 } id && !catalog.HasTrack(id)) pool.Restore(id);
        var user = await MusicOptionalUser.IdAsync(http);
        return Results.Json(await catalog.ResolveAsync(input, http.RequestAborted, member.ForUser(user)), MusicJsonContext.Default.MusicResolvedTrack);
    }
}
