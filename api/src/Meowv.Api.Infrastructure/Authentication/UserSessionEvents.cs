namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>
/// 进程内会话失效广播。通知失败只记录，不阻断注销；订阅者仍需在每次使用时自行复查，
/// 不能把“收到通知”当作安全前提。
/// </summary>
public sealed class UserSessionEvents(IEnumerable<IUserSessionObserver> observers, ILogger<UserSessionEvents> logger)
{
    private readonly IUserSessionObserver[] _observers = [.. observers];

    public async Task PublishAsync(UserSessionEnded notice, CancellationToken cancellationToken = default)
    {
        foreach (var observer in _observers)
        {
            try
            {
                await observer.SessionEndedAsync(notice, cancellationToken);
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                logger.LogWarning("会话失效通知处理失败，类型 {ErrorType}。", error.GetType().Name);
            }
        }
    }
}
