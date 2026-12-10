using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Administration;

internal static class StatisticsEndpoints
{
    internal static void MapStatisticsEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/setup/stats", Stats)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("os-setup")
            .WithSummary("查看 MeowvOS 汇总统计。需要请求头中的平台管理密钥。");
    }

    private static async Task<IResult> Stats(
        HttpContext http,
        [FromServices] StatisticsStore store,
        [FromServices] TimeProvider clock,
        [FromServices] SqliteConnectionFactory database,
        CancellationToken cancellationToken)
    {
        var credential = ApiCredentials.ReadManagementToken(http.Request);
        if (!credential.Present)
            return MeowvOSResults.Error(401, "需要请求头中的管理密钥。", ErrorCodes.Unauthorized, http);

        http.Response.Headers.CacheControl = "no-store";
        var result = await store.GetStatsAsync(clock.GetUtcNow(), cancellationToken);
        await using var connection = database.OpenConnection();
        var file = new FileInfo(connection.DataSource);
        return Results.Json(result with { DatabaseBytes = file.Exists ? file.Length : 0 }, IdentityJson.Options);
    }
}