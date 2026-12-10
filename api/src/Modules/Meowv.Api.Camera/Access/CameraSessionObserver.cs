namespace Meowv.Api.Camera.Access;

/// <summary>注销、会话过期或账户删除后立即撤销该用户的播放票据。</summary>
internal sealed class CameraSessionObserver(XiaomiPlaybackTicketService tickets) : IUserSessionObserver
{
    public Task SessionEndedAsync(UserSessionEnded notice, CancellationToken cancellationToken = default)
    {
        tickets.RevokeUser(notice.UserId, notice.SessionHash);
        return Task.CompletedTask;
    }
}
