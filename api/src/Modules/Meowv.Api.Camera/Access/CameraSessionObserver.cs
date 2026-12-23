using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera.Access;

/// <summary>注销、会话过期或账户删除后立即撤销该用户的播放票据。</summary>
internal sealed class CameraSessionObserver(Func<XiaomiPlaybackTicketService?> resolveTickets, Func<XiaomiWebRtcService?> resolveRtc) : IUserSessionObserver
{
    public Task SessionEndedAsync(UserSessionEnded notice, CancellationToken cancellationToken = default)
    {
        // 在广播的异常隔离范围内延迟解析，已禁用或初始化失败的模块不创建媒体服务。
        resolveTickets()?.RevokeUser(notice.UserId, notice.SessionHash);
        resolveRtc()?.RevokeUser(notice.UserId, notice.SessionHash);
        return Task.CompletedTask;
    }
}