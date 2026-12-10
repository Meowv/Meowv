namespace Meowv.Api.Identity.Sessions;

/// <summary>会话撤销并广播失效，供注销、账户删除等场景统一入口。</summary>
internal sealed class UserSessionService(IdentityStore store, UserSessionEvents events, TimeProvider clock)
{
    public async Task RevokeCurrentAsync(Guid userId, string sessionHash, CancellationToken cancellationToken)
    {
        await store.RevokeSessionAsync(sessionHash, clock.GetUtcNow(), cancellationToken);
        await events.PublishAsync(new UserSessionEnded(userId, sessionHash), CancellationToken.None);
    }

    public async Task RevokeAllAsync(Guid userId, CancellationToken cancellationToken)
    {
        await store.RevokeAllSessionsAsync(userId, clock.GetUtcNow(), cancellationToken);
        await events.PublishAsync(new UserSessionEnded(userId, null), CancellationToken.None);
    }
}
