namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>复查会话是否仍然有效；供长连接、票据与延迟下发资源的场景使用。</summary>
public interface IUserSessionValidator
{
    Task<bool> IsActiveAsync(Guid userId, string sessionHash, CancellationToken cancellationToken = default);
}
