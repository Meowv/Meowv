namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>会话失效通知；<see cref="SessionHash"/> 为空表示该用户的全部会话失效。</summary>
public sealed record UserSessionEnded(Guid UserId, string? SessionHash);

/// <summary>会话失效订阅者；同进程、无消息队列，仅作为派生凭据的及时清理。</summary>
public interface IUserSessionObserver
{
    Task SessionEndedAsync(UserSessionEnded notice, CancellationToken cancellationToken = default);
}
