using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Catalog;

internal static class MusicCatalogEndpoints
{
    internal static void MapMusicCatalogEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/catalog/providers", Providers)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("列出可用的音乐来源。");

        endpoints.MapGet("/music/catalog/search", Search)
            .AllowAnonymous()
            .WithMetadata(new MusicProtectedEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .RequireRateLimiting("music")
            .WithSummary("按关键词搜索曲目，支持游标分页。");
    }

    private static IResult Providers([FromServices] MusicCatalog catalog)
    {
        return Results.Json(new MusicProviders(catalog.Providers()), MusicJsonContext.Default.MusicProviders);
    }

    private static async Task<IResult> Search(HttpContext http, [FromServices] MusicCatalog catalog, [FromServices] QQMembership member)
    {
        var user = await MusicOptionalUser.IdAsync(http);
        return Results.Json(await catalog.SearchAsync(MusicRequest.One(http, "q"), MusicRequest.Limit(http), MusicRequest.One(http, "cursor"), http.RequestAborted, member.ForUser(user)), MusicJsonContext.Default.MusicSearchPage);
    }
}