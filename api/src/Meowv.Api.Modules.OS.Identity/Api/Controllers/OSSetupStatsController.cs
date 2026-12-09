using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Identity.Api.Controllers;

[ApiController]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSSetupStatsController(IOSStore store, IOSClock clock, ApiDatabase database) : OSControllerBase
{
    [HttpGet("/api/os/setup/stats")]
    [HttpGet("/api/v1/os/setup/stats")]
    [Authorize(Policy = ApiAuthorization.ManagementPolicy)]
    [EnableRateLimiting("os-setup")]
    [EndpointSummary("查看 MeowvOS 汇总统计。需要请求头中的平台管理密钥。")]
    public async Task<IResult> Stats(CancellationToken cancellationToken)
    {
        var credential = ApiCredentials.ReadManagementToken(Request);
        if (!credential.Present || credential.FromQuery)
            return OSResults.Error(401, "需要请求头中的管理密钥。", OSErrorCodes.Unauthorized, HttpContext);

        Response.Headers.CacheControl = "no-store";
        var result = await store.GetStatsAsync(clock.UtcNow, cancellationToken);
        using var connection = database.OpenConnection();
        var file = new FileInfo(connection.DataSource);
        return Results.Json(result with { DatabaseBytes = file.Exists ? file.Length : 0 }, IdentityJson.Options);
    }
}