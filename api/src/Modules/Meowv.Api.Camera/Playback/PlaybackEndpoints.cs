using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Camera.Playback;

internal static class PlaybackEndpoints
{
    internal static void MapPlaybackEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/camera/playback-sessions", CreatePlayback)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(UserAuthorization.Policy)
            .AddEndpointFilter<CameraAccessFilter>()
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

        endpoints.MapDelete("/camera/playback-sessions/{ticket}", Release)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("播放票据"))
            .WithSummary("主动释放播放票据及观看引用。");
    }

    private static async Task<IResult> CreatePlayback(
        HttpContext http,
        [FromServices] XiaomiCredentialCache cache,
        [FromServices] CameraAccessService access,
        [FromServices] XiaomiCameraDirectoryService directory,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiHlsService hls,
        [FromBody] XiaomiPlaybackSessionRequest input,
        CancellationToken cancellationToken)
    {
        var identity = UserClaims.Identity(http.User);
        var decision = CameraAccessFilter.Decision(http);
        if (identity is null || decision?.Grant is not { } grant || decision.Status != CameraAccessStatus.Authorized)
            return ApiProblems.Create(http, StatusCodes.Status403Forbidden, "camera_forbidden", "当前账户没有摄像头使用权限。");

        var credentials = cache.TryLoad(out var sessionVersion);
        if (credentials is null) return CameraErrors.XiaomiSessionExpired(http);
        if (string.IsNullOrWhiteSpace(input.DeviceFingerprint))
            return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "invalid_camera", "必须提供摄像头标识。");

        try
        {
            var camera = await directory.FindAsync(credentials, input.DeviceFingerprint, cancellationToken);
            if (camera is null || !camera.Camera.IsOnline)
                return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "camera_unavailable", "目标摄像机不存在或当前离线。");
            if (!camera.Probe.IsCs2Compatible)
                return ApiProblems.Create(http, StatusCodes.Status400BadRequest, "camera_unsupported", "目标摄像机不支持 CS2 视频播放。");

            var target = hls.Start(input.DeviceFingerprint, sessionVersion);
            if (target is null) return CameraErrors.XiaomiSessionExpired(http);

            // 签发前再次确认授权与上游会话，避免等待期间撤销或切换账号后仍得到票据。
            var recheck = await access.EvaluateAsync(identity, cancellationToken);
            if (recheck.Grant is not { } current || recheck.Status != CameraAccessStatus.Authorized ||
                !string.Equals(current.GrantId, grant.GrantId, StringComparison.Ordinal))
            {
                tickets.ReleaseIfUnused(target.Value);
                return ApiProblems.Create(http, StatusCodes.Status403Forbidden, "camera_forbidden", "当前账户没有摄像头使用权限。");
            }

            if (target.Value.SessionVersion != cache.GetSessionVersion())
            {
                tickets.ReleaseIfUnused(target.Value);
                return CameraErrors.XiaomiSessionExpired(http);
            }

            var ticket = tickets.Create(target.Value, identity, current.GrantId);
            if (ticket is null)
            {
                tickets.ReleaseIfUnused(target.Value);
                return CameraErrors.XiaomiSessionExpired(http);
            }

            var sessionUrl = $"{http.Request.PathBase}{http.Request.Path.Value?.TrimEnd('/')}/{ticket}";
            var preparation = hls.GetPreparation(target.Value);
            return Results.Ok(new XiaomiPlaybackSessionResponse(
                $"{sessionUrl}/master.m3u8", preparation.Status, $"{sessionUrl}/status", preparation.AudioAvailable));
        }
        catch (XiaomiPlaybackCapacityException)
        {
            return ApiProblems.Create(http, StatusCodes.Status429TooManyRequests,
                "camera_capacity_exceeded", "播放设备数量已达上限，请稍后重试。");
        }
        catch (XiaomiCloudSessionExpiredException)
        {
            if (cache.Clear(sessionVersion)) directory.Invalidate();
            return CameraErrors.XiaomiSessionExpired(http);
        }
        catch (XiaomiCloudException)
        {
            return ApiProblems.Create(http, StatusCodes.Status503ServiceUnavailable, "upstream_unavailable", "无法创建摄像头播放会话。");
        }
    }

    private static async Task<IResult> PlaybackStatus(
        [FromRoute] string ticket,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiHlsService hls,
        CancellationToken cancellationToken)
    {
        var target = await tickets.ResolveAsync(ticket, cancellationToken);
        return target is null || !hls.IsCurrent(target.Value) ? Results.NotFound() : Results.Ok(hls.GetPreparation(target.Value));
    }

    private static async Task<IResult> Playlist(
        HttpContext http,
        [FromRoute] string ticket,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiHlsService hls,
        CancellationToken cancellationToken)
    {
        var target = await tickets.ResolveAsync(ticket, cancellationToken);
        if (target is null || !hls.IsCurrent(target.Value)) return Results.StatusCode(StatusCodes.Status410Gone);
        http.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        http.Response.Headers.Pragma = "no-cache";
        http.Response.Headers["Referrer-Policy"] = "no-referrer";
        try
        {
            var playlist = await hls.WaitForPlaylistAsync(target.Value, cancellationToken);
            var lines = await File.ReadAllLinesAsync(playlist, cancellationToken);
            for (var index = 0; index < lines.Length; index++)
                if (lines[index].Length > 0 && !lines[index].StartsWith('#'))
                    lines[index] = "segments/" + lines[index];

            return Results.Text(string.Join('\n', lines) + "\n", "application/vnd.apple.mpegurl");
        }
        catch (XiaomiPlaybackException exception) when (!cancellationToken.IsCancellationRequested)
        {
            http.Response.StatusCode = exception.Retryable ? StatusCodes.Status503ServiceUnavailable : StatusCodes.Status400BadRequest;
            return ApiProblems.Create(http, http.Response.StatusCode, "xiaomi_playback_failed", exception.Message);
        }
    }

    private static async Task<IResult> Segment(
        HttpContext http,
        [FromRoute] string ticket,
        [FromRoute] string name,
        [FromServices] XiaomiPlaybackTicketService tickets,
        [FromServices] XiaomiHlsService hls,
        CancellationToken cancellationToken)
    {
        var target = await tickets.ResolveAsync(ticket, cancellationToken);
        if (target is null || !hls.IsCurrent(target.Value)) return Results.StatusCode(StatusCodes.Status410Gone);
        http.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        http.Response.Headers["Referrer-Policy"] = "no-referrer";
        var segment = hls.SegmentPath(target.Value, name);
        return segment is null ? Results.NotFound() : Results.File(segment, "video/mp2t", enableRangeProcessing: false);
    }

    private static IResult Release([FromRoute] string ticket, [FromServices] XiaomiPlaybackTicketService tickets)
    {
        return tickets.Release(ticket) ? Results.NoContent() : Results.NotFound();
    }
}