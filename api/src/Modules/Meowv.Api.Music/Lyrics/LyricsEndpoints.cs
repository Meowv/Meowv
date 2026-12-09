using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Lyrics;

internal static class LyricsEndpoints
{
    internal static void MapLyricsEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/lyrics", Lyrics)
            .RequireAuthorization(MusicAccessHandler.SchemeName)
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("音乐专用 Bearer 设备令牌"))
            .RequireRateLimiting("music")
            .WithSummary("读取指定曲目的歌词。");
    }

    private static async Task<IResult> Lyrics(HttpContext http, [FromServices] MusicCatalog catalog)
    {
        return Results.Json(await catalog.LyricsAsync(MusicRequest.One(http, "trackId"), MusicRequest.One(http, "providerId"), http.RequestAborted), MusicJsonContext.Default.MusicLyrics);
    }
}