using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Camera.Devices;

internal static class DeviceEndpoints
{
    internal static void MapDeviceEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/camera/devices", Cameras)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization()
            .RequireRateLimiting("xiaomi-access-code")
            .WithSummary("列出支持 CS2 播放的摄像头。");
    }

    private static Task<IResult> Cameras(HttpContext context, [FromServices] XiaomiCredentialCache cache, [FromServices] XiaomiCameraDirectoryService directory, CancellationToken cancellationToken)
    {
        return CamerasCore(context, cache, directory, cancellationToken);
    }

    private static async Task<IResult> CamerasCore(HttpContext context, XiaomiCredentialCache cache, XiaomiCameraDirectoryService directory, CancellationToken cancellationToken)
    {
        var credentials = cache.TryLoad(out var sessionVersion);
        if (credentials is null) return CameraErrors.XiaomiSessionExpired(context);
        try
        {
            var cameras = await directory.GetAsync(credentials, cancellationToken);
            var result = new List<XiaomiPlaybackCamera>();
            foreach (var camera in cameras)
            {
                if (!camera.Probe.IsCs2Compatible) continue;
                result.Add(new XiaomiPlaybackCamera(
                    XiaomiCameraDirectoryService.DeviceFingerprint(camera.Camera.Id),
                    camera.Camera.Model, camera.Camera.DisplayName, camera.Camera.IsOnline));
            }

            return Results.Ok(result);
        }
        catch (XiaomiCloudSessionExpiredException)
        {
            if (cache.Clear(sessionVersion)) directory.Invalidate();
            return CameraErrors.XiaomiSessionExpired(context);
        }
        catch (XiaomiCloudException)
        {
            return ApiProblems.Create(context, StatusCodes.Status503ServiceUnavailable, "upstream_unavailable", "无法读取摄像头目录。");
        }
    }
}