using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Workspace.Api.Controllers;

[ApiController]
[Authorize(Policy = OSPolicies.User)]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSPreferencesController(OSPreferencesService preferences) : OSControllerBase
{
    private Guid UserId => OSCurrentUser.Id(User)!.Value;

    [HttpGet("/api/os/user/preferences")]
    [HttpGet("/api/v1/os/workspace/preferences/current")]
    [EnableRateLimiting("os-read")]
    [EndpointSummary("读取当前用户偏好与版本。")]
    public async Task<IResult> Get(CancellationToken cancellationToken)
    {
        var result = await preferences.ReadAsync(UserId, cancellationToken);
        Response.Headers.ETag = OSRevision.Format("preferences", result.Revision);
        return Results.Json(result, WorkspaceJson.Options);
    }

    [HttpPut("/api/os/user/preferences")]
    [HttpPut("/api/v1/os/workspace/preferences/current")]
    [EnableRateLimiting("os-write")]
    [RequestSizeLimit(64 * 1024)]
    [EndpointSummary("按 If-Match 版本保存当前用户偏好。")]
    public async Task<IResult> Put([FromBody] OSUpdatePreferencesRequest? request, CancellationToken cancellationToken)
    {
        if (request?.Preferences is null)
            return OSResults.Error(400, "偏好不能为空。", OSErrorCodes.Validation, HttpContext);
        var expected = OSRevision.Parse(Request.Headers.IfMatch, "preferences");
        if (expected is null)
            return OSResults.Error(400, "需要有效的 If-Match 偏好版本。", OSErrorCodes.RevisionRequired, HttpContext);
        var (saved, current) = await preferences.PutAsync(UserId, request.Preferences, expected.Value, cancellationToken);
        Response.Headers.ETag = OSRevision.Format("preferences", current.Revision);
        return saved
            ? Results.Json(current, WorkspaceJson.Options)
            : Results.Json(new OSPreferencesConflictResponse(OSErrorCodes.RevisionConflict, current), WorkspaceJson.Options, statusCode: 409);
    }
}
