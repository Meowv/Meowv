using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.ControlPlane.Health.Api;

[ApiController]
[EndpointModule("health")]
public sealed class HealthController : ControllerBase
{
    [HttpGet("/api/health")]
    [HttpGet("/api/v1/system/health/live")]
    [AllowAnonymous]
    [ModuleHealth]
    [EndpointSummary("服务存活探针，固定返回 healthy。")]
    public IResult Get()
    {
        return Results.Json(new HealthResponse("healthy"), HealthJsonContext.Default.HealthResponse);
    }
}