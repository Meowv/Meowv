using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Identity.Administration;

internal static class IdentityAdminEndpoints
{
    private const int MaxLimit = 100;

    internal static void MapIdentityAdminEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/identity/admin/users", Users)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("identity-admin")
            .WithSummary("分页搜索平台用户。需要请求头中的平台管理密钥。");

        endpoints.MapGet("/identity/admin/stats", Stats)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("identity-admin")
            .WithSummary("身份账户、会话与验证码统计。需要请求头中的平台管理密钥。");
    }

    private static async Task<IResult> Users(
        HttpContext http,
        [FromServices] IdentityAdminStore store,
        CancellationToken cancellationToken)
    {
        var query = http.Request.Query["q"].Count == 1 ? http.Request.Query["q"][0] : null;
        var cursor = http.Request.Query["cursor"].Count == 1 ? http.Request.Query["cursor"][0] : null;
        var limit = MaxLimit;
        if (http.Request.Query["limit"].Count == 1 &&
            (!int.TryParse(http.Request.Query["limit"][0], out limit) || limit is < 1 or > MaxLimit))
            return IdentityResults.Error(400, "limit 须为 1–100。", IdentityErrors.Validation, http);
        if (cursor is not null && !Guid.TryParse(cursor, out _))
            return IdentityResults.Error(400, "cursor 无效。", IdentityErrors.Validation, http);

        var page = await store.ListUsersAsync(query, cursor, limit, cancellationToken);
        return Results.Json(page, IdentityJson.Options);
    }

    private static async Task<IResult> Stats(
        HttpContext http,
        [FromServices] IdentityAdminStore store,
        [FromServices] TimeProvider clock,
        [FromServices] SqliteConnectionFactory database,
        CancellationToken cancellationToken)
    {
        var result = await store.GetStatsAsync(clock.GetUtcNow(), cancellationToken);
        await using var connection = database.OpenConnection();
        var file = new FileInfo(connection.DataSource);
        return Results.Json(result with { DatabaseBytes = file.Exists ? file.Length : 0 }, IdentityJson.Options);
    }
}
