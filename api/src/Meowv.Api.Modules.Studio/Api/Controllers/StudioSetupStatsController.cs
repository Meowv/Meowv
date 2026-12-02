using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioSetupStatsController(IStudioStore store, IStudioClock clock, ApiDatabase database) : StudioControllerBase
{
    [HttpGet("/api/studio/setup/stats")]
    [Authorize(Policy = ApiAuthorization.ManagementPolicy)]
    [EnableRateLimiting("studio-setup")]
    [EndpointSummary("查看 Studio 汇总统计。需要请求头中的平台管理密钥。")]
    public async Task<IResult> Stats(CancellationToken cancellationToken)
    {
        var credential = ApiCredentials.ReadManagementToken(Request);
        if (!credential.Present || credential.FromQuery)
            return StudioResults.Error(401, "需要请求头中的管理密钥。", StudioErrorCodes.Unauthorized, HttpContext);

        Response.Headers.CacheControl = "no-store";
        var result = await store.GetStatsAsync(clock.UtcNow, cancellationToken);
        using var connection = database.OpenConnection();
        var file = new FileInfo(connection.DataSource);
        return Results.Json(result with { DatabaseBytes = file.Exists ? file.Length : 0 }, StudioJson.Options);
    }
}