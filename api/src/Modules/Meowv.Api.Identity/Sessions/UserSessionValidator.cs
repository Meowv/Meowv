namespace Meowv.Api.Identity.Sessions;

/// <summary>按会话哈希复查会话有效性；供票据、长连接等长生命周期场景使用。</summary>
internal sealed class UserSessionValidator(IdentityStore store, TimeProvider clock) : IUserSessionValidator
{
    public Task<bool> IsActiveAsync(Guid userId, string sessionHash, CancellationToken cancellationToken = default)
    {
        return store.IsSessionActiveAsync(userId, sessionHash, clock.GetUtcNow(), cancellationToken);
    }
}
