using Microsoft.AspNetCore.Mvc;
using System.Text.Json;

namespace Meowv.Api.Camera.Streaming.WebRtc;

internal static class WebRtcEndpoints
{
    public static void MapWebRtcEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/camera").RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(UserAuthorization.Policy).AddEndpointFilter<CameraAccessFilter>();
        group.MapGet("/playback-capabilities", Capabilities)
            .RequireRateLimiting("camera-access").WithSummary("读取本人可用的摄像头播放方式。");
        group.MapPost("/webrtc-sessions", Create)
            .RequireRateLimiting("xiaomi-playback-session").WithSummary("创建已授权的 WebRTC 观看会话。");
        group.MapPost("/webrtc-sessions/{ticket}/heartbeat", Heartbeat)
            .RequireRateLimiting("camera-access").WithSummary("通过用户会话与票据续用实时观看引用。");
        group.MapDelete("/webrtc-sessions/{ticket}", Release)
            .RequireRateLimiting("camera-access").WithSummary("主动关闭本人实时观看会话。");
    }

    private static void NoCache(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        http.Response.Headers["Referrer-Policy"] = "no-referrer";
    }

    private static async Task<IResult> Capabilities(HttpContext http, [FromServices] XiaomiWebRtcService rtc, CancellationToken ct)
    {
        NoCache(http);
        return Results.Ok(await rtc.CapabilitiesAsync(ct));
    }

    private static async Task<IResult> Create(HttpContext http,
        [FromServices] XiaomiCredentialCache cache, [FromServices] XiaomiCameraDirectoryService directory,
        [FromServices] XiaomiWebRtcService rtc, [FromServices] ILoggerFactory loggerFactory, CancellationToken ct)
    {
        NoCache(http);
        if (UserClaims.Identity(http.User) is not { } identity ||
            CameraAccessFilter.Decision(http) is not { Status: CameraAccessStatus.Authorized, Grant: { } grant })
            return ApiProblems.Create(http, StatusCodes.Status403Forbidden, "camera_forbidden", "当前账户没有摄像头使用权限。");
        // 独立于反向代理的请求体上限。由认证/授权过滤器先执行，之后才读取 SDP。
        var offer = await ReadOfferAsync(http.Request, ct);
        if (offer is null || offer.DeviceFingerprint is not { Length: 12 } fingerprint ||
            !fingerprint.All(c => c is >= 'a' and <= 'f' or >= '0' and <= '9') ||
            offer.Type != "offer" || offer.Sdp is not { Length: > 0 and <= 65536 })
            return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "invalid_camera_offer", "实时播放会话参数无效。");
        var credentials = cache.TryLoad(out var version);
        if (credentials is null) return CameraErrors.XiaomiSessionExpired(http);
        try
        {
            var device = await directory.FindAsync(credentials, fingerprint, ct);
            if (device is null || !device.Camera.IsOnline)
                return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "camera_unavailable", "目标摄像机不存在或当前离线。");
            if (!device.Probe.IsCs2Compatible)
                return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "camera_unsupported", "目标摄像机不支持 CS2 视频播放。");
            try
            {
                var answer = await rtc.CreateAsync(offer, version, identity, grant.GrantId, ct);
                if (version != cache.GetSessionVersion())
                {
                    rtc.Release(answer.Ticket, identity, grant.GrantId);
                    return CameraErrors.XiaomiSessionExpired(http);
                }
                return Results.Ok(answer);
            }
            catch (UnauthorizedAccessException)
            {
                return ApiProblems.Create(http, StatusCodes.Status403Forbidden, "camera_forbidden", "当前账户没有摄像头使用权限。");
            }
            catch (ArgumentException)
            {
                return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "invalid_camera_offer", "实时播放会话描述无效。");
            }
            catch (XiaomiPlaybackCapacityException)
            {
                return ApiProblems.Create(http, StatusCodes.Status429TooManyRequests, "camera_capacity_exceeded", "观看会话数量已达上限。");
            }
            catch (Exception exception) when (!ct.IsCancellationRequested)
            {
                // 不记录异常消息、堆栈或 SDP，避免媒体 URL、身份凭据及候选地址泄漏。
                loggerFactory.CreateLogger("Meowv.Api.Camera.WebRtc").LogWarning(
                    "实时播放创建失败，TraceId {TraceId}，错误类型 {ExceptionType}。",
                    http.TraceIdentifier, exception.GetType().Name);
                if (version != cache.GetSessionVersion()) return CameraErrors.XiaomiSessionExpired(http);
                return ApiProblems.Create(http, StatusCodes.Status503ServiceUnavailable, "webrtc_unavailable", "实时播放不可用，请使用兼容播放。");
            }
        }
        catch (XiaomiCloudSessionExpiredException)
        {
            if (cache.Clear(version)) directory.Invalidate();
            return CameraErrors.XiaomiSessionExpired(http);
        }
        catch (XiaomiCloudException)
        {
            return ApiProblems.Create(http, StatusCodes.Status503ServiceUnavailable, "upstream_unavailable", "无法查询摄像头设备。");
        }
    }

    private static async Task<WebRtcOffer?> ReadOfferAsync(HttpRequest request, CancellationToken ct)
    {
        const int maxBytes = 128 * 1024;
        if (!request.HasJsonContentType() || request.ContentLength is > maxBytes) return null;
        using var buffer = new MemoryStream();
        var chunk = new byte[4096];
        try
        {
            while (true)
            {
                var count = await request.Body.ReadAsync(chunk, ct);
                if (count == 0) break;
                if (buffer.Length + count > maxBytes) return null;
                buffer.Write(chunk, 0, count);
            }
            return JsonSerializer.Deserialize(buffer.GetBuffer().AsSpan(0, (int)buffer.Length), XiaomiHttpJsonContext.Default.WebRtcOffer);
        }
        catch (JsonException) { return null; }
    }

    private static async Task<IResult> Heartbeat(HttpContext http, [FromRoute] string ticket,
        [FromServices] XiaomiWebRtcService rtc, CancellationToken ct)
    {
        NoCache(http);
        if (UserClaims.Identity(http.User) is not { } identity ||
            CameraAccessFilter.Decision(http) is not { Status: CameraAccessStatus.Authorized, Grant: { } grant })
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        var status = await rtc.HeartbeatAsync(ticket, identity, grant.GrantId, ct);
        return status is not null ? Results.Ok(status) : Results.StatusCode(StatusCodes.Status410Gone);
    }

    private static IResult Release(HttpContext http, [FromRoute] string ticket, [FromServices] XiaomiWebRtcService rtc)
    {
        NoCache(http);
        if (UserClaims.Identity(http.User) is not { } identity ||
            CameraAccessFilter.Decision(http) is not { Status: CameraAccessStatus.Authorized, Grant: { } grant })
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        // 幂等，不泄漏别人的票据是否存在。
        rtc.Release(ticket, identity, grant.GrantId);
        return Results.NoContent();
    }
}
