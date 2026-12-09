namespace Meowv.Api.Host.System.Health;

internal static class HealthEndpoints
{
    internal static void MapHealthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/system/health/live", Get)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Health)
            .WithSummary("服务存活探针，固定返回 healthy。");
        endpoints.MapGet("/system/health/ready", GetReadiness)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Health)
            .WithSummary("返回宿主就绪状态和各模块的运行状态。");
    }

    private static IResult GetReadiness(HttpContext context, IHostApplicationLifetime lifetime, ModuleRegistry registry)
    {
        context.Response.Headers.CacheControl = "no-store";
        var ready = lifetime.ApplicationStarted.IsCancellationRequested && !lifetime.ApplicationStopping.IsCancellationRequested;
        var modules = registry.Modules.Where(module => module.GetState is not null)
            .OrderBy(module => module.Name, StringComparer.Ordinal)
            .Select(module => new ModuleHealth(module.Name, registry.ReadState(module, context.RequestServices).ToStatus()))
            .ToArray();
        var response = new ReadinessResponse(ready ? "ready" : "unavailable", modules);
        return Results.Json(response, HealthJsonContext.Default.ReadinessResponse,
            statusCode: ready ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
    }

    private static IResult Get()
    {
        return Results.Json(new HealthResponse("healthy"), HealthJsonContext.Default.HealthResponse);
    }
}