namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>按请求读取可选平台用户身份，不触发挑战，也不抛出认证异常。</summary>
public interface IUserSessionAccessor
{
    Task<UserSession> ResolveAsync(HttpContext context, CancellationToken cancellationToken = default);
}
