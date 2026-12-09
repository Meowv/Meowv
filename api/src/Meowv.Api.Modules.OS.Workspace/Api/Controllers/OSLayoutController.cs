using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Workspace.Api.Controllers;

[ApiController]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSLayoutController(OSLayoutService layouts) : OSControllerBase
{
    [HttpGet("/api/os/layout")]
    [HttpGet("/api/v1/os/workspace/layouts/current")]
    [Authorize(Policy = OSPolicies.User)]
    [EnableRateLimiting("os-read")]
    [EndpointSummary("读取当前用户桌面布局与 revision。")]
    public async Task<IResult> Get(CancellationToken cancellationToken)
    {
        var userId = OSCurrentUser.Id(User);
        if (userId is null) return OSResults.Error(StatusCodes.Status401Unauthorized, "登录状态无效。", OSErrorCodes.Unauthorized, HttpContext);

        var envelope = await layouts.GetEnvelopeAsync(userId.Value, cancellationToken);
        Response.Headers.ETag = Tag(envelope.Revision);
        return Results.Json(envelope, WorkspaceJson.Options);
    }

    [HttpPut("/api/os/layout")]
    [HttpPut("/api/v1/os/workspace/layouts/current")]
    [Authorize(Policy = OSPolicies.User)]
    [EnableRateLimiting("os-write")]
    [RequestSizeLimit(OSDesktopLimits.MaxLayoutJsonBytes + 4096)]
    [EndpointSummary("整份保存桌面布局；使用 If-Match + revision 做乐观并发控制。")]
    public async Task<IResult> Put([FromBody] OSLayoutWriteRequest? request, CancellationToken cancellationToken)
    {
        var userId = OSCurrentUser.Id(User);
        if (userId is null) return OSResults.Error(StatusCodes.Status401Unauthorized, "登录状态无效。", OSErrorCodes.Unauthorized, HttpContext);

        if (request?.Layout is null)
            return OSResults.Error(StatusCodes.Status400BadRequest, "布局不能为空。", OSErrorCodes.Validation, HttpContext);

        if (string.IsNullOrEmpty(Request.Headers.IfMatch.ToString().Trim()))
            return OSResults.Error(StatusCodes.Status400BadRequest, "缺少 If-Match 头。", OSErrorCodes.RevisionRequired, HttpContext);

        var expected = OSRevision.Parse(Request.Headers.IfMatch, "layout");
        if (expected is null)
            return OSResults.Error(StatusCodes.Status400BadRequest, "If-Match 头无效。", OSErrorCodes.Validation, HttpContext);

        var result = await layouts.PutAsync(userId.Value, request.Layout, expected.Value, cancellationToken);
        if (!result.Ok)
            return OSResults.From(result, HttpContext);

        var operation = result.Value!;
        if (operation.Status == OSLayoutPutStatus.Conflict)
            return Results.Json(new OSLayoutConflictResponse
            {
                Error = "布局已在其他设备上更新。",
                Code = OSErrorCodes.RevisionConflict,
                RequestId = HttpContext.Items[OSRequestIdMiddleware.ItemKey] as string,
                Current = operation.Envelope
            }, WorkspaceJson.Options, statusCode: StatusCodes.Status409Conflict);

        Response.Headers.ETag = Tag(operation.Envelope.Revision);
        return Results.Json(operation.Envelope, WorkspaceJson.Options);
    }

    private static string Tag(long revision)
    {
        return $"\"layout-{revision}\"";
    }
}