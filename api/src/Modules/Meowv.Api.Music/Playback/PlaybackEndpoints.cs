using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Music.Playback;

internal static class PlaybackEndpoints
{
    internal static void MapPlaybackEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/music/tracks/resolve", Resolve)
            .AllowAnonymous()
            .WithMetadata(new MusicRuntimeEndpoint())
            .WithMetadata(new EndpointAccessMetadata("匿名；VIP 曲目需有效用户会话且已获 VIP 授权"))
            .RequireRateLimiting("music")
            .WithSummary("解析曲目的可播放资源地址；VIP 曲目按用户授权。");

        endpoints.MapGet("/music/access", Access)
            .AllowAnonymous()
            .WithMetadata(new EndpointAccessMetadata("匿名"))
            .WithSummary("读取当前用户的 VIP 展示状态；不作为播放授权依据。");
    }

    private static async Task<IResult> Resolve(
        HttpContext http,
        [FromServices] MusicCatalog catalog,
        [FromServices] QQMembership member,
        [FromServices] MusicCandidatePool pool,
        [FromServices] IUserSessionValidator validator,
        CancellationToken cancellationToken)
    {
        var input = await MusicRequest.ReadBody(http, MusicJsonContext.Default.MusicResolveRequest);
        if (input.TrackId is { Length: >= 1 and <= 128 } id && !catalog.HasTrack(id)) pool.Restore(id);
        var session = await MusicUser.ResolveAsync(http);
        var access = member.ForUser(MusicUser.Id(session));
        var resolved = await catalog.ResolveAsync(input, cancellationToken, access);

        // 下发第三方资源前复查会话与 VIP 授权：等待上游期间注销或撤销授权的请求不再得到新地址。
        if (session.Identity is { } identity)
        {
            if (!await validator.IsActiveAsync(identity.UserId, identity.SessionHash, cancellationToken))
                throw new MusicException("session_expired", "登录状态已失效，请重新登录。", 401);
            // 只有本次确实使用了会员通道才校验授权，普通曲目不受 VIP 撤销影响。
            if (access is { UsedMember: true } && !access.Current)
                throw new MusicException("vip_required", "该歌曲需要 VIP 授权。", 403);
        }

        return Results.Json(resolved, MusicJsonContext.Default.MusicResolvedTrack);
    }

    private static async Task<IResult> Access(HttpContext http, [FromServices] QQMembership member)
    {
        var session = await MusicUser.ResolveAsync(http);
        var granted = session.Identity is not null && member.ForUser(MusicUser.Id(session)) is not null;
        return Results.Json(new MusicAccess(granted, granted), MusicJsonContext.Default.MusicAccess);
    }
}