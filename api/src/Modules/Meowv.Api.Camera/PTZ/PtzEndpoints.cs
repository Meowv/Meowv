using Microsoft.AspNetCore.Mvc;
using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera.PTZ;

internal static class PtzEndpoints
{
    internal static void MapPtzEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/camera/devices/{fingerprint}/ptz", Ptz)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(UserAuthorization.Policy)
            .AddEndpointFilter<CameraAccessFilter>()
            .RequireRateLimiting("xiaomi-motor")
            .WithSummary("向指定摄像头发送云台方向指令；需要登录、授权及有效的观看会话。");
    }

    private static async Task<IResult> Ptz(
        HttpContext context,
        [FromRoute] string fingerprint,
        [FromBody] XiaomiMotorStepRequest input,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiWebRtcService rtc,
        CancellationToken cancellationToken)
    {
        var operation = input.Direction?.ToLowerInvariant() switch
        {
            "left" => 1, "right" => 2, "up" => 3, "down" => 4, _ => 0
        };
        if (operation == 0)
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "invalid_direction", "方向仅支持 left、right、up、down。");

        // 云台只允许作用于本人当前持有的观看会话，避免仅有授权就盲控设备。
        if (UserClaims.Identity(context.User) is not { } identity ||
            CameraAccessFilter.Decision(context) is not { Status: CameraAccessStatus.Authorized, Grant: { } grant } ||
            grant.UserId != identity.UserId)
            return ApiProblems.Create(context, StatusCodes.Status409Conflict, "camera_session_unavailable", "请先启动该摄像头的预览。");

        try
        {
            var result = await tickets.MotorStepAsync(identity, grant.GrantId, fingerprint, operation, cancellationToken);
            if (result == XiaomiMotorStepResult.NoSession) result = await rtc.MotorStepAsync(identity, grant.GrantId, fingerprint, operation, cancellationToken);
            return result switch
            {
                XiaomiMotorStepResult.Sent => Results.Ok(new XiaomiMotorStepResponse("sent")),
                XiaomiMotorStepResult.NoSession => ApiProblems.Create(context, StatusCodes.Status409Conflict, "camera_session_unavailable", "请先启动该摄像头的预览。"),
                XiaomiMotorStepResult.TooFrequent => Results.StatusCode(StatusCodes.Status429TooManyRequests),
                XiaomiMotorStepResult.UnsupportedModel => ApiProblems.Create(context, StatusCodes.Status400BadRequest, "ptz_model_unverified", "该型号尚未验证云台指令。"),
                _ => Results.StatusCode(StatusCodes.Status503ServiceUnavailable)
            };
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            return ApiProblems.Create(context, StatusCodes.Status503ServiceUnavailable, "upstream_unavailable", "云台指令发送失败。");
        }
    }
}