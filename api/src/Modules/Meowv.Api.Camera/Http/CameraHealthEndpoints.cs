using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Camera.Http;

internal static class CameraHealthEndpoints
{
    internal static void MapCameraHealthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/camera/health", Health)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Health)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .WithSummary("摄像头模块就绪状态。");
    }

    private static IResult Health([FromServices] XiaomiModuleRuntime runtime)
    {
        return Results.Json(new XiaomiModuleHealthResponse(runtime.Status, runtime.FailureReason), XiaomiHttpJsonContext.Default.XiaomiModuleHealthResponse, statusCode: runtime.IsReady ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
    }
}