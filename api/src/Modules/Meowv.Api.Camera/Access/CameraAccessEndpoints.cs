using Microsoft.AspNetCore.Mvc;
using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera.Access;

internal static class CameraAccessEndpoints
{
    internal static void MapCameraAccessEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/camera/access", Status)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("可选身份"))
            .RequireRateLimiting("camera-access")
            .WithSummary("读取本人摄像头准入状态与服务可用性；不返回设备信息。");

        endpoints.MapGet("/camera/admin/users", Users)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("camera-access")
            .WithSummary("读取摄像头授权用户名单。");

        endpoints.MapPut("/camera/admin/users/{userId}", Grant)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("xiaomi-bootstrap")
            .WithSummary("授予指定平台用户摄像头使用权；重复授予保持幂等。");

        endpoints.MapDelete("/camera/admin/users/{userId}", Revoke)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("xiaomi-bootstrap")
            .WithSummary("撤销指定用户的摄像头使用权，并使其播放票据失效。");
    }

    private static async Task<IResult> Status(
        HttpContext http,
        [FromServices] IUserSessionAccessor sessions,
        [FromServices] CameraAccessService access,
        CancellationToken cancellationToken)
    {
        var session = await sessions.ResolveAsync(http, cancellationToken);
        var decision = await access.EvaluateAsync(session, cancellationToken);
        var authorized = decision.IsAuthorized;
        var status = decision.Status switch
        {
            CameraAccessStatus.Authorized => "authorized",
            CameraAccessStatus.Unauthenticated => "anonymous",
            CameraAccessStatus.Forbidden => "forbidden",
            _ => "unavailable"
        };
        return Results.Json(new CameraAccessResponse(status, authorized, access.ServiceStatus() == "ready"),
            XiaomiHttpJsonContext.Default.CameraAccessResponse);
    }

    private static async Task<IResult> Users([FromServices] CameraGrantStore grants, CancellationToken cancellationToken)
    {
        var items = await grants.ListAsync(cancellationToken);
        return Results.Json(new CameraGrantListResponse([.. items.Select(grant => new CameraGrantSummary(grant.UserId, grant.GrantId, grant.GrantedAt))]),
            XiaomiHttpJsonContext.Default.CameraGrantListResponse);
    }

    private static Task<IResult> Grant(HttpContext http, [FromRoute] string userId, [FromServices] CameraGrantStore grants, CancellationToken cancellationToken)
    {
        return SetUser(http, userId, true, grants, cancellationToken);
    }

    private static async Task<IResult> Revoke(
        HttpContext http,
        [FromRoute] string userId,
        [FromServices] CameraGrantStore grants,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiWebRtcService rtc,
        CancellationToken cancellationToken)
    {
        var result = await SetUser(http, userId, false, grants, cancellationToken);
        if (Guid.TryParse(userId, out var target))
        {
            tickets.RevokeUser(target, null);
            rtc.RevokeUser(target, null);
        }
        return result;
    }

    private static async Task<IResult> SetUser(HttpContext http, string userId, bool enabled, CameraGrantStore grants, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(userId, out var target))
            return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "invalid_user_id", "用户标识必须是有效 GUID。");
        var outcome = enabled
            ? await grants.GrantAsync(target, cancellationToken)
            : await grants.RevokeAsync(target, cancellationToken);
        return outcome == CameraGrantOutcome.UserNotFound
            ? ApiProblems.Create(http, StatusCodes.Status404NotFound, "user_not_found", "目标账户不存在。")
            : Results.NoContent();
    }
}