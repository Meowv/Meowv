using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Providers.QQMusic.Account;

internal static class AccountEndpoints
{
    internal static void MapAccountEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/music/admin/qq/session", Session)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("music-qq-status")
            .WithSummary("读取 QQ 音乐登录和授权设备状态。");

        endpoints.MapPost("/music/admin/qq/login", Login)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("发起 QQ 音乐 App 扫码登录。");

        endpoints.MapGet("/music/admin/qq/login/{id:guid}/qr", Qr)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("读取当次 QQ 音乐登录二维码。");

        endpoints.MapDelete("/music/admin/qq/login/{id:guid}", CancelLogin)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("取消当次 QQ 音乐扫码。");

        endpoints.MapDelete("/music/admin/qq/session", Logout)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("注销后端保存的 QQ 音乐会话。");

        endpoints.MapPut("/music/admin/qq/devices/{id}", SetDevice)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("设置指定设备的 QQ 音乐会员播放权限。");
    }

    private static IResult Session([FromServices] QQMembership membership)
    {
        return Results.Json(membership.Status(), QQJsonContext.Default.QQSessionStatus);
    }

    private static IResult Login([FromServices] QQMembership membership)
    {
        return Results.Json(membership.Start(), QQJsonContext.Default.QQLoginAttempt, statusCode: 202);
    }

    private static IResult Qr([FromRoute] Guid id, [FromServices] QQMembership membership)
    {
        return membership.Image(id) is { } image ? Results.File(image, "image/png") : Results.NotFound();
    }

    private static IResult CancelLogin([FromRoute] Guid id, [FromServices] QQMembership membership)
    {
        membership.Cancel(id);
        return Results.NoContent();
    }

    private static IResult Logout([FromServices] QQMembership membership)
    {
        membership.Logout();
        return Results.NoContent();
    }

    private static async Task<IResult> SetDevice(HttpContext http, [FromRoute] string id, [FromServices] QQMembership membership)
    {
        var body = await MusicRequest.ReadBody(http, QQJsonContext.Default.QQDeviceGrant, 256);
        if (body.Enabled is not { } enabled) throw MusicException.Invalid();
        return membership.SetDevice(id, enabled) ? Results.NoContent() : Results.NotFound();
    }
}