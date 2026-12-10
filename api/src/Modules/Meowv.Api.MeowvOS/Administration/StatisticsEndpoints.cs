using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Administration;

internal static class StatisticsEndpoints
{
    internal static void MapStatisticsEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/setup/stats", Stats)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("os-setup")
            .WithSummary("查看 MeowvOS 桌面数据统计。需要请求头中的平台管理密钥。");
    }

    private static async Task<IResult> Stats(
        HttpContext http,
        [FromServices] StatisticsStore store,
        [FromServices] SqliteConnectionFactory database,
        CancellationToken cancellationToken)
    {
        var result = await store.GetStatsAsync(cancellationToken);
        await using var connection = database.OpenConnection();
        var file = new FileInfo(connection.DataSource);
        return Results.Json(result with { DatabaseBytes = file.Exists ? file.Length : 0 }, WorkspaceJson.Options);
    }
}
