using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Devices;

internal static class DeviceEndpoints
{
    internal static void MapDeviceEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/music/devices/registrations", RegisterDevice)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .WithMetadata(new EndpointAccessMetadata("首次登记待审批；换钥需匹配已激活的安装标识"))
            .RequireRateLimiting("music-register")
            .WithSummary("登记待审批音乐设备；已激活设备按原安装标识自动换钥。");

        endpoints.MapGet("/music/devices/{installationId}/status", DeviceStatus)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("music-activation-status")
            .WithSummary("查询安装激活状态及设备加密令牌。");

        endpoints.MapGet("/music/admin/devices", ListDevices)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("setup-ui")
            .WithSummary("列出音乐设备及激活状态。");

        endpoints.MapPost("/music/admin/devices/{deviceId}/activation", ActivateDevice)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("激活待审批或已撤销的音乐设备。");

        endpoints.MapDelete("/music/admin/devices/{deviceId}", RevokeDevice)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("撤销指定音乐设备。");

        endpoints.MapDelete("/music/admin/devices/{deviceId}/record", DeleteRevokedDevice)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .WithMetadata(ModuleEndpointAvailability.Ready)
            .RequireRateLimiting("api-auth")
            .WithSummary("删除已撤销的音乐设备记录。");
    }

    private static async Task<IResult> RegisterDevice(HttpContext http, [FromServices] MusicDeviceStore devices)
    {
        var status = devices.Register(await MusicRequest.ReadBody(http, MusicJsonContext.Default.MusicDeviceRegister));
        return Results.Json(status, MusicJsonContext.Default.MusicDeviceStatus, statusCode: status.Status == "active" ? 200 : 202);
    }

    private static IResult DeviceStatus([FromRoute] string installationId, [FromServices] MusicDeviceStore devices)
    {
        return devices.Status(installationId) is { } status ? Results.Json(status, MusicJsonContext.Default.MusicDeviceStatus) : throw new MusicException("device_not_found", "设备登记不存在或已过期。", 404);
    }

    private static IResult ListDevices([FromServices] MusicDeviceStore devices)
    {
        return Results.Json(devices.List(), MusicJsonContext.Default.MusicDeviceArray);
    }

    private static IResult ActivateDevice([FromRoute] string deviceId, [FromServices] MusicDeviceStore devices)
    {
        return devices.Activate(deviceId) is { } active ? Results.Json(active, MusicJsonContext.Default.MusicDeviceActivation) : Results.NotFound();
    }

    private static IResult RevokeDevice([FromRoute] string deviceId, [FromServices] MusicDeviceStore devices)
    {
        return devices.Revoke(deviceId) ? Results.NoContent() : Results.NotFound();
    }

    private static IResult DeleteRevokedDevice([FromRoute] string deviceId, [FromServices] MusicDeviceStore devices)
    {
        return devices.DeleteRevoked(deviceId) ? Results.NoContent() : Results.NotFound();
    }
}