using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Workspace.Preferences;

internal static class PreferencesEndpoints
{
    internal static void MapPreferencesEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/workspace/preferences/current", Get)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("os-read")
            .WithSummary("读取当前用户偏好与版本。");

        endpoints.MapPut("/os/workspace/preferences/current", Put)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("os-write")
            .WithMetadata(new RequestSizeLimitAttribute(DesktopLimits.MaxLayoutJsonBytes + 4096))
            .WithSummary("按 If-Match 版本保存当前用户偏好。");
    }

    private static async Task<IResult> Get(
        HttpContext http,
        [FromServices] PreferencesService preferences,
        CancellationToken cancellationToken)
    {
        var result = await preferences.ReadAsync(UserClaims.UserId(http.User)!.Value, cancellationToken);
        http.Response.Headers.ETag = Revision.Format("preferences", result.Revision);
        return Results.Json(result, WorkspaceJson.Options);
    }

    private static async Task<IResult> Put(
        HttpContext http,
        [FromServices] PreferencesService preferences,
        [FromServices] IEnumerable<IUserProfileObserver> observers,
        [FromBody] UpdatePreferencesRequest? request,
        CancellationToken cancellationToken)
    {
        if (request?.Preferences is null)
            return MeowvOSResults.Error(400, "偏好不能为空。", ErrorCodes.Validation, http);
        var expected = Revision.Parse(http.Request.Headers.IfMatch, "preferences");
        if (expected is null)
            return MeowvOSResults.Error(400, "需要有效的 If-Match 偏好版本。", ErrorCodes.RevisionRequired, http);

        var result = await preferences.PutAsync(UserClaims.UserId(http.User)!.Value, request.Preferences, expected.Value, cancellationToken);
        if (result.ErrorCode == ErrorCodes.Validation)
        {
            var details = PreferencesService.RejectedFields(request.Preferences)
                .Take(32)
                .Select(field => new ApiProblemDetail($"preferences.{field}", "不支持该字段或字段值无效。"))
                .ToArray();
            return MeowvOSResults.Error(400, result.ErrorMessage!, result.ErrorCode, http, details);
        }

        if (!result.Ok) return MeowvOSResults.From(result, http);

        var (saved, current) = result.Value;
        if (saved)
            foreach (var observer in observers)
                await observer.ProfileChangedAsync(UserClaims.UserId(http.User)!.Value);
        http.Response.Headers.ETag = Revision.Format("preferences", current.Revision);
        return saved
            ? Results.Json(current, WorkspaceJson.Options)
            : ApiProblems.Create(http, StatusCodes.Status409Conflict, ErrorCodes.RevisionConflict,
                "偏好已在其他设备上更新。", current: JsonSerializer.SerializeToElement(
                    current, WorkspaceJsonContext.Default.PreferencesResponse));
    }
}