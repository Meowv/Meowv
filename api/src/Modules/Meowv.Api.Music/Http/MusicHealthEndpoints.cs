using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Http;

internal static class MusicHealthEndpoints
{
    internal static void MapMusicHealthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/health", Health)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Health)
            .WithSummary("音乐模块与来源就绪状态。");
    }

    private static IResult Health([FromServices] MusicRuntime runtime, [FromServices] MusicCatalog catalog)
    {
        return Results.Json(new MusicHealth(catalog.Status(runtime.Status), runtime.Available ? catalog.EnabledCount : 0, catalog.Version), MusicJsonContext.Default.MusicHealth, statusCode: runtime.Available ? 200 : 503);
    }
}