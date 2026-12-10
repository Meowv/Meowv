using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Camera.Playback;

internal static class PlaybackEndpoints
{
    internal static void MapPlaybackEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/camera/playback-sessions", CreatePlayback)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization()
            .RequireRateLimiting("xiaomi-playback-session")
            .WithSummary("为指定摄像头创建播放会话并返回 HLS 地址。");

        endpoints.MapGet("/camera/playback-sessions/{ticket}/status", PlaybackStatus)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("播放票据"))
            .WithSummary("查询播放会话的准备状态。");

        endpoints.MapGet("/camera/playback-sessions/{ticket}/master.m3u8", Playlist)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("播放票据"))
            .WithSummary("读取 HLS 播放清单。");

        endpoints.MapGet("/camera/playback-sessions/{ticket}/segments/{name}", Segment)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("播放票据"))
            .WithSummary("读取 HLS 媒体分片。");
    }

    private static Task<IResult> CreatePlayback(HttpContext http, [FromServices] XiaomiCredentialCache cache, [FromServices] IAccessCodeValidator accessCodes, [FromServices] XiaomiCameraDirectoryService directory, [FromServices] XiaomiPlaybackTicketService tickets, [FromServices] XiaomiHlsService hls, [FromBody] XiaomiPlaybackSessionRequest input, CancellationToken cancellationToken)
    {
        return CreatePlaybackCore(http, cache, accessCodes, directory, tickets, hls, input, cancellationToken);
    }

    private static IResult PlaybackStatus([FromRoute] string ticket, [FromServices] XiaomiPlaybackTicketService tickets, [FromServices] XiaomiHlsService hls)
    {
        return PlaybackStatusCore(ticket, tickets, hls);
    }

    private static Task<IResult> Playlist(HttpContext http, [FromRoute] string ticket, [FromServices] XiaomiPlaybackTicketService tickets, [FromServices] XiaomiHlsService hls)
    {
        return PlaylistCore(http, ticket, tickets, hls);
    }

    private static IResult Segment(HttpContext http, [FromRoute] string ticket, [FromRoute] string name, [FromServices] XiaomiPlaybackTicketService tickets, [FromServices] XiaomiHlsService hls)
    {
        return SegmentCore(http, ticket, name, tickets, hls);
    }

    private static async Task<IResult> CreatePlaybackCore(HttpContext context, XiaomiCredentialCache cache, IAccessCodeValidator accessCodes, XiaomiCameraDirectoryService directory, XiaomiPlaybackTicketService tickets, XiaomiHlsService hls, XiaomiPlaybackSessionRequest input, CancellationToken cancellationToken)
    {
        var accessCodeVersion = ApiAuthorization.GetVersion(context.User);

        var credentials = cache.TryLoad(out var sessionVersion);
        if (credentials is null) return CameraErrors.XiaomiSessionExpired(context);
        if (string.IsNullOrWhiteSpace(input.DeviceFingerprint))
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "invalid_camera", "必须提供摄像头标识。");

        try
        {
            var camera = await directory.FindAsync(credentials, input.DeviceFingerprint, cancellationToken);
            if (camera is null || !camera.Camera.IsOnline)
                return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "camera_unavailable", "目标摄像机不存在或当前离线。");
            if (!camera.Probe.IsCs2Compatible)
                return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "camera_unsupported", "目标摄像机不支持 CS2 视频播放。");

            if (accessCodeVersion != accessCodes.GetVersion()) return AccessCodeUnauthorized(context);
            var target = hls.Start(input.DeviceFingerprint, sessionVersion);
            if (target is null) return CameraErrors.XiaomiSessionExpired(context);
            if (accessCodeVersion != accessCodes.GetVersion())
            {
                hls.Stop(target.Value);
                return AccessCodeUnauthorized(context);
            }

            var ticket = tickets.Create(target.Value, accessCodeVersion);
            if (ticket is null)
            {
                hls.Stop(target.Value);
                return accessCodeVersion != accessCodes.GetVersion() ? AccessCodeUnauthorized(context) : CameraErrors.XiaomiSessionExpired(context);
            }

            var sessionUrl = $"{context.Request.PathBase}{context.Request.Path.Value?.TrimEnd('/')}/{ticket}";
            var preparation = hls.GetPreparation(target.Value);
            return Results.Ok(new XiaomiPlaybackSessionResponse(
                $"{sessionUrl}/master.m3u8", preparation.Status, $"{sessionUrl}/status", preparation.AudioAvailable));
        }
        catch (XiaomiPlaybackCapacityException)
        {
            return ApiProblems.Create(context, StatusCodes.Status429TooManyRequests,
                "camera_capacity_exceeded", "播放设备数量已达上限，请稍后重试。");
        }
        catch (XiaomiCloudSessionExpiredException)
        {
            if (cache.Clear(sessionVersion)) directory.Invalidate();
            return CameraErrors.XiaomiSessionExpired(context);
        }
        catch (XiaomiCloudException)
        {
            return ApiProblems.Create(context, StatusCodes.Status503ServiceUnavailable, "upstream_unavailable", "无法创建摄像头播放会话。");
        }
    }

    private static IResult PlaybackStatusCore(string ticket, XiaomiPlaybackTicketService tickets, XiaomiHlsService hls)
    {
        if (!tickets.TryGetPlayback(ticket, out var target) || !hls.IsCurrent(target)) return Results.NotFound();
        return Results.Ok(hls.GetPreparation(target));
    }

    private static async Task<IResult> PlaylistCore(HttpContext context, string ticket, XiaomiPlaybackTicketService tickets, XiaomiHlsService hls)
    {
        if (!tickets.TryGetPlayback(ticket, out var target) || !hls.IsCurrent(target))
            return Results.StatusCode(StatusCodes.Status410Gone);
        context.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        context.Response.Headers.Pragma = "no-cache";
        try
        {
            var playlist = await hls.WaitForPlaylistAsync(target, context.RequestAborted);
            var lines = await File.ReadAllLinesAsync(playlist, context.RequestAborted);
            for (var index = 0; index < lines.Length; index++)
                if (lines[index].Length > 0 && !lines[index].StartsWith('#'))
                    lines[index] = "segments/" + lines[index];

            return Results.Text(string.Join('\n', lines) + "\n", "application/vnd.apple.mpegurl");
        }
        catch (XiaomiPlaybackException exception) when (!context.RequestAborted.IsCancellationRequested)
        {
            context.Response.StatusCode = exception.Retryable ? StatusCodes.Status503ServiceUnavailable : StatusCodes.Status400BadRequest;
            return ApiProblems.Create(context, context.Response.StatusCode, "xiaomi_playback_failed", exception.Message);
        }
    }

    private static IResult SegmentCore(HttpContext context, string ticket, string name, XiaomiPlaybackTicketService tickets, XiaomiHlsService hls)
    {
        if (!tickets.TryGetPlayback(ticket, out var target) || !hls.IsCurrent(target))
            return Results.StatusCode(StatusCodes.Status410Gone);
        context.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        var segment = hls.SegmentPath(target, name);
        return segment is null ? Results.NotFound() : Results.File(segment, "video/mp2t", enableRangeProcessing: false);
    }

    private static IResult AccessCodeUnauthorized(HttpContext context)
    {
        return ApiProblems.Create(context, StatusCodes.Status401Unauthorized, "access_code_unauthorized", "授权码无效。");
    }
}