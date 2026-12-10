using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal static class LayoutEndpoints
{
    internal static void MapLayoutEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/workspace/layouts/current", Get)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("os-read")
            .WithSummary("读取当前用户桌面布局与 revision。");

        endpoints.MapPut("/os/workspace/layouts/current", Put)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("os-write")
            .WithMetadata(new RequestSizeLimitAttribute(DesktopLimits.MaxLayoutJsonBytes + 4096))
            .WithSummary("整份保存桌面布局；使用 If-Match + revision 做乐观并发控制。");
    }

    private static async Task<IResult> Get(
        HttpContext http,
        [FromServices] LayoutService layouts,
        CancellationToken cancellationToken)
    {
        var userId = UserClaims.UserId(http.User);
        if (userId is null) return MeowvOSResults.Error(StatusCodes.Status401Unauthorized, "登录状态无效。", ErrorCodes.Unauthorized, http);

        var envelope = await layouts.GetEnvelopeAsync(userId.Value, cancellationToken);
        http.Response.Headers.ETag = Tag(envelope.Revision);
        return Results.Json(envelope, WorkspaceJson.Options);
    }

    private static async Task<IResult> Put(
        HttpContext http,
        [FromServices] LayoutService layouts,
        [FromBody] LayoutWriteRequest? request,
        CancellationToken cancellationToken)
    {
        var userId = UserClaims.UserId(http.User);
        if (userId is null) return MeowvOSResults.Error(StatusCodes.Status401Unauthorized, "登录状态无效。", ErrorCodes.Unauthorized, http);

        if (request?.Layout is null)
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "布局不能为空。", ErrorCodes.Validation, http);

        if (string.IsNullOrEmpty(http.Request.Headers.IfMatch.ToString().Trim()))
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "缺少 If-Match 头。", ErrorCodes.RevisionRequired, http);

        var expected = Revision.Parse(http.Request.Headers.IfMatch, "layout");
        if (expected is null)
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "If-Match 头无效。", ErrorCodes.Validation, http);

        var result = await layouts.PutAsync(userId.Value, request.Layout, expected.Value, cancellationToken);
        if (!result.Ok)
            return MeowvOSResults.From(result, http);

        var operation = result.Value!;
        if (operation.Status == LayoutPutStatus.Conflict)
            return ApiProblems.Create(http, StatusCodes.Status409Conflict, ErrorCodes.RevisionConflict,
                "布局已在其他设备上更新。", current: JsonSerializer.SerializeToElement(
                    operation.Envelope, WorkspaceJsonContext.Default.LayoutEnvelope));

        http.Response.Headers.ETag = Tag(operation.Envelope.Revision);
        return Results.Json(operation.Envelope, WorkspaceJson.Options);
    }

    private static string Tag(long revision)
    {
        return $"\"layout-{revision}\"";
    }
}